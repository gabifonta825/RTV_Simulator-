import { describe, expect, it } from 'vitest';
import { runCompetitiveEpisode } from '../episode';
import { createSequenceRng } from '../rng';
import { makeScoreBookKey, type Contestant, type EpisodeRecord, type ScoreBook } from '../types';

function makeCast(count: number): Contestant[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `c-${index + 1}`,
    order: index,
    name: `Queen ${index + 1}`,
  }));
}

describe('runCompetitiveEpisode', () => {
  it('generates challenge and lip sync scores in cast order for Episode 1', () => {
    const cast = makeCast(6);
    // Out-of-order input verifies the runner sorts by contestant.order ascending.
    const activeIds = ['c-6', 'c-2', 'c-4', 'c-1', 'c-5', 'c-3'];
    // Challenge scores in cast order: c-1=35, c-2=29, c-3=22, c-4=15, c-5=10, c-6=5
    // Lip sync scores in cast order: c-5=28, c-6=12
    const rng = createSequenceRng([35, 29, 22, 15, 10, 5, 28, 12]);

    const result = runCompetitiveEpisode({
      episodeNumber: 1,
      contestants: cast,
      activeContestantIds: activeIds,
      priorEpisodes: [],
      scoreBook: {},
      rng,
    });

    expect(result.episode).toEqual({
      episodeNumber: 1,
      activeContestantIds: ['c-1', 'c-2', 'c-3', 'c-4', 'c-5', 'c-6'],
      placements: {
        'c-1': 'WIN',
        'c-2': 'HIGH',
        'c-3': 'SAFE',
        'c-4': 'LOW',
        'c-5': 'BTM 2',
        'c-6': 'ELIM',
      },
      lipSyncContestantIds: ['c-5', 'c-6'],
      eliminatedIds: ['c-6'],
      manualOverrideIds: [],
      outcomeType: 'single_elim',
    });

    expect(result.scoreBook[makeScoreBookKey('c-1', 1)]).toEqual({ challengeScore: 35 });
    expect(result.scoreBook[makeScoreBookKey('c-4', 1)]).toEqual({ challengeScore: 15 });
    expect(result.scoreBook[makeScoreBookKey('c-5', 1)]).toEqual({
      challengeScore: 10,
      lipSyncScore: 28,
    });
    expect(result.scoreBook[makeScoreBookKey('c-6', 1)]).toEqual({
      challengeScore: 5,
      lipSyncScore: 12,
    });
  });

  it('reuses existing ScoreBook entries without calling RNG and does not mutate input', () => {
    const cast = makeCast(4);
    const originalScoreBook: ScoreBook = {
      [makeScoreBookKey('c-1', 2)]: { challengeScore: 34 },
      [makeScoreBookKey('c-2', 2)]: { challengeScore: 25 },
      [makeScoreBookKey('c-3', 2)]: { challengeScore: 12, lipSyncScore: 20 },
      // c-4 missing both challengeScore and lipSyncScore
    };
    const priorEpisodes: EpisodeRecord[] = [
      {
        episodeNumber: 1,
        activeContestantIds: ['c-1', 'c-2', 'c-3', 'c-4'],
        placements: { 'c-1': 'WIN', 'c-2': 'HIGH', 'c-3': 'BTM 2', 'c-4': 'BTM 2' },
        lipSyncContestantIds: ['c-3', 'c-4'],
        eliminatedIds: [],
        manualOverrideIds: [],
        outcomeType: 'draw',
      },
    ];
    // Only 2 RNG calls should be consumed: c-4 challenge (8), c-4 lipSync (30).
    const rng = createSequenceRng([8, 30]);
    const snapshot = structuredClone(originalScoreBook);

    const result = runCompetitiveEpisode({
      episodeNumber: 2,
      contestants: cast,
      activeContestantIds: ['c-1', 'c-2', 'c-3', 'c-4'],
      priorEpisodes,
      scoreBook: originalScoreBook,
      rng,
    });

    expect(originalScoreBook).toEqual(snapshot);
    expect(result.scoreBook[makeScoreBookKey('c-3', 2)]).toEqual({
      challengeScore: 12,
      lipSyncScore: 20,
    });
    expect(result.scoreBook[makeScoreBookKey('c-4', 2)]).toEqual({
      challengeScore: 8,
      lipSyncScore: 30,
    });
    expect(result.episode.placements).toEqual({
      'c-1': 'WIN',
      'c-2': 'HIGH',
      'c-3': 'ELIM',
      'c-4': 'BTM 2',
    });
  });

  it('passes exact unrounded pre-episode PPE into both placements and lip sync resolution', () => {
    const cast = makeCast(7);
    // Ep 1-3 give c-5 PPE = 10/3 (3.333...), c-6 PPE = 10/3 (3.333...) ->Wait make c-6 slightly lower:
    // c-5: WIN(5)+SAFE(3)+LOW(2) = 10/3 (3.333...)
    // c-6: HIGH(4)+SAFE(3)+LOW(2) = 9/3 = 3.000
    // c-7: BTM 2(1)+BTM 2(1)+BTM 2(1) = 1.000
    const priorEpisodes: EpisodeRecord[] = [
      {
        episodeNumber: 1,
        activeContestantIds: cast.map((c) => c.id),
        placements: {
          'c-1': 'WIN',
          'c-2': 'HIGH',
          'c-3': 'HIGH',
          'c-4': 'SAFE',
          'c-5': 'WIN',
          'c-6': 'HIGH',
          'c-7': 'BTM 2',
        },
        lipSyncContestantIds: [],
        eliminatedIds: [],
        manualOverrideIds: [],
        outcomeType: 'draw',
      },
      {
        episodeNumber: 2,
        activeContestantIds: cast.map((c) => c.id),
        placements: {
          'c-1': 'WIN',
          'c-2': 'HIGH',
          'c-3': 'HIGH',
          'c-4': 'SAFE',
          'c-5': 'SAFE',
          'c-6': 'SAFE',
          'c-7': 'BTM 2',
        },
        lipSyncContestantIds: [],
        eliminatedIds: [],
        manualOverrideIds: [],
        outcomeType: 'draw',
      },
      {
        episodeNumber: 3,
        activeContestantIds: cast.map((c) => c.id),
        placements: {
          'c-1': 'WIN',
          'c-2': 'HIGH',
          'c-3': 'HIGH',
          'c-4': 'SAFE',
          'c-5': 'LOW',
          'c-6': 'LOW',
          'c-7': 'BTM 2',
        },
        lipSyncContestantIds: [],
        eliminatedIds: [],
        manualOverrideIds: [],
        outcomeType: 'draw',
      },
    ];
    // c-5 & c-6 tie at 2nd-lowest (score 10): c-5 saved to LOW (10/3 > 3.0), c-6 enters lip sync with c-7.
    // Lip sync scores both 20 -> c-7 eliminated by lower prePpe (1.0 < 3.0).
    const rng = createSequenceRng([35, 30, 26, 20, 10, 10, 5, 20, 20]);

    const result = runCompetitiveEpisode({
      episodeNumber: 4,
      contestants: cast,
      activeContestantIds: cast.map((c) => c.id),
      priorEpisodes,
      scoreBook: {},
      rng,
    });

    expect(result.episode.placements).toEqual({
      'c-1': 'WIN',
      'c-2': 'HIGH',
      'c-3': 'HIGH',
      'c-4': 'SAFE',
      'c-5': 'LOW',
      'c-6': 'BTM 2',
      'c-7': 'ELIM',
    });
    expect(result.episode.lipSyncContestantIds).toEqual(['c-6', 'c-7']);
    expect(result.episode.eliminatedIds).toEqual(['c-7']);
    expect(result.episode.outcomeType).toBe('single_elim');
  });

  it('throws when an active contestant ID is missing from contestants list', () => {
    const cast = makeCast(4);
    expect(() =>
      runCompetitiveEpisode({
        episodeNumber: 1,
        contestants: cast,
        activeContestantIds: ['c-1', 'c-2', 'c-3', 'unknown'],
        priorEpisodes: [],
        scoreBook: {},
        rng: createSequenceRng([10, 20, 30, 15]),
      }),
    ).toThrow(Error);
  });
});
