import type { EpisodeRecord, PerformanceTier, Placement } from './types';

/** Minimum valid integer score for challenge and lip sync rolls. */
export const MIN_SCORE = 1;

/** Maximum valid integer score for challenge and lip sync rolls. */
export const MAX_SCORE = 36;

/** Narrative performance tiers ordered from highest score to lowest score. */
export const PERFORMANCE_TIERS_DESC: readonly PerformanceTier[] = [
  'amazing',
  'good',
  'slightly above average',
  'average',
  'below average',
  'very bad',
];

/** Points awarded per competitive placement for PPE calculation. */
export const PLACEMENT_POINTS: Readonly<Record<Placement, number>> = {
  WIN: 5,
  HIGH: 4,
  SAFE: 3,
  LOW: 2,
  'BTM 2': 1,
  ELIM: 0,
};

/** Assert that a score is an integer within `[1, 36]`. */
export function assertValidScore(score: number): void {
  if (!Number.isInteger(score) || score < MIN_SCORE || score > MAX_SCORE) {
    throw new RangeError(
      `Score must be an integer between ${MIN_SCORE} and ${MAX_SCORE} (received ${score}).`,
    );
  }
}

/** Map an integer score in `[1, 36]` to its English performance tier label. */
export function getPerformanceTier(score: number): PerformanceTier {
  assertValidScore(score);
  if (score >= 31) return 'amazing';
  if (score >= 25) return 'good';
  if (score >= 19) return 'slightly above average';
  if (score >= 13) return 'average';
  if (score >= 7) return 'below average';
  return 'very bad';
}

/** Return the point value for a competitive placement. */
export function getPlacementPoints(placement: Placement): number {
  return PLACEMENT_POINTS[placement];
}

/**
 * Compute exact unrounded PPE across the given competitive episodes.
 * Returns `null` when the contestant has not competed in any of those episodes.
 * Post-elimination absences and Finale results are excluded.
 */
export function calculatePpe(
  contestantId: string,
  episodes: readonly EpisodeRecord[],
): number | null {
  let totalPoints = 0;
  let episodesCompeted = 0;

  for (const episode of episodes) {
    const placement = episode.placements[contestantId];
    if (placement === undefined) continue;
    totalPoints += PLACEMENT_POINTS[placement];
    episodesCompeted += 1;
  }

  return episodesCompeted === 0 ? null : totalPoints / episodesCompeted;
}

/** Compute an exact unrounded PPE lookup map for the provided contestant IDs. */
export function calculateAllPpes(
  contestantIds: readonly string[],
  episodes: readonly EpisodeRecord[],
): Record<string, number | null> {
  const result: Record<string, number | null> = {};
  for (const id of contestantIds) {
    result[id] = calculatePpe(id, episodes);
  }
  return result;
}

/** Format a PPE value for Results table display using exactly 2 decimal places. */
export function formatPpe(ppe: number | null): string {
  return ppe === null ? '' : ppe.toFixed(2);
}
