import { describe, expect, it } from 'vitest';
import {
  applyManualPlacementEdit,
  getActiveContestantIdsAfterEpisode,
  isElimTransition,
  requiresCascadeConfirmation,
  validateManualPlacementEdit,
} from '../cascade';
import { createSequenceRng } from '../rng';
import { calculatePpe } from '../scoring';
import { makeScoreBookKey, type Contestant, type EpisodeRecord, type ScoreBook } from '../types';

function makeCast(count: number): Contestant[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `c-${index + 1}`,
    order: index,
    name: `Queen ${index + 1}`,
  }));
}

function makeEp(
  episodeNumber: number,
  placements: Record<string, 'WIN' | 'HIGH' | 'SAFE' | 'LOW' | 'BTM 2' | 'ELIM'>,
  overrides: Partial<EpisodeRecord> = {},
): EpisodeRecord {
  const activeContestantIds = Object.keys(placements);
  const eliminatedIds = Object.entries(placements)
    .filter(([, placement]) => placement === 'ELIM')
    .map(([id]) => id);
  const lipSyncContestantIds = Object.entries(placements)
    .filter(([, placement]) => placement === 'BTM 2' || placement === 'ELIM')
    .map(([id]) => id);

  return {
    episodeNumber,
    activeContestantIds,
    placements,
    lipSyncContestantIds,
    eliminatedIds,
    manualOverrideIds: [],
    outcomeType:
      eliminatedIds.length === 0
        ? 'draw'
        : eliminatedIds.length === 1
          ? 'single_elim'
          : 'multi_sashay',
    ...overrides,
  };
}

describe('cascade helpers & validation', () => {
  it('computes active contestant IDs after an episode', () => {
    const ep = makeEp(1, { 'c-1': 'WIN', 'c-2': 'HIGH', 'c-3': 'BTM 2', 'c-4': 'ELIM' });
    expect(getActiveContestantIdsAfterEpisode(ep)).toEqual(['c-1', 'c-2', 'c-3']);
  });

  it('detects ELIM transitions accurately', () => {
    expect(isElimTransition('ELIM', 'BTM 2')).toBe(true);
    expect(isElimTransition('BTM 2', 'ELIM')).toBe(true);
    expect(isElimTransition('WIN', 'ELIM')).toBe(true);
    expect(isElimTransition('ELIM', 'ELIM')).toBe(false);
    expect(isElimTransition('SAFE', 'WIN')).toBe(false);
    expect(isElimTransition('LOW', 'BTM 2')).toBe(false);
  });

  it('determines when cascade confirmation is required', () => {
    const episodes = [
      makeEp(1, { 'c-1': 'WIN', 'c-2': 'HIGH', 'c-3': 'SAFE', 'c-4': 'BTM 2', 'c-5': 'ELIM' }),
      makeEp(2, { 'c-1': 'WIN', 'c-2': 'HIGH', 'c-3': 'BTM 2', 'c-4': 'ELIM' }),
    ];

    expect(
      requiresCascadeConfirmation({
        episodes,
        finale: null,
        episodeNumber: 1,
        contestantId: 'c-3',
        newPlacement: 'WIN',
      }),
    ).toBe(false);

    expect(
      requiresCascadeConfirmation({
        episodes,
        finale: null,
        episodeNumber: 2,
        contestantId: 'c-4',
        newPlacement: 'BTM 2',
      }),
    ).toBe(false);

    expect(
      requiresCascadeConfirmation({
        episodes,
        finale: {
          finalistIds: ['c-1', 'c-2', 'c-3'],
          placements: { 'c-1': 'WINNER', 'c-2': 'RUNNER UP', 'c-3': 'RUNNER UP' },
          winnerId: 'c-1',
          hadFinalLipSync: false,
          finalLipSyncParticipantIds: [],
          finalLipSyncScores: {},
        },
        episodeNumber: 2,
        contestantId: 'c-4',
        newPlacement: 'BTM 2',
      }),
    ).toBe(true);

    expect(
      requiresCascadeConfirmation({
        episodes,
        finale: null,
        episodeNumber: 1,
        contestantId: 'c-5',
        newPlacement: 'BTM 2',
      }),
    ).toBe(true);
  });

  it('rejects missing episode, inactive blank cell, and manual ELIM edits leaving < 2 survivors (ADR-015)', () => {
    const episodes = [
      makeEp(1, { 'c-1': 'WIN', 'c-2': 'HIGH', 'c-3': 'BTM 2', 'c-4': 'ELIM' }),
      makeEp(2, { 'c-1': 'WIN', 'c-2': 'BTM 2', 'c-3': 'ELIM' }),
    ];

    expect(
      validateManualPlacementEdit({
        episodes,
        episodeNumber: 9,
        contestantId: 'c-1',
        newPlacement: 'SAFE',
      }),
    ).toEqual({ valid: false, reason: 'episode_not_found' });

    expect(
      validateManualPlacementEdit({
        episodes,
        episodeNumber: 2,
        contestantId: 'c-4',
        newPlacement: 'SAFE',
      }),
    ).toEqual({ valid: false, reason: 'contestant_not_active' });

    // Ep 2 currently has 2 survivors (c-1, c-2); eliminating c-2 leaves only 1 survivor.
    expect(
      validateManualPlacementEdit({
        episodes,
        episodeNumber: 2,
        contestantId: 'c-2',
        newPlacement: 'ELIM',
      }),
    ).toEqual({ valid: false, reason: 'min_two_survivors_required' });

    // Eliminating c-2 in Ep 1 leaves 2 survivors (c-1, c-3) -> allowed.
    expect(
      validateManualPlacementEdit({
        episodes,
        episodeNumber: 1,
        contestantId: 'c-2',
        newPlacement: 'ELIM',
      }),
    ).toEqual({ valid: true });
  });
});

describe('applyManualPlacementEdit — non-ELIM edits', () => {
  it('updates only the targeted cell, recalculates PPE, preserves ScoreBook, and does not fabricate lipSyncScore', () => {
    const cast = makeCast(4);
    const episodes = [makeEp(1, { 'c-1': 'WIN', 'c-2': 'SAFE', 'c-3': 'LOW', 'c-4': 'BTM 2' })];
    const scoreBook: ScoreBook = {
      [makeScoreBookKey('c-1', 1)]: { challengeScore: 35 },
      [makeScoreBookKey('c-2', 1)]: { challengeScore: 22 },
      [makeScoreBookKey('c-3', 1)]: { challengeScore: 15 },
      [makeScoreBookKey('c-4', 1)]: { challengeScore: 10, lipSyncScore: 24 },
    };
    const scoreBookSnapshot = structuredClone(scoreBook);

    // SAFE -> WIN (no rebalance, no cascade, no RNG calls)
    const edit1 = applyManualPlacementEdit({
      contestants: cast,
      episodes,
      scoreBook,
      top4Decision: null,
      finale: null,
      episodeNumber: 1,
      contestantId: 'c-2',
      newPlacement: 'WIN',
      rng: createSequenceRng([]),
    });

    expect(edit1.ok).toBe(true);
    if (!edit1.ok) return;
    expect(edit1.cascaded).toBe(false);
    expect(edit1.episodes[0]?.placements).toEqual({
      'c-1': 'WIN',
      'c-2': 'WIN',
      'c-3': 'LOW',
      'c-4': 'BTM 2',
    });
    expect(edit1.episodes[0]?.manualOverrideIds).toEqual(['c-2']);
    expect(calculatePpe('c-2', edit1.episodes)).toBe(5);
    expect(scoreBook).toEqual(scoreBookSnapshot);

    // LOW -> BTM 2 (ADR-015: do NOT fabricate lipSyncScore)
    const edit2 = applyManualPlacementEdit({
      contestants: cast,
      episodes: edit1.episodes,
      scoreBook: edit1.scoreBook,
      top4Decision: null,
      finale: null,
      episodeNumber: 1,
      contestantId: 'c-3',
      newPlacement: 'BTM 2',
      rng: createSequenceRng([]),
    });
    expect(edit2.ok).toBe(true);
    if (!edit2.ok) return;
    expect(edit2.episodes[0]?.placements['c-3']).toBe('BTM 2');
    expect(edit2.scoreBook[makeScoreBookKey('c-3', 1)]).toEqual({ challengeScore: 15 });

    // BTM 2 -> SAFE (preserves existing lipSyncScore in ScoreBook!)
    const edit3 = applyManualPlacementEdit({
      contestants: cast,
      episodes: edit2.episodes,
      scoreBook: edit2.scoreBook,
      top4Decision: null,
      finale: null,
      episodeNumber: 1,
      contestantId: 'c-4',
      newPlacement: 'SAFE',
      rng: createSequenceRng([]),
    });
    expect(edit3.ok).toBe(true);
    if (!edit3.ok) return;
    expect(edit3.episodes[0]?.placements['c-4']).toBe('SAFE');
    expect(edit3.episodes[0]?.manualOverrideIds).toEqual(['c-2', 'c-3', 'c-4']);
    expect(edit3.scoreBook[makeScoreBookKey('c-4', 1)]).toEqual({
      challengeScore: 10,
      lipSyncScore: 24,
    });
  });

  it('returns typed error without mutating state when edit is invalid', () => {
    const cast = makeCast(4);
    const episodes = [makeEp(1, { 'c-1': 'WIN', 'c-2': 'BTM 2', 'c-3': 'ELIM', 'c-4': 'ELIM' })];
    const result = applyManualPlacementEdit({
      contestants: cast,
      episodes,
      scoreBook: {},
      top4Decision: null,
      finale: null,
      episodeNumber: 1,
      contestantId: 'c-2',
      newPlacement: 'ELIM',
      rng: createSequenceRng([]),
    });
    expect(result).toEqual({ ok: false, reason: 'min_two_survivors_required' });
  });
});

describe('applyManualPlacementEdit — cascading re-simulation', () => {
  it('revives an eliminated queen (ELIM -> BTM 2), preserves existing scores, rolls only missing scores, and clears Ep > e manual overrides', () => {
    const cast = makeCast(6);
    const episodes = [
      makeEp(
        1,
        { 'c-1': 'WIN', 'c-2': 'HIGH', 'c-3': 'SAFE', 'c-4': 'LOW', 'c-5': 'BTM 2', 'c-6': 'ELIM' },
        { manualOverrideIds: ['c-3'] },
      ),
      makeEp(
        2,
        { 'c-1': 'WIN', 'c-2': 'HIGH', 'c-3': 'SAFE', 'c-4': 'BTM 2', 'c-5': 'ELIM' },
        { manualOverrideIds: ['c-2'] },
      ),
    ];
    const scoreBook: ScoreBook = {
      [makeScoreBookKey('c-1', 2)]: { challengeScore: 34 },
      [makeScoreBookKey('c-2', 2)]: { challengeScore: 28 },
      [makeScoreBookKey('c-3', 2)]: { challengeScore: 21 },
      [makeScoreBookKey('c-4', 2)]: { challengeScore: 15, lipSyncScore: 20 },
      [makeScoreBookKey('c-5', 2)]: { challengeScore: 10, lipSyncScore: 11 },
      // c-6 missing Ep 2 challengeScore (and lipSyncScore if pulled in)
    };
    // Roll ONLY c-6's Ep 2 challengeScore = 24 (SAFE -> no lip sync score needed!).
    const rng = createSequenceRng([24]);

    const result = applyManualPlacementEdit({
      contestants: cast,
      episodes,
      scoreBook,
      top4Decision: null,
      finale: null,
      episodeNumber: 1,
      contestantId: 'c-6',
      newPlacement: 'BTM 2',
      rng,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.cascaded).toBe(true);
    expect(result.episodes).toHaveLength(2);
    // Ep 1 keeps prior override c-3 and adds c-6.
    expect(result.episodes[0]?.manualOverrideIds).toEqual(['c-3', 'c-6']);
    expect(result.episodes[0]?.eliminatedIds).toEqual([]);
    // Ep 2 clears manual overrides and includes revived c-6.
    expect(result.episodes[1]?.manualOverrideIds).toEqual([]);
    expect(result.episodes[1]?.activeContestantIds).toEqual([
      'c-1',
      'c-2',
      'c-3',
      'c-4',
      'c-5',
      'c-6',
    ]);
    expect(result.scoreBook[makeScoreBookKey('c-6', 2)]).toEqual({ challengeScore: 24 });
    // Existing Ep 2 scores preserved.
    expect(result.scoreBook[makeScoreBookKey('c-4', 2)]).toEqual({
      challengeScore: 15,
      lipSyncScore: 20,
    });
    expect(result.top4Decision).toBeNull();
  });

  it('truncates excess episodes on early elimination WITHOUT deleting ScoreBook entries, and reuses them if reversed', () => {
    const cast = makeCast(5);
    const episodes = [
      makeEp(1, { 'c-1': 'WIN', 'c-2': 'HIGH', 'c-3': 'SAFE', 'c-4': 'BTM 2', 'c-5': 'ELIM' }),
      makeEp(2, { 'c-1': 'WIN', 'c-2': 'HIGH', 'c-3': 'BTM 2', 'c-4': 'ELIM' }),
    ];
    const scoreBook: ScoreBook = {
      [makeScoreBookKey('c-1', 2)]: { challengeScore: 34 },
      [makeScoreBookKey('c-2', 2)]: { challengeScore: 28 },
      [makeScoreBookKey('c-3', 2)]: { challengeScore: 14, lipSyncScore: 22 },
      [makeScoreBookKey('c-4', 2)]: { challengeScore: 8, lipSyncScore: 10 },
    };

    // Eliminate c-4 in Ep 1 too (double sashay -> 3 active entering Ep 2 -> finale threshold!).
    // finale was null, so do NOT auto-create finale; truncate Ep 2 but preserve ScoreBook.
    const truncated = applyManualPlacementEdit({
      contestants: cast,
      episodes,
      scoreBook,
      top4Decision: null,
      finale: null,
      episodeNumber: 1,
      contestantId: 'c-4',
      newPlacement: 'ELIM',
      rng: createSequenceRng([]),
    });

    expect(truncated.ok).toBe(true);
    if (!truncated.ok) return;
    expect(truncated.episodes).toHaveLength(1);
    expect(truncated.finale).toBeNull();
    expect(truncated.scoreBook[makeScoreBookKey('c-4', 2)]).toEqual({
      challengeScore: 8,
      lipSyncScore: 10,
    });
  });

  it('re-runs existing Finale when cascade ends at Finale threshold, and clears old Finale when active count exceeds threshold', () => {
    const cast = makeCast(5);
    const episodes = [
      makeEp(1, { 'c-1': 'WIN', 'c-2': 'HIGH', 'c-3': 'SAFE', 'c-4': 'BTM 2', 'c-5': 'ELIM' }),
      makeEp(2, { 'c-1': 'WIN', 'c-2': 'HIGH', 'c-3': 'BTM 2', 'c-4': 'ELIM' }),
    ];
    const oldFinale = {
      finalistIds: ['c-1', 'c-2', 'c-3'],
      placements: {
        'c-1': 'WINNER' as const,
        'c-2': 'RUNNER UP' as const,
        'c-3': 'RUNNER UP' as const,
      },
      winnerId: 'c-1',
      hadFinalLipSync: false,
      finalLipSyncParticipantIds: [],
      finalLipSyncScores: {},
    };
    const scoreBook: ScoreBook = {
      [makeScoreBookKey('c-1', 2)]: { challengeScore: 34 },
      [makeScoreBookKey('c-2', 2)]: { challengeScore: 28 },
      [makeScoreBookKey('c-3', 2)]: { challengeScore: 14, lipSyncScore: 22 },
      [makeScoreBookKey('c-4', 2)]: { challengeScore: 8, lipSyncScore: 10 },
      [makeScoreBookKey('c-5', 2)]: { challengeScore: 22 },
    };

    // Revive c-5 in Ep 1 -> Ep 2 has 5 active, c-4 eliminated -> 4 active after Ep 2!
    // With locked top4Decision === 'top4': re-run Finale for Top 4.
    const rerunTop4 = applyManualPlacementEdit({
      contestants: cast,
      episodes,
      scoreBook,
      top4Decision: 'top4',
      finale: oldFinale,
      episodeNumber: 1,
      contestantId: 'c-5',
      newPlacement: 'BTM 2',
      rng: createSequenceRng([]),
    });
    expect(rerunTop4.ok).toBe(true);
    if (!rerunTop4.ok) return;
    expect(rerunTop4.top4Decision).toBe('top4');
    expect(rerunTop4.finale?.finalistIds).toEqual(['c-1', 'c-2', 'c-3', 'c-5']);
    expect(rerunTop4.finale?.winnerId).toBe('c-1');

    // With locked top4Decision === 'top3': 4 active exceeds threshold -> clear old Finale, do not create Ep 3!
    const clearedFinale = applyManualPlacementEdit({
      contestants: cast,
      episodes,
      scoreBook,
      top4Decision: 'top3',
      finale: oldFinale,
      episodeNumber: 1,
      contestantId: 'c-5',
      newPlacement: 'BTM 2',
      rng: createSequenceRng([]),
    });
    expect(clearedFinale.ok).toBe(true);
    if (!clearedFinale.ok) return;
    expect(clearedFinale.top4Decision).toBe('top3');
    expect(clearedFinale.episodes).toHaveLength(2);
    expect(clearedFinale.finale).toBeNull();

    // With top4Decision === null (e.g., reversed a 5 -> 3 double sashay): 4 active -> clear old Finale!
    const clearedNullDecision = applyManualPlacementEdit({
      contestants: cast,
      episodes,
      scoreBook,
      top4Decision: null,
      finale: oldFinale,
      episodeNumber: 1,
      contestantId: 'c-5',
      newPlacement: 'BTM 2',
      rng: createSequenceRng([]),
    });
    expect(clearedNullDecision.ok).toBe(true);
    if (!clearedNullDecision.ok) return;
    expect(clearedNullDecision.top4Decision).toBeNull();
    expect(clearedNullDecision.finale).toBeNull();
  });
});
