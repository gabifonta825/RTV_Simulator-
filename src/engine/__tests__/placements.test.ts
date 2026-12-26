import { describe, expect, it } from 'vitest';
import { assignChallengePlacements, type PlacementCandidate } from '../placements';

function makeCandidates(
  entries: Array<{ id: string; score: number; prePpe?: number | null; order?: number }>,
): PlacementCandidate[] {
  return entries.map((entry, index) => ({
    id: entry.id,
    order: entry.order ?? index,
    challengeScore: entry.score,
    prePpe: entry.prePpe ?? null,
  }));
}

describe('assignChallengePlacements — validation & baselines', () => {
  it('throws RangeError when fewer than 4 active contestants are provided', () => {
    const candidates = makeCandidates([
      { id: 'a', score: 30 },
      { id: 'b', score: 20 },
      { id: 'c', score: 10 },
    ]);
    expect(() => assignChallengePlacements(candidates, 1)).toThrow(RangeError);
  });

  it('assigns baseline placements for N = 8', () => {
    const candidates = makeCandidates([
      { id: 'q1', score: 36, prePpe: 3 },
      { id: 'q2', score: 32, prePpe: 3 },
      { id: 'q3', score: 30, prePpe: 3 },
      { id: 'q4', score: 24, prePpe: 3 },
      { id: 'q5', score: 20, prePpe: 3 },
      { id: 'q6', score: 16, prePpe: 3 },
      { id: 'q7', score: 12, prePpe: 3 },
      { id: 'q8', score: 8, prePpe: 3 },
    ]);
    const result = assignChallengePlacements(candidates, 2);
    expect(result.placements).toEqual({
      q1: 'WIN',
      q2: 'HIGH',
      q3: 'HIGH',
      q4: 'SAFE',
      q5: 'SAFE',
      q6: 'LOW',
    });
    expect(result.lipSyncContestantIds).toEqual(['q7', 'q8']);
  });

  it('assigns baseline placements for N = 7, 6, 5, and 4', () => {
    const r7 = assignChallengePlacements(
      makeCandidates([
        { id: 'a', score: 35, prePpe: 3 },
        { id: 'b', score: 30, prePpe: 3 },
        { id: 'c', score: 28, prePpe: 3 },
        { id: 'd', score: 20, prePpe: 3 },
        { id: 'e', score: 15, prePpe: 3 },
        { id: 'f', score: 10, prePpe: 3 },
        { id: 'g', score: 5, prePpe: 3 },
      ]),
      2,
    );
    expect(r7.placements).toEqual({ a: 'WIN', b: 'HIGH', c: 'HIGH', d: 'SAFE', e: 'LOW' });
    expect(r7.lipSyncContestantIds).toEqual(['f', 'g']);

    const r6 = assignChallengePlacements(
      makeCandidates([
        { id: 'a', score: 35, prePpe: 3 },
        { id: 'b', score: 30, prePpe: 3 },
        { id: 'c', score: 22, prePpe: 3 },
        { id: 'd', score: 15, prePpe: 3 },
        { id: 'e', score: 10, prePpe: 3 },
        { id: 'f', score: 5, prePpe: 3 },
      ]),
      2,
    );
    expect(r6.placements).toEqual({ a: 'WIN', b: 'HIGH', c: 'SAFE', d: 'LOW' });
    expect(r6.lipSyncContestantIds).toEqual(['e', 'f']);

    const r5 = assignChallengePlacements(
      makeCandidates([
        { id: 'a', score: 35, prePpe: 3 },
        { id: 'b', score: 30, prePpe: 3 },
        { id: 'c', score: 22, prePpe: 3 },
        { id: 'd', score: 10, prePpe: 3 },
        { id: 'e', score: 5, prePpe: 3 },
      ]),
      2,
    );
    expect(r5.placements).toEqual({ a: 'WIN', b: 'HIGH', c: 'SAFE' });
    expect(r5.lipSyncContestantIds).toEqual(['d', 'e']);

    const r4 = assignChallengePlacements(
      makeCandidates([
        { id: 'a', score: 35, prePpe: 3 },
        { id: 'b', score: 30, prePpe: 3 },
        { id: 'c', score: 10, prePpe: 3 },
        { id: 'd', score: 5, prePpe: 3 },
      ]),
      2,
    );
    expect(r4.placements).toEqual({ a: 'WIN', b: 'HIGH' });
    expect(r4.lipSyncContestantIds).toEqual(['c', 'd']);
  });
});

describe('assignChallengePlacements — N >= 7 ties', () => {
  it('handles 2-way WIN tie leaving 1 HIGH rank slot', () => {
    const result = assignChallengePlacements(
      makeCandidates([
        { id: 'a', score: 36, prePpe: 3 },
        { id: 'b', score: 36, prePpe: 3 },
        { id: 'c', score: 30, prePpe: 3 },
        { id: 'd', score: 30, prePpe: 3 },
        { id: 'e', score: 22, prePpe: 3 },
        { id: 'f', score: 15, prePpe: 3 },
        { id: 'g', score: 10, prePpe: 3 },
        { id: 'h', score: 5, prePpe: 3 },
      ]),
      2,
    );
    expect(result.placements).toEqual({
      a: 'WIN',
      b: 'WIN',
      c: 'HIGH',
      d: 'HIGH',
      e: 'SAFE',
      f: 'LOW',
    });
    expect(result.lipSyncContestantIds).toEqual(['g', 'h']);
  });

  it('awards 0 HIGHs on a 3+-way WIN tie', () => {
    const result = assignChallengePlacements(
      makeCandidates([
        { id: 'a', score: 36, prePpe: 3 },
        { id: 'b', score: 36, prePpe: 3 },
        { id: 'c', score: 36, prePpe: 3 },
        { id: 'd', score: 28, prePpe: 3 },
        { id: 'e', score: 15, prePpe: 3 },
        { id: 'f', score: 10, prePpe: 3 },
        { id: 'g', score: 5, prePpe: 3 },
      ]),
      2,
    );
    expect(result.placements).toEqual({
      a: 'WIN',
      b: 'WIN',
      c: 'WIN',
      d: 'SAFE',
      e: 'LOW',
    });
    expect(result.lipSyncContestantIds).toEqual(['f', 'g']);
  });

  it('gives all tied 2nd-highest HIGH and makes 3rd-highest SAFE', () => {
    const result = assignChallengePlacements(
      makeCandidates([
        { id: 'a', score: 36, prePpe: 3 },
        { id: 'b', score: 30, prePpe: 3 },
        { id: 'c', score: 30, prePpe: 3 },
        { id: 'd', score: 25, prePpe: 3 },
        { id: 'e', score: 15, prePpe: 3 },
        { id: 'f', score: 10, prePpe: 3 },
        { id: 'g', score: 5, prePpe: 3 },
      ]),
      2,
    );
    expect(result.placements).toEqual({
      a: 'WIN',
      b: 'HIGH',
      c: 'HIGH',
      d: 'SAFE',
      e: 'LOW',
    });
    expect(result.lipSyncContestantIds).toEqual(['f', 'g']);
  });

  it('gives all tied 3rd-highest HIGH (more than 2 HIGHs allowed)', () => {
    const result = assignChallengePlacements(
      makeCandidates([
        { id: 'a', score: 36, prePpe: 3 },
        { id: 'b', score: 32, prePpe: 3 },
        { id: 'c', score: 28, prePpe: 3 },
        { id: 'd', score: 28, prePpe: 3 },
        { id: 'e', score: 22, prePpe: 3 },
        { id: 'f', score: 15, prePpe: 3 },
        { id: 'g', score: 10, prePpe: 3 },
        { id: 'h', score: 5, prePpe: 3 },
      ]),
      2,
    );
    expect(result.placements).toEqual({
      a: 'WIN',
      b: 'HIGH',
      c: 'HIGH',
      d: 'HIGH',
      e: 'SAFE',
      f: 'LOW',
    });
    expect(result.lipSyncContestantIds).toEqual(['g', 'h']);
  });

  it('assigns LOW to all tied for 3rd-lowest score', () => {
    const result = assignChallengePlacements(
      makeCandidates([
        { id: 'a', score: 36, prePpe: 3 },
        { id: 'b', score: 30, prePpe: 3 },
        { id: 'c', score: 26, prePpe: 3 },
        { id: 'd', score: 15, prePpe: 3 },
        { id: 'e', score: 15, prePpe: 3 },
        { id: 'f', score: 10, prePpe: 3 },
        { id: 'g', score: 5, prePpe: 3 },
      ]),
      2,
    );
    expect(result.placements).toEqual({
      a: 'WIN',
      b: 'HIGH',
      c: 'HIGH',
      d: 'LOW',
      e: 'LOW',
    });
    expect(result.lipSyncContestantIds).toEqual(['f', 'g']);
  });

  it('resolves 2nd-lowest tie by PPE (saves higher PPE to LOW, pushes next-lowest up)', () => {
    const result = assignChallengePlacements(
      makeCandidates([
        { id: 'a', score: 36, prePpe: 4 },
        { id: 'b', score: 30, prePpe: 4 },
        { id: 'c', score: 26, prePpe: 4 },
        { id: 'd', score: 20, prePpe: 4 },
        { id: 'e', score: 10, prePpe: 10 / 3 }, // saved to LOW
        { id: 'f', score: 10, prePpe: 13 / 4 }, // lower unrounded PPE -> lip sync
        { id: 'g', score: 5, prePpe: 4 },
      ]),
      3,
    );
    expect(result.placements).toEqual({
      a: 'WIN',
      b: 'HIGH',
      c: 'HIGH',
      d: 'SAFE', // pushed out of LOW because e was saved-from-bottom
      e: 'LOW',
    });
    expect(result.lipSyncContestantIds).toEqual(['f', 'g']);
  });

  it('creates 3-way lip sync on 2nd-lowest tie when lowest PPE is tied, saving strictly higher PPE', () => {
    const result = assignChallengePlacements(
      makeCandidates([
        { id: 'a', score: 36, prePpe: 4 },
        { id: 'b', score: 30, prePpe: 4 },
        { id: 'c', score: 26, prePpe: 4 },
        { id: 'd', score: 20, prePpe: 4 },
        { id: 'e', score: 10, prePpe: 3.5 },
        { id: 'f', score: 10, prePpe: 2 },
        { id: 'g', score: 10, prePpe: 2 },
        { id: 'h', score: 5, prePpe: 4 },
      ]),
      2,
    );
    expect(result.placements).toEqual({
      a: 'WIN',
      b: 'HIGH',
      c: 'HIGH',
      d: 'SAFE',
      e: 'LOW',
    });
    expect(result.lipSyncContestantIds).toEqual(['f', 'g', 'h']);
  });

  it('sends all tied 2nd-lowest contestants to lip sync in Episode 1', () => {
    const result = assignChallengePlacements(
      makeCandidates([
        { id: 'a', score: 36 },
        { id: 'b', score: 30 },
        { id: 'c', score: 26 },
        { id: 'd', score: 20 },
        { id: 'e', score: 10 },
        { id: 'f', score: 10 },
        { id: 'g', score: 5 },
      ]),
      1,
    );
    expect(result.placements).toEqual({
      a: 'WIN',
      b: 'HIGH',
      c: 'HIGH',
      d: 'LOW',
    });
    expect(result.lipSyncContestantIds).toEqual(['e', 'f', 'g']);
  });

  it('resolves 3+-way absolute lowest tie using index-1 PPE cutoff', () => {
    const result = assignChallengePlacements(
      makeCandidates([
        { id: 'a', score: 36, prePpe: 4 },
        { id: 'b', score: 30, prePpe: 4 },
        { id: 'c', score: 26, prePpe: 4 },
        { id: 'd', score: 20, prePpe: 4 },
        { id: 'e', score: 5, prePpe: 4 }, // saved -> LOW
        { id: 'f', score: 5, prePpe: 2.5 }, // cutoff PPE = 2.5 -> lip sync
        { id: 'g', score: 5, prePpe: 2.5 }, // tied at cutoff -> lip sync
        { id: 'h', score: 5, prePpe: 1.5 }, // lowest PPE -> lip sync
      ]),
      2,
    );
    expect(result.placements).toEqual({
      a: 'WIN',
      b: 'HIGH',
      c: 'HIGH',
      d: 'SAFE',
      e: 'LOW',
    });
    expect(result.lipSyncContestantIds).toEqual(['f', 'g', 'h']);
  });

  it('sends all tied absolute-lowest contestants to lip sync in Episode 1', () => {
    const result = assignChallengePlacements(
      makeCandidates([
        { id: 'a', score: 36 },
        { id: 'b', score: 30 },
        { id: 'c', score: 26 },
        { id: 'd', score: 20 },
        { id: 'e', score: 5 },
        { id: 'f', score: 5 },
        { id: 'g', score: 5 },
      ]),
      1,
    );
    expect(result.placements).toEqual({
      a: 'WIN',
      b: 'HIGH',
      c: 'HIGH',
      d: 'LOW',
    });
    expect(result.lipSyncContestantIds).toEqual(['e', 'f', 'g']);
  });

  it('handles small distinct group collisions ([30,25,20x3,10x2] and [30,25x4,10x2])', () => {
    const caseA = assignChallengePlacements(
      makeCandidates([
        { id: 'a', score: 30, prePpe: 3 },
        { id: 'b', score: 25, prePpe: 3 },
        { id: 'c', score: 20, prePpe: 3 },
        { id: 'd', score: 20, prePpe: 3 },
        { id: 'e', score: 20, prePpe: 3 },
        { id: 'f', score: 10, prePpe: 3 },
        { id: 'g', score: 10, prePpe: 3 },
      ]),
      2,
    );
    expect(caseA.placements).toEqual({
      a: 'WIN',
      b: 'HIGH',
      c: 'LOW',
      d: 'LOW',
      e: 'LOW',
    });
    expect(caseA.lipSyncContestantIds).toEqual(['f', 'g']);

    const caseB = assignChallengePlacements(
      makeCandidates([
        { id: 'a', score: 30, prePpe: 3 },
        { id: 'b', score: 25, prePpe: 3 },
        { id: 'c', score: 25, prePpe: 3 },
        { id: 'd', score: 25, prePpe: 3 },
        { id: 'e', score: 25, prePpe: 3 },
        { id: 'f', score: 10, prePpe: 3 },
        { id: 'g', score: 10, prePpe: 3 },
      ]),
      2,
    );
    expect(caseB.placements).toEqual({
      a: 'WIN',
      b: 'LOW',
      c: 'LOW',
      d: 'LOW',
      e: 'LOW',
    });
    expect(caseB.lipSyncContestantIds).toEqual(['f', 'g']);
  });

  it('handles ADR-015 single remaining group (WIN when not saved-from-bottom, LOW when saved-from-bottom)', () => {
    const winCase = assignChallengePlacements(
      makeCandidates([
        { id: 'a', score: 30, prePpe: 3 },
        { id: 'b', score: 30, prePpe: 3 },
        { id: 'c', score: 30, prePpe: 3 },
        { id: 'd', score: 30, prePpe: 3 },
        { id: 'e', score: 30, prePpe: 3 },
        { id: 'f', score: 10, prePpe: 3 },
        { id: 'g', score: 10, prePpe: 3 },
      ]),
      2,
    );
    expect(winCase.placements).toEqual({
      a: 'WIN',
      b: 'WIN',
      c: 'WIN',
      d: 'WIN',
      e: 'WIN',
    });
    expect(winCase.lipSyncContestantIds).toEqual(['f', 'g']);

    const savedLowCase = assignChallengePlacements(
      makeCandidates([
        { id: 'a', score: 20, prePpe: 4 },
        { id: 'b', score: 20, prePpe: 4 },
        { id: 'c', score: 20, prePpe: 4 },
        { id: 'd', score: 20, prePpe: 4 },
        { id: 'e', score: 20, prePpe: 4 },
        { id: 'f', score: 20, prePpe: 2 },
        { id: 'g', score: 20, prePpe: 1 },
      ]),
      2,
    );
    expect(savedLowCase.placements).toEqual({
      a: 'LOW',
      b: 'LOW',
      c: 'LOW',
      d: 'LOW',
      e: 'LOW',
    });
    expect(savedLowCase.lipSyncContestantIds).toEqual(['f', 'g']);
  });

  it('sends all N >= 7 contestants to lip sync when all tie on both score and PPE', () => {
    const result = assignChallengePlacements(
      makeCandidates([
        { id: 'a', score: 20 },
        { id: 'b', score: 20 },
        { id: 'c', score: 20 },
        { id: 'd', score: 20 },
        { id: 'e', score: 20 },
        { id: 'f', score: 20 },
        { id: 'g', score: 20 },
      ]),
      1,
    );
    expect(result.placements).toEqual({});
    expect(result.lipSyncContestantIds).toEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
  });
});

describe('assignChallengePlacements — low counts (N = 6, 5, 4)', () => {
  it('handles N = 6 spec examples accurately', () => {
    const example1 = assignChallengePlacements(
      makeCandidates([
        { id: 'a', score: 30, prePpe: 3 },
        { id: 'b', score: 25, prePpe: 3 },
        { id: 'c', score: 25, prePpe: 3 },
        { id: 'd', score: 20, prePpe: 3 },
        { id: 'e', score: 15, prePpe: 3 },
        { id: 'f', score: 10, prePpe: 3 },
      ]),
      2,
    );
    expect(example1.placements).toEqual({ a: 'WIN', b: 'HIGH', c: 'HIGH', d: 'SAFE' });
    expect(example1.lipSyncContestantIds).toEqual(['e', 'f']);

    const example2 = assignChallengePlacements(
      makeCandidates([
        { id: 'a', score: 30, prePpe: 3 },
        { id: 'b', score: 30, prePpe: 3 },
        { id: 'c', score: 25, prePpe: 3 },
        { id: 'd', score: 20, prePpe: 3 },
        { id: 'e', score: 15, prePpe: 3 },
        { id: 'f', score: 10, prePpe: 3 },
      ]),
      2,
    );
    expect(example2.placements).toEqual({ a: 'WIN', b: 'WIN', c: 'SAFE', d: 'LOW' });
    expect(example2.lipSyncContestantIds).toEqual(['e', 'f']);
  });

  it('handles N = 6 saved-from-bottom LOW and higher-placement override', () => {
    const savedLow = assignChallengePlacements(
      makeCandidates([
        { id: 'a', score: 30, prePpe: 4 },
        { id: 'b', score: 25, prePpe: 4 },
        { id: 'c', score: 25, prePpe: 4 },
        { id: 'd', score: 15, prePpe: 4 }, // saved -> LOW
        { id: 'e', score: 15, prePpe: 2 }, // lip sync
        { id: 'f', score: 10, prePpe: 4 }, // lip sync
      ]),
      2,
    );
    expect(savedLow.placements).toEqual({ a: 'WIN', b: 'HIGH', c: 'HIGH', d: 'LOW' });
    expect(savedLow.lipSyncContestantIds).toEqual(['e', 'f']);

    const higherWins = assignChallengePlacements(
      makeCandidates([
        { id: 'a', score: 30, prePpe: 4 },
        { id: 'b', score: 20, prePpe: 4 }, // saved, becomes HIGH
        { id: 'c', score: 20, prePpe: 4 }, // saved, becomes HIGH
        { id: 'd', score: 20, prePpe: 4 }, // saved, becomes HIGH
        { id: 'e', score: 20, prePpe: 2 }, // lip sync
        { id: 'f', score: 10, prePpe: 4 }, // lip sync
      ]),
      2,
    );
    expect(higherWins.placements).toEqual({ a: 'WIN', b: 'HIGH', c: 'HIGH', d: 'HIGH' });
    expect(higherWins.lipSyncContestantIds).toEqual(['e', 'f']);

    const allTied6 = assignChallengePlacements(
      makeCandidates([
        { id: 'a', score: 20, prePpe: 3 },
        { id: 'b', score: 20, prePpe: 3 },
        { id: 'c', score: 20, prePpe: 3 },
        { id: 'd', score: 20, prePpe: 3 },
        { id: 'e', score: 20, prePpe: 3 },
        { id: 'f', score: 20, prePpe: 3 },
      ]),
      2,
    );
    expect(allTied6.placements).toEqual({});
    expect(allTied6.lipSyncContestantIds).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
  });

  it('handles N = 5 ties without LOW placements', () => {
    const winTie = assignChallengePlacements(
      makeCandidates([
        { id: 'a', score: 30, prePpe: 3 },
        { id: 'b', score: 30, prePpe: 3 },
        { id: 'c', score: 25, prePpe: 3 },
        { id: 'd', score: 15, prePpe: 3 },
        { id: 'e', score: 10, prePpe: 3 },
      ]),
      2,
    );
    expect(winTie.placements).toEqual({ a: 'WIN', b: 'WIN', c: 'SAFE' });
    expect(winTie.lipSyncContestantIds).toEqual(['d', 'e']);

    const highTie = assignChallengePlacements(
      makeCandidates([
        { id: 'a', score: 30, prePpe: 3 },
        { id: 'b', score: 25, prePpe: 3 },
        { id: 'c', score: 25, prePpe: 3 },
        { id: 'd', score: 15, prePpe: 3 },
        { id: 'e', score: 10, prePpe: 3 },
      ]),
      2,
    );
    expect(highTie.placements).toEqual({ a: 'WIN', b: 'HIGH', c: 'HIGH' });
    expect(highTie.lipSyncContestantIds).toEqual(['d', 'e']);

    const savedSafe = assignChallengePlacements(
      makeCandidates([
        { id: 'a', score: 30, prePpe: 4 },
        { id: 'b', score: 25, prePpe: 4 },
        { id: 'c', score: 15, prePpe: 4 }, // saved -> SAFE
        { id: 'd', score: 15, prePpe: 2 },
        { id: 'e', score: 10, prePpe: 4 },
      ]),
      2,
    );
    expect(savedSafe.placements).toEqual({ a: 'WIN', b: 'HIGH', c: 'SAFE' });
    expect(savedSafe.lipSyncContestantIds).toEqual(['d', 'e']);

    const threeWayBottom = assignChallengePlacements(
      makeCandidates([
        { id: 'a', score: 30, prePpe: 4 },
        { id: 'b', score: 25, prePpe: 4 },
        { id: 'c', score: 15, prePpe: 2 },
        { id: 'd', score: 15, prePpe: 2 },
        { id: 'e', score: 10, prePpe: 4 },
      ]),
      2,
    );
    expect(threeWayBottom.placements).toEqual({ a: 'WIN', b: 'HIGH' });
    expect(threeWayBottom.lipSyncContestantIds).toEqual(['c', 'd', 'e']);
  });

  it('handles N = 4 ties and preserves cast order in lipSyncContestantIds', () => {
    const winTie = assignChallengePlacements(
      makeCandidates([
        { id: 'z', score: 30, prePpe: 3, order: 3 },
        { id: 'y', score: 30, prePpe: 3, order: 1 },
        { id: 'x', score: 15, prePpe: 3, order: 2 },
        { id: 'w', score: 10, prePpe: 3, order: 0 },
      ]),
      2,
    );
    expect(winTie.placements).toEqual({ y: 'WIN', z: 'WIN' });
    expect(winTie.lipSyncContestantIds).toEqual(['w', 'x']);

    const threeWayLowSaved = assignChallengePlacements(
      makeCandidates([
        { id: 'a', score: 30, prePpe: 4 },
        { id: 'b', score: 10, prePpe: 4 }, // saved -> HIGH
        { id: 'c', score: 10, prePpe: 2 },
        { id: 'd', score: 10, prePpe: 1 },
      ]),
      2,
    );
    expect(threeWayLowSaved.placements).toEqual({ a: 'WIN', b: 'HIGH' });
    expect(threeWayLowSaved.lipSyncContestantIds).toEqual(['c', 'd']);

    const allTied4 = assignChallengePlacements(
      makeCandidates([
        { id: 'a', score: 20, prePpe: 3 },
        { id: 'b', score: 20, prePpe: 3 },
        { id: 'c', score: 20, prePpe: 3 },
        { id: 'd', score: 20, prePpe: 3 },
      ]),
      2,
    );
    expect(allTied4.placements).toEqual({});
    expect(allTied4.lipSyncContestantIds).toEqual(['a', 'b', 'c', 'd']);
  });
});
