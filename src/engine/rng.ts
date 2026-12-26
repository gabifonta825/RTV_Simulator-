/** Random integer generator injected into pure simulation functions. */
export interface Rng {
  /** Return an integer in `[min, max]`, inclusive of both bounds. */
  nextInt(min: number, max: number): number;
}

function assertValidIntBounds(min: number, max: number): void {
  if (!Number.isInteger(min) || !Number.isInteger(max)) {
    throw new RangeError(`RNG bounds must be integers (received min=${min}, max=${max}).`);
  }
  if (min > max) {
    throw new RangeError(`RNG min bound (${min}) must be <= max bound (${max}).`);
  }
}

/**
 * Wrap a float source returning values in `[0, 1)` into an `Rng`.
 * Keeps `src/engine/` free of direct `Math.random()` references.
 */
export function createRngFromFloatSource(floatSource: () => number): Rng {
  return {
    nextInt(min: number, max: number): number {
      assertValidIntBounds(min, max);
      if (min === max) return min;
      const sample = floatSource();
      const clamped = sample < 0 ? 0 : sample >= 1 ? 1 - Number.EPSILON : sample;
      return min + Math.floor(clamped * (max - min + 1));
    },
  };
}

/** Create a deterministic test `Rng` that emits a fixed sequence of integers. */
export function createSequenceRng(sequence: readonly number[]): Rng {
  let index = 0;
  return {
    nextInt(min: number, max: number): number {
      assertValidIntBounds(min, max);
      if (index >= sequence.length) {
        throw new RangeError(`Sequence RNG exhausted after ${sequence.length} calls.`);
      }
      const value = sequence[index] as number;
      index += 1;
      if (!Number.isInteger(value) || value < min || value > max) {
        throw new RangeError(
          `Sequence RNG value ${value} is not an integer within [${min}, ${max}].`,
        );
      }
      return value;
    },
  };
}

/** Create a deterministic seeded `Rng` backed by Mulberry32. */
export function createSeededRng(seed: number): Rng {
  let state = seed >>> 0;
  const nextFloat = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return createRngFromFloatSource(nextFloat);
}
