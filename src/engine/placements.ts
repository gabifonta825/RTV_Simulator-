import type { NonElimPlacement } from './types';

/** Input candidate data used to compute challenge placements before lip sync. */
export interface PlacementCandidate {
  id: string;
  order: number;
  challengeScore: number;
  prePpe: number | null;
}

/** Pre-lip-sync placement assignment result for a competitive episode. */
export interface ChallengePlacementResult {
  /** Assigned placements for contestants NOT entering the lip sync. */
  placements: Record<string, NonElimPlacement>;
  /** Contestants entering the mandatory lip sync, ordered by cast `order` ascending. */
  lipSyncContestantIds: string[];
}

interface LipSyncSelection {
  lipSyncIds: Set<string>;
  savedFromBottomIds: Set<string>;
}

function groupByScoreDesc(candidates: readonly PlacementCandidate[]): PlacementCandidate[][] {
  const byScore = new Map<number, PlacementCandidate[]>();
  for (const candidate of candidates) {
    const group = byScore.get(candidate.challengeScore);
    if (group) {
      group.push(candidate);
    } else {
      byScore.set(candidate.challengeScore, [candidate]);
    }
  }

  return [...byScore.entries()]
    .sort(([scoreA], [scoreB]) => scoreB - scoreA)
    .map(([, group]) => group);
}

function comparePrePpeAsc(a: PlacementCandidate, b: PlacementCandidate): number {
  const left = a.prePpe ?? Number.NEGATIVE_INFINITY;
  const right = b.prePpe ?? Number.NEGATIVE_INFINITY;
  return left - right;
}

function selectLipSyncContestants(
  groups: readonly PlacementCandidate[][],
  episodeNumber: number,
): LipSyncSelection {
  const lipSyncIds = new Set<string>();
  const savedFromBottomIds = new Set<string>();
  const gLast = groups[groups.length - 1] ?? [];

  if (gLast.length === 1) {
    lipSyncIds.add((gLast[0] as PlacementCandidate).id);
    const gPrev = groups[groups.length - 2] ?? [];

    if (gPrev.length === 1) {
      lipSyncIds.add((gPrev[0] as PlacementCandidate).id);
    } else if (episodeNumber === 1 || gPrev.every((c) => c.prePpe === null)) {
      for (const candidate of gPrev) {
        lipSyncIds.add(candidate.id);
      }
    } else {
      const sorted = [...gPrev].sort(comparePrePpeAsc);
      const minPpe = (sorted[0] as PlacementCandidate).prePpe;
      for (const candidate of sorted) {
        if (candidate.prePpe === minPpe) {
          lipSyncIds.add(candidate.id);
        } else {
          savedFromBottomIds.add(candidate.id);
        }
      }
    }
  } else if (gLast.length === 2) {
    for (const candidate of gLast) {
      lipSyncIds.add(candidate.id);
    }
  } else if (episodeNumber === 1 || gLast.every((c) => c.prePpe === null)) {
    for (const candidate of gLast) {
      lipSyncIds.add(candidate.id);
    }
  } else {
    const sorted = [...gLast].sort(comparePrePpeAsc);
    // Cutoff at index 1 guarantees at least 2 lip-syncers plus anyone tied at that PPE.
    const cutoffPpe = (sorted[1] as PlacementCandidate).prePpe as number;
    for (const candidate of sorted) {
      if ((candidate.prePpe as number) <= cutoffPpe) {
        lipSyncIds.add(candidate.id);
      } else {
        savedFromBottomIds.add(candidate.id);
      }
    }
  }

  return { lipSyncIds, savedFromBottomIds };
}

function assignGroup(
  placements: Record<string, NonElimPlacement>,
  group: readonly PlacementCandidate[],
  placement: NonElimPlacement,
): void {
  for (const candidate of group) {
    placements[candidate.id] = placement;
  }
}

function assignStandardPlacements(
  remainingGroups: readonly PlacementCandidate[][],
  savedFromBottomIds: ReadonlySet<string>,
): Record<string, NonElimPlacement> {
  const placements: Record<string, NonElimPlacement> = {};

  if (savedFromBottomIds.size > 0) {
    for (const id of savedFromBottomIds) {
      placements[id] = 'LOW';
    }
  } else if (remainingGroups.length >= 2) {
    // When only 1 remaining group exists and wasn't saved-from-bottom, leave it for WIN (ADR-015).
    const lowestRemaining = remainingGroups[remainingGroups.length - 1] as PlacementCandidate[];
    assignGroup(placements, lowestRemaining, 'LOW');
  }

  const unassignedGroups = remainingGroups
    .map((group) => group.filter((candidate) => placements[candidate.id] === undefined))
    .filter((group) => group.length > 0);

  const r0 = unassignedGroups[0];
  if (!r0) return placements;

  assignGroup(placements, r0, 'WIN');

  const r1 = unassignedGroups[1];
  const r2 = unassignedGroups[2];
  if (r0.length === 1 && r1) {
    assignGroup(placements, r1, 'HIGH');
    if (r1.length === 1 && r2) {
      assignGroup(placements, r2, 'HIGH');
    }
  } else if (r0.length === 2 && r1) {
    assignGroup(placements, r1, 'HIGH');
  }

  for (const group of unassignedGroups) {
    for (const candidate of group) {
      if (placements[candidate.id] === undefined) {
        placements[candidate.id] = 'SAFE';
      }
    }
  }

  return placements;
}

function assignLowCountPlacements(
  activeCount: number,
  remainingGroups: readonly PlacementCandidate[][],
  savedFromBottomIds: ReadonlySet<string>,
): Record<string, NonElimPlacement> {
  const placements: Record<string, NonElimPlacement> = {};
  const r0 = remainingGroups[0];
  if (!r0) return placements;

  // At N <= 6, top cap is 2: 2+ tied WINs leave 0 HIGHs.
  assignGroup(placements, r0, 'WIN');
  const r1 = remainingGroups[1];
  if (r0.length === 1 && r1) {
    assignGroup(placements, r1, 'HIGH');
  }

  const restGroups = remainingGroups
    .map((group) => group.filter((candidate) => placements[candidate.id] === undefined))
    .filter((group) => group.length > 0);

  if (restGroups.length === 0) return placements;

  if (activeCount === 6) {
    const hasUnassignedSaved = restGroups.some((group) =>
      group.some((candidate) => savedFromBottomIds.has(candidate.id)),
    );

    if (hasUnassignedSaved) {
      for (const group of restGroups) {
        for (const candidate of group) {
          placements[candidate.id] = savedFromBottomIds.has(candidate.id) ? 'LOW' : 'SAFE';
        }
      }
    } else if (restGroups.length >= 2) {
      const lastGroup = restGroups[restGroups.length - 1] as PlacementCandidate[];
      assignGroup(placements, lastGroup, 'LOW');
      for (let i = 0; i < restGroups.length - 1; i += 1) {
        assignGroup(placements, restGroups[i] as PlacementCandidate[], 'SAFE');
      }
    } else {
      assignGroup(placements, restGroups[0] as PlacementCandidate[], 'SAFE');
    }

    return placements;
  }

  // N = 5 or N = 4: no default LOW placement; remaining contestants become SAFE.
  for (const group of restGroups) {
    assignGroup(placements, group, 'SAFE');
  }

  return placements;
}

/**
 * Assign pre-lip-sync challenge placements and determine mandatory lip-sync participants.
 * Follows `SPEC.md` Section 3.4 and ADR-015 for both `N >= 7` and `N <= 6`.
 */
export function assignChallengePlacements(
  candidates: readonly PlacementCandidate[],
  episodeNumber: number,
): ChallengePlacementResult {
  if (candidates.length < 4) {
    throw new RangeError(
      `Competitive episodes require at least 4 active contestants (received ${candidates.length}).`,
    );
  }

  const groups = groupByScoreDesc(candidates);
  const { lipSyncIds, savedFromBottomIds } = selectLipSyncContestants(groups, episodeNumber);

  const lipSyncContestantIds = candidates
    .filter((candidate) => lipSyncIds.has(candidate.id))
    .sort((a, b) => a.order - b.order)
    .map((candidate) => candidate.id);

  const remainingGroups = groups
    .map((group) => group.filter((candidate) => !lipSyncIds.has(candidate.id)))
    .filter((group) => group.length > 0);

  if (remainingGroups.length === 0) {
    return { placements: {}, lipSyncContestantIds };
  }

  const placements =
    candidates.length >= 7
      ? assignStandardPlacements(remainingGroups, savedFromBottomIds)
      : assignLowCountPlacements(candidates.length, remainingGroups, savedFromBottomIds);

  return { placements, lipSyncContestantIds };
}
