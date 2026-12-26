import { describe, expect, it } from 'vitest';
import { createRngFromFloatSource, createSeededRng, createSequenceRng } from '../rng';
import { compareNamesAsc, makeScoreBookKey } from '../types';

describe('types helpers', () => {
  it('builds ScoreBook keys as contestantId:episodeNumber', () => {
    expect(makeScoreBookKey('c-1', 2)).toBe('c-1:2');
    expect(makeScoreBookKey('queen-14', 12)).toBe('queen-14:12');
  });

  it('compares contestant names case-insensitively ascending', () => {
    const names = ['charlie', 'Beta', 'alpha', 'alaska', 'Alaska'];
    const sorted = [...names].sort(compareNamesAsc);
    expect(sorted).toEqual(['alaska', 'Alaska', 'alpha', 'Beta', 'charlie']);
    expect(compareNamesAsc('Alaska', 'alaska')).toBe(0);
    expect(compareNamesAsc('alpha', 'Beta')).toBeLessThan(0);
    expect(compareNamesAsc('charlie', 'Beta')).toBeGreaterThan(0);
  });
});

describe('createRngFromFloatSource', () => {
  it('maps floats in [0, 1) to inclusive integer range [min, max]', () => {
    const samples = [0, 0.5, 0.999999];
    let index = 0;
    const rng = createRngFromFloatSource(() => samples[index++] ?? 0);

    expect(rng.nextInt(1, 36)).toBe(1);
    expect(rng.nextInt(1, 36)).toBe(19);
    expect(rng.nextInt(1, 36)).toBe(36);
  });

  it('clamps out-of-range float >= 1 safely to max and < 0 to min', () => {
    const samples = [1, 1.5, -0.25];
    let index = 0;
    const rng = createRngFromFloatSource(() => samples[index++] ?? 0);

    expect(rng.nextInt(5, 10)).toBe(10);
    expect(rng.nextInt(5, 10)).toBe(10);
    expect(rng.nextInt(5, 10)).toBe(5);
  });

  it('returns min when min equals max', () => {
    const rng = createRngFromFloatSource(() => 0.7);
    expect(rng.nextInt(12, 12)).toBe(12);
  });

  it('throws RangeError for non-integer bounds or min > max', () => {
    const rng = createRngFromFloatSource(() => 0.5);
    expect(() => rng.nextInt(1.5, 10)).toThrow(RangeError);
    expect(() => rng.nextInt(1, 10.2)).toThrow(RangeError);
    expect(() => rng.nextInt(10, 5)).toThrow(RangeError);
  });
});

describe('createSequenceRng', () => {
  it('returns exact integers from the configured sequence', () => {
    const rng = createSequenceRng([36, 1, 18]);
    expect(rng.nextInt(1, 36)).toBe(36);
    expect(rng.nextInt(1, 36)).toBe(1);
    expect(rng.nextInt(1, 36)).toBe(18);
  });

  it('throws when the sequence is exhausted', () => {
    const rng = createSequenceRng([7]);
    expect(rng.nextInt(1, 36)).toBe(7);
    expect(() => rng.nextInt(1, 36)).toThrow(RangeError);
  });

  it('throws when a sequence value is non-integer or outside [min, max]', () => {
    const rng = createSequenceRng([37, 12.5]);
    expect(() => rng.nextInt(1, 36)).toThrow(RangeError);
    expect(() => rng.nextInt(1, 36)).toThrow(RangeError);
  });

  it('throws RangeError for invalid bounds', () => {
    const rng = createSequenceRng([5]);
    expect(() => rng.nextInt(10, 5)).toThrow(RangeError);
    expect(() => rng.nextInt(1.1, 5)).toThrow(RangeError);
  });
});

describe('createSeededRng', () => {
  it('produces identical sequences for identical seeds', () => {
    const a = createSeededRng(42);
    const b = createSeededRng(42);
    const seqA = Array.from({ length: 20 }, () => a.nextInt(1, 36));
    const seqB = Array.from({ length: 20 }, () => b.nextInt(1, 36));
    expect(seqA).toEqual(seqB);
  });

  it('stays strictly within [min, max] across 500 rolls and hits both bounds', () => {
    const rng = createSeededRng(1337);
    const rolls = Array.from({ length: 500 }, () => rng.nextInt(1, 36));
    expect(Math.min(...rolls)).toBe(1);
    expect(Math.max(...rolls)).toBe(36);
    expect(rolls.every((n) => Number.isInteger(n) && n >= 1 && n <= 36)).toBe(true);
  });
});
