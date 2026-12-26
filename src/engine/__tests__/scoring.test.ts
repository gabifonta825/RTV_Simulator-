import { describe, expect, it } from 'vitest';
import {
  MAX_SCORE,
  MIN_SCORE,
  PERFORMANCE_TIERS_DESC,
  PLACEMENT_POINTS,
  calculateAllPpes,
  calculatePpe,
  formatPpe,
  getPerformanceTier,
  getPlacementPoints,
} from '../scoring';
import type { EpisodeRecord, Placement } from '../types';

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

describe('scoring constants and tiers', () => {
  it('defines score bounds 1..36 and tiers ordered best to worst', () => {
    expect(MIN_SCORE).toBe(1);
    expect(MAX_SCORE).toBe(36);
    expect(PERFORMANCE_TIERS_DESC).toEqual([
      'amazing',
      'good',
      'slightly above average',
      'average',
      'below average',
      'very bad',
    ]);
  });

  it('maps every tier boundary accurately', () => {
    expect(getPerformanceTier(1)).toBe('very bad');
    expect(getPerformanceTier(6)).toBe('very bad');
    expect(getPerformanceTier(7)).toBe('below average');
    expect(getPerformanceTier(12)).toBe('below average');
    expect(getPerformanceTier(13)).toBe('average');
    expect(getPerformanceTier(18)).toBe('average');
    expect(getPerformanceTier(19)).toBe('slightly above average');
    expect(getPerformanceTier(24)).toBe('slightly above average');
    expect(getPerformanceTier(25)).toBe('good');
    expect(getPerformanceTier(30)).toBe('good');
    expect(getPerformanceTier(31)).toBe('amazing');
    expect(getPerformanceTier(36)).toBe('amazing');
  });

  it('throws RangeError for out-of-range or non-integer scores', () => {
    expect(() => getPerformanceTier(0)).toThrow(RangeError);
    expect(() => getPerformanceTier(37)).toThrow(RangeError);
    expect(() => getPerformanceTier(-5)).toThrow(RangeError);
    expect(() => getPerformanceTier(15.5)).toThrow(RangeError);
    expect(() => getPerformanceTier(Number.NaN)).toThrow(RangeError);
  });

  it('maps all 6 competitive placements to points', () => {
    expect(PLACEMENT_POINTS).toEqual({
      WIN: 5,
      HIGH: 4,
      SAFE: 3,
      LOW: 2,
      'BTM 2': 1,
      ELIM: 0,
    });
    expect(getPlacementPoints('WIN')).toBe(5);
    expect(getPlacementPoints('HIGH')).toBe(4);
    expect(getPlacementPoints('SAFE')).toBe(3);
    expect(getPlacementPoints('LOW')).toBe(2);
    expect(getPlacementPoints('BTM 2')).toBe(1);
    expect(getPlacementPoints('ELIM')).toBe(0);
  });
});

describe('calculatePpe & formatPpe', () => {
  it('returns null when contestant has competed in zero episodes (Episode 1)', () => {
    expect(calculatePpe('c-1', [])).toBeNull();
    expect(calculatePpe('c-1', [makeEpisode(1, { 'c-2': 'WIN' })])).toBeNull();
  });

  it('preserves exact unrounded PPE values across competitive episodes', () => {
    const episodes = [
      makeEpisode(1, { 'c-1': 'WIN', 'c-2': 'SAFE', 'c-3': 'HIGH' }),
      makeEpisode(2, { 'c-1': 'SAFE', 'c-2': 'ELIM', 'c-3': 'HIGH' }),
      makeEpisode(3, { 'c-1': 'LOW', 'c-3': 'LOW' }),
    ];

    const ppe1 = calculatePpe('c-1', episodes); // (5 + 3 + 2) / 3 = 10/3
    const ppe2 = calculatePpe('c-2', episodes); // (3 + 0) / 2 = 1.5 (Ep 3 excluded)
    const ppe3 = calculatePpe('c-3', episodes); // (4 + 4 + 2) / 3 = 10/3

    expect(ppe1).toBe(10 / 3);
    expect(ppe1).toBeGreaterThan(3.33);
    expect(ppe1).toBe(ppe3);
    expect(ppe2).toBe(1.5);
  });

  it('computes unrounded PPE map for all specified contestants', () => {
    const episodes = [
      makeEpisode(1, { 'c-1': 'WIN', 'c-2': 'ELIM' }),
      makeEpisode(2, { 'c-1': 'HIGH' }),
    ];
    expect(calculateAllPpes(['c-1', 'c-2', 'c-3'], episodes)).toEqual({
      'c-1': 4.5,
      'c-2': 0,
      'c-3': null,
    });
  });

  it('formats PPE to exactly 2 decimal places', () => {
    expect(formatPpe(5)).toBe('5.00');
    expect(formatPpe(4)).toBe('4.00');
    expect(formatPpe(10 / 3)).toBe('3.33');
    expect(formatPpe(11 / 3)).toBe('3.67');
    expect(formatPpe(0)).toBe('0.00');
    expect(formatPpe(null)).toBe('');
  });
});
