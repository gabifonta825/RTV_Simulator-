import { describe, expect, it } from 'vitest';
import { resolveLipSync, type LipSyncParticipant } from '../lipsync';

function p(
  id: string,
  lipSyncScore: number,
  prePpe: number | null,
  options: { name?: string; order?: number } = {},
): LipSyncParticipant {
  return {
    id,
    name: options.name ?? id,
    order: options.order ?? 0,
    lipSyncScore,
    prePpe,
  };
}

describe('resolveLipSync — validation', () => {
  it('throws RangeError when fewer than 2 participants are passed', () => {
    expect(() =>
      resolveLipSync({
        participants: [p('a', 20, 3)],
        episodeNumber: 2,
        activeCount: 6,
      }),
    ).toThrow(RangeError);
  });
});

describe('resolveLipSync — 2-way rules & threshold boundaries', () => {
  it('eliminates the lower scorer in a standard 2-way lip sync', () => {
    const result = resolveLipSync({
      participants: [p('b', 18, 3, { order: 2 }), p('a', 25, 2, { order: 0 })],
      episodeNumber: 2,
      activeCount: 8,
    });
    expect(result).toEqual({
      outcomeType: 'single_elim',
      placements: { a: 'BTM 2', b: 'ELIM' },
      stayedIds: ['a'],
      eliminatedIds: ['b'],
    });
  });

  it('triggers double shantay when both score > 30 and prePpe >= 3 (Ep 2+)', () => {
    const result = resolveLipSync({
      participants: [p('a', 31, 3, { order: 0 }), p('b', 36, 9 / 3, { order: 1 })],
      episodeNumber: 3,
      activeCount: 8,
    });
    expect(result).toEqual({
      outcomeType: 'multi_shantay',
      placements: { a: 'BTM 2', b: 'BTM 2' },
      stayedIds: ['a', 'b'],
      eliminatedIds: [],
    });
  });

  it('blocks double shantay at score boundary 30 or when one contestant has prePpe < 3', () => {
    const scoreBoundary = resolveLipSync({
      participants: [p('a', 30, 4, { order: 0 }), p('b', 35, 4, { order: 1 })],
      episodeNumber: 2,
      activeCount: 8,
    });
    expect(scoreBoundary.outcomeType).toBe('single_elim');
    expect(scoreBoundary.eliminatedIds).toEqual(['a']);

    const ppeBoundary = resolveLipSync({
      participants: [p('a', 32, 8 / 3, { order: 0 }), p('b', 35, 3, { order: 1 })],
      episodeNumber: 4,
      activeCount: 8,
    });
    expect(ppeBoundary.outcomeType).toBe('single_elim');
    expect(ppeBoundary.eliminatedIds).toEqual(['a']);
  });

  it('triggers double sashay when both score < 7 and prePpe < 3 (Ep 2+)', () => {
    const result = resolveLipSync({
      participants: [p('a', 6, 8 / 3, { order: 0 }), p('b', 1, 2, { order: 1 })],
      episodeNumber: 4,
      activeCount: 8,
    });
    expect(result).toEqual({
      outcomeType: 'multi_sashay',
      placements: { a: 'ELIM', b: 'ELIM' },
      stayedIds: [],
      eliminatedIds: ['a', 'b'],
    });
  });

  it('blocks double sashay at score boundary 7 or when one contestant has prePpe >= 3', () => {
    const scoreBoundary = resolveLipSync({
      participants: [p('a', 7, 2, { order: 0 }), p('b', 3, 2, { order: 1 })],
      episodeNumber: 2,
      activeCount: 8,
    });
    expect(scoreBoundary.outcomeType).toBe('single_elim');
    expect(scoreBoundary.eliminatedIds).toEqual(['b']);

    const ppeBoundary = resolveLipSync({
      participants: [p('a', 5, 3, { order: 0 }), p('b', 4, 2, { order: 1 })],
      episodeNumber: 2,
      activeCount: 8,
    });
    expect(ppeBoundary.outcomeType).toBe('single_elim');
    expect(ppeBoundary.eliminatedIds).toEqual(['b']);
  });

  it('bypasses PPE gates in Episode 1 for double shantay, double sashay, and equal-score draw', () => {
    const shantay = resolveLipSync({
      participants: [p('a', 31, null, { order: 0 }), p('b', 32, null, { order: 1 })],
      episodeNumber: 1,
      activeCount: 10,
    });
    expect(shantay.outcomeType).toBe('multi_shantay');
    expect(shantay.eliminatedIds).toEqual([]);

    const sashay = resolveLipSync({
      participants: [p('a', 5, null, { order: 0 }), p('b', 6, null, { order: 1 })],
      episodeNumber: 1,
      activeCount: 10,
    });
    expect(sashay.outcomeType).toBe('multi_sashay');
    expect(sashay.eliminatedIds).toEqual(['a', 'b']);

    const draw = resolveLipSync({
      participants: [p('a', 20, null, { order: 0 }), p('b', 20, null, { order: 1 })],
      episodeNumber: 1,
      activeCount: 10,
    });
    expect(draw).toEqual({
      outcomeType: 'draw',
      placements: { a: 'BTM 2', b: 'BTM 2' },
      stayedIds: ['a', 'b'],
      eliminatedIds: [],
    });
  });

  it('breaks equal-score non-shantay ties by unrounded PPE (or draw if tied)', () => {
    const elimByPpe = resolveLipSync({
      participants: [p('a', 20, 10 / 3, { order: 0 }), p('b', 20, 13 / 4, { order: 1 })],
      episodeNumber: 5,
      activeCount: 8,
    });
    expect(elimByPpe).toEqual({
      outcomeType: 'single_elim',
      placements: { a: 'BTM 2', b: 'ELIM' },
      stayedIds: ['a'],
      eliminatedIds: ['b'],
    });

    const draw = resolveLipSync({
      participants: [p('a', 20, 10 / 3, { order: 0 }), p('b', 20, 20 / 6, { order: 1 })],
      episodeNumber: 5,
      activeCount: 8,
    });
    expect(draw).toEqual({
      outcomeType: 'draw',
      placements: { a: 'BTM 2', b: 'BTM 2' },
      stayedIds: ['a', 'b'],
      eliminatedIds: [],
    });
  });
});

describe('resolveLipSync — 3+-way rules & min-2-finalists guard', () => {
  it('supports partial 3-way multi-sashay (2 sashay, 1 stays BTM 2)', () => {
    const result = resolveLipSync({
      participants: [
        p('c', 22, 4, { order: 2 }),
        p('a', 4, 2, { order: 0 }),
        p('b', 5, 2.5, { order: 1 }),
      ],
      episodeNumber: 3,
      activeCount: 8,
    });
    expect(result).toEqual({
      outcomeType: 'multi_sashay',
      placements: { a: 'ELIM', b: 'ELIM', c: 'BTM 2' },
      stayedIds: ['c'],
      eliminatedIds: ['a', 'b'],
    });
  });

  it('triggers 3-way multi-shantay only when all lowest scorers qualify', () => {
    const pass = resolveLipSync({
      participants: [
        p('a', 31, 3.5, { order: 0 }),
        p('b', 31, 3.0, { order: 1 }),
        p('c', 35, 1.5, { order: 2 }), // higher score, low PPE does not block lowestGroup
      ],
      episodeNumber: 3,
      activeCount: 8,
    });
    expect(pass.outcomeType).toBe('multi_shantay');
    expect(pass.stayedIds).toEqual(['a', 'b', 'c']);
    expect(pass.eliminatedIds).toEqual([]);

    const failNotInLowest = resolveLipSync({
      participants: [
        p('a', 32, 4, { order: 0 }),
        p('b', 34, 4, { order: 1 }),
        p('c', 18, 4, { order: 2 }), // unique lowest doesn't qualify
      ],
      episodeNumber: 3,
      activeCount: 8,
    });
    expect(failNotInLowest.outcomeType).toBe('single_elim');
    expect(failNotInLowest.eliminatedIds).toEqual(['c']);

    const failTiedLowest = resolveLipSync({
      participants: [
        p('a', 31, 4, { order: 0 }),
        p('b', 31, 2.5, { order: 1 }), // tied lowest, prePpe < 3 -> fails shantay eligibility
        p('c', 35, 4, { order: 2 }),
      ],
      episodeNumber: 3,
      activeCount: 8,
    });
    expect(failTiedLowest.outcomeType).toBe('single_elim');
    expect(failTiedLowest.eliminatedIds).toEqual(['b']);
  });

  it('caps triple-sashay attempt at Final 4 to 2 eliminations (min-2-finalists guard)', () => {
    const byScore = resolveLipSync({
      participants: [
        p('a', 6, 2, { name: 'Alpha', order: 0 }),
        p('b', 3, 2.5, { name: 'Beta', order: 1 }),
        p('c', 5, 1.5, { name: 'Gamma', order: 2 }),
      ],
      episodeNumber: 6,
      activeCount: 4,
    });
    expect(byScore).toEqual({
      outcomeType: 'multi_sashay',
      placements: { a: 'BTM 2', b: 'ELIM', c: 'ELIM' },
      stayedIds: ['a'],
      eliminatedIds: ['b', 'c'],
    });

    const byPpeAndName = resolveLipSync({
      participants: [
        p('c', 5, 2, { name: 'charlie', order: 2 }),
        p('b', 5, 2, { name: 'Bravo', order: 1 }),
        p('a', 5, 1.5, { name: 'alpha', order: 0 }),
      ],
      episodeNumber: 6,
      activeCount: 4,
    });
    // Lowest PPE ('a') eliminated first, then tie-break between 'Bravo' and 'charlie' picks 'Bravo' (A-Z)
    expect(byPpeAndName).toEqual({
      outcomeType: 'multi_sashay',
      placements: { a: 'ELIM', b: 'ELIM', c: 'BTM 2' },
      stayedIds: ['c'],
      eliminatedIds: ['a', 'b'],
    });
  });

  it('returns multi_sashay draw-free stayedIds/eliminatedIds sorted by cast order', () => {
    const result = resolveLipSync({
      participants: [
        p('q3', 25, 3, { order: 3 }),
        p('q1', 10, 3, { order: 1 }),
        p('q2', 10, 3, { order: 2 }),
      ],
      episodeNumber: 4,
      activeCount: 7,
    });
    expect(result).toEqual({
      outcomeType: 'draw',
      placements: { q1: 'BTM 2', q2: 'BTM 2', q3: 'BTM 2' },
      stayedIds: ['q1', 'q2', 'q3'],
      eliminatedIds: [],
    });
  });
});
