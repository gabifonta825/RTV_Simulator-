import { describe, expect, it } from 'vitest';
import {
  MAX_FINAL_LIPSYNC_REROLLS,
  runFinale,
  shouldPromptTop4,
  shouldTriggerFinale,
} from '../finale';
import { createSequenceRng } from '../rng';
import { calculatePpe } from '../scoring';
import type { Contestant, EpisodeRecord, Placement } from '../types';

function makeCast(count: number): Contestant[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `c-${index + 1}`,
    order: index,
    name: `Queen ${index + 1}`,
  }));
}

function makeEpisode(episodeNumber: number, placements: Record<string, Placement>): EpisodeRecord {
  return {
    episodeNumber,
    activeContestantIds: Object.keys(placements),
    placements,
    lipSyncContestantIds: [],
    eliminatedIds: Object.entries(placements)
      .filter(([, p]) => p === 'ELIM')
      .map(([id]) => id),
    manualOverrideIds: [],
    outcomeType: 'single_elim',
  };
}

describe('shouldPromptTop4 & shouldTriggerFinale', () => {
  it('prompts Top 4 decision ONLY when activeCount === 4 and top4Decision is null', () => {
    expect(shouldPromptTop4(4, null)).toBe(true);
    expect(shouldPromptTop4(5, null)).toBe(false);
    expect(shouldPromptTop4(3, null)).toBe(false);
    expect(shouldPromptTop4(2, null)).toBe(false);
    expect(shouldPromptTop4(4, 'top3')).toBe(false);
    expect(shouldPromptTop4(4, 'top4')).toBe(false);
  });

  it('triggers Finale at <= 3 active contestants or at 4 when top4Decision is top4', () => {
    expect(shouldTriggerFinale(3, null)).toBe(true);
    expect(shouldTriggerFinale(3, 'top3')).toBe(true);
    expect(shouldTriggerFinale(2, null)).toBe(true);
    expect(shouldTriggerFinale(4, 'top4')).toBe(true);
    expect(shouldTriggerFinale(5, null)).toBe(false);
    expect(shouldTriggerFinale(4, null)).toBe(false);
    expect(shouldTriggerFinale(4, 'top3')).toBe(false);
  });
});

describe('runFinale', () => {
  it('throws RangeError when fewer than 2 finalists are provided', () => {
    expect(() =>
      runFinale({
        contestants: makeCast(4),
        finalistIds: ['c-1'],
        episodes: [],
        rng: createSequenceRng([]),
      }),
    ).toThrow(RangeError);
  });

  it('crowns the unique highest unrounded PPE winner with zero RNG calls (Top 4, Top 3, Final 2)', () => {
    const cast = makeCast(4);
    // c-1: (5 + 3 + 2)/3 = 10/3 (3.333...)
    // c-2: (4 + 3 + 3 + 3)/4 = 13/4 (3.25) -> Wait make c-2 closer to 3.33:
    // Ep1..3: c-1=WIN(5),SAFE(3),LOW(2) => 10/3 = 3.3333...
    // Ep1..4: c-2=HIGH(4),SAFE(3),SAFE(3),SAFE(3) => 13/4 = 3.25
    const episodes = [
      makeEpisode(1, { 'c-1': 'WIN', 'c-2': 'HIGH', 'c-3': 'SAFE', 'c-4': 'LOW' }),
      makeEpisode(2, { 'c-1': 'SAFE', 'c-2': 'SAFE', 'c-3': 'LOW', 'c-4': 'LOW' }),
      makeEpisode(3, { 'c-1': 'LOW', 'c-2': 'SAFE', 'c-3': 'BTM 2', 'c-4': 'BTM 2' }),
      makeEpisode(4, { 'c-2': 'SAFE', 'c-3': 'BTM 2', 'c-4': 'BTM 2' }),
    ];

    const emptyRng = createSequenceRng([]);
    const top4 = runFinale({
      contestants: cast,
      finalistIds: ['c-4', 'c-2', 'c-1', 'c-3'],
      episodes,
      rng: emptyRng,
    });
    expect(top4).toEqual({
      finalistIds: ['c-1', 'c-2', 'c-3', 'c-4'],
      placements: {
        'c-1': 'WINNER',
        'c-2': 'RUNNER UP',
        'c-3': 'RUNNER UP',
        'c-4': 'RUNNER UP',
      },
      winnerId: 'c-1',
      hadFinalLipSync: false,
      finalLipSyncParticipantIds: [],
      finalLipSyncScores: {},
    });

    const top3 = runFinale({
      contestants: cast,
      finalistIds: ['c-1', 'c-2', 'c-3'],
      episodes,
      rng: emptyRng,
    });
    expect(top3.winnerId).toBe('c-1');
    expect(top3.placements).toEqual({ 'c-1': 'WINNER', 'c-2': 'RUNNER UP', 'c-3': 'RUNNER UP' });

    const final2 = runFinale({
      contestants: cast,
      finalistIds: ['c-1', 'c-2'],
      episodes,
      rng: emptyRng,
    });
    expect(final2.winnerId).toBe('c-1');
    expect(final2.placements).toEqual({ 'c-1': 'WINNER', 'c-2': 'RUNNER UP' });

    // Confirm Finale does not alter PPE calculation.
    expect(calculatePpe('c-1', episodes)).toBe(10 / 3);
  });

  it('triggers Final Lip Sync on 2-way PPE tie, marks non-tied finalists bronze ELIM, and disables double shantay/sashay', () => {
    const cast = makeCast(4);
    const episodes = [
      makeEpisode(1, { 'c-1': 'WIN', 'c-2': 'WIN', 'c-3': 'HIGH', 'c-4': 'SAFE' }),
      makeEpisode(2, { 'c-1': 'SAFE', 'c-2': 'SAFE', 'c-3': 'LOW', 'c-4': 'BTM 2' }),
    ];

    // Double shantay scores (35 vs 36) do NOT cause a draw.
    const shantayAttempt = runFinale({
      contestants: cast,
      finalistIds: ['c-1', 'c-2', 'c-3', 'c-4'],
      episodes,
      rng: createSequenceRng([35, 36]),
    });
    expect(shantayAttempt).toEqual({
      finalistIds: ['c-1', 'c-2', 'c-3', 'c-4'],
      placements: {
        'c-1': 'RUNNER UP',
        'c-2': 'WINNER',
        'c-3': 'ELIM',
        'c-4': 'ELIM',
      },
      winnerId: 'c-2',
      hadFinalLipSync: true,
      finalLipSyncParticipantIds: ['c-1', 'c-2'],
      finalLipSyncScores: { 'c-1': 35, 'c-2': 36 },
    });

    // Double sashay scores (2 vs 3) still crown the higher scorer.
    const sashayAttempt = runFinale({
      contestants: cast,
      finalistIds: ['c-1', 'c-2', 'c-3', 'c-4'],
      episodes,
      rng: createSequenceRng([3, 2]),
    });
    expect(sashayAttempt.winnerId).toBe('c-1');
    expect(sashayAttempt.placements['c-2']).toBe('RUNNER UP');
    expect(sashayAttempt.placements['c-3']).toBe('ELIM');
    expect(sashayAttempt.placements['c-4']).toBe('ELIM');
  });

  it('re-rolls 2-way Final Lip Sync ties until a unique highest score emerges', () => {
    const cast = makeCast(2);
    const episodes = [makeEpisode(1, { 'c-1': 'WIN', 'c-2': 'WIN' })];

    const result = runFinale({
      contestants: cast,
      finalistIds: ['c-1', 'c-2'],
      episodes,
      rng: createSequenceRng([22, 22, 14, 14, 19, 27]),
    });

    expect(result.winnerId).toBe('c-2');
    expect(result.finalLipSyncScores).toEqual({ 'c-1': 19, 'c-2': 27 });
  });

  it('re-rolls ALL 3 Final Lip Sync participants together when top score ties (ADR-015)', () => {
    const cast = makeCast(3);
    const episodes = [makeEpisode(1, { 'c-1': 'WIN', 'c-2': 'WIN', 'c-3': 'WIN' })];

    // Round 1: [30, 30, 20] -> tied at top -> re-roll ALL 3
    // Round 2: [18, 25, 21] -> c-2 wins with 25 strictly beating 18 and 21!
    const result = runFinale({
      contestants: cast,
      finalistIds: ['c-3', 'c-1', 'c-2'],
      episodes,
      rng: createSequenceRng([30, 30, 20, 18, 25, 21]),
    });

    expect(result).toEqual({
      finalistIds: ['c-1', 'c-2', 'c-3'],
      placements: {
        'c-1': 'RUNNER UP',
        'c-2': 'WINNER',
        'c-3': 'RUNNER UP',
      },
      winnerId: 'c-2',
      hadFinalLipSync: true,
      finalLipSyncParticipantIds: ['c-1', 'c-2', 'c-3'],
      finalLipSyncScores: { 'c-1': 18, 'c-2': 25, 'c-3': 21 },
    });
  });

  it('throws an Error if Final Lip Sync exceeds max reroll safety guard', () => {
    const cast = makeCast(2);
    const episodes = [makeEpisode(1, { 'c-1': 'WIN', 'c-2': 'WIN' })];
    const endlessTieRng = { nextInt: () => 20 };

    expect(() =>
      runFinale({
        contestants: cast,
        finalistIds: ['c-1', 'c-2'],
        episodes,
        rng: endlessTieRng,
      }),
    ).toThrow(new RegExp(`${MAX_FINAL_LIPSYNC_REROLLS}`));
  });
});
