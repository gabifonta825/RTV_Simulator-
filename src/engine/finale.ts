import type { Rng } from './rng';
import { MAX_SCORE, MIN_SCORE, assertValidScore, calculatePpe } from './scoring';
import type {
  Contestant,
  EpisodeRecord,
  FinalePlacement,
  FinaleResult,
  Top4Decision,
} from './types';

/** Safety guard preventing an infinite loop if an injected RNG always ties. */
export const MAX_FINAL_LIPSYNC_REROLLS = 1000;

/** Input parameters for resolving the Season Finale. */
export interface RunFinaleParams {
  contestants: readonly Contestant[];
  finalistIds: readonly string[];
  episodes: readonly EpisodeRecord[];
  rng: Rng;
}

/** Return true only when the Top 4 decision modal must be shown before starting an episode. */
export function shouldPromptTop4(activeCount: number, top4Decision: Top4Decision | null): boolean {
  return activeCount === 4 && top4Decision === null;
}

/** Return true when the season satisfies the Finale threshold (`<= 3`, or `4` with `'top4'`). */
export function shouldTriggerFinale(
  activeCount: number,
  top4Decision: Top4Decision | null,
): boolean {
  return activeCount <= 3 || (activeCount === 4 && top4Decision === 'top4');
}

function resolveFinalLipSyncScores(
  participantIds: readonly string[],
  rng: Rng,
): { winnerId: string; scores: Record<string, number> } {
  for (let attempt = 0; attempt <= MAX_FINAL_LIPSYNC_REROLLS; attempt += 1) {
    const scores: Record<string, number> = {};
    let maxScore = Number.NEGATIVE_INFINITY;

    // Roll all participants in cast order each round so tied top scores re-roll together (ADR-015).
    for (const id of participantIds) {
      const score = rng.nextInt(MIN_SCORE, MAX_SCORE);
      assertValidScore(score);
      scores[id] = score;
      if (score > maxScore) {
        maxScore = score;
      }
    }

    const topIds = participantIds.filter((id) => scores[id] === maxScore);
    if (topIds.length === 1) {
      return { winnerId: topIds[0] as string, scores };
    }
  }

  throw new Error(
    `Final Lip Sync exceeded maximum reroll limit (${MAX_FINAL_LIPSYNC_REROLLS}) without a unique winner.`,
  );
}

/**
 * Resolve the Season Finale from prior competitive episodes using exact unrounded PPE.
 * Ties for highest PPE trigger a non-draw Final Lip Sync (double shantay/sashay disabled).
 * Finale placements never modify any contestant's PPE.
 */
export function runFinale(params: RunFinaleParams): FinaleResult {
  const { contestants, finalistIds, episodes, rng } = params;
  if (finalistIds.length < 2) {
    throw new RangeError(`Finale requires at least 2 finalists (received ${finalistIds.length}).`);
  }

  const byId = new Map(contestants.map((contestant) => [contestant.id, contestant]));
  const orderedFinalists = finalistIds
    .map((id) => {
      const contestant = byId.get(id);
      if (!contestant) {
        throw new Error(`Finalist "${id}" not found in contestants list.`);
      }
      return contestant;
    })
    .sort((a, b) => a.order - b.order);

  const orderedIds = orderedFinalists.map((contestant) => contestant.id);
  const ppeById = new Map<string, number>();
  let maxPpe = Number.NEGATIVE_INFINITY;

  for (const id of orderedIds) {
    const ppe = calculatePpe(id, episodes) ?? 0;
    ppeById.set(id, ppe);
    if (ppe > maxPpe) {
      maxPpe = ppe;
    }
  }

  const topFinalistIds = orderedIds.filter((id) => ppeById.get(id) === maxPpe);
  const placements: Record<string, FinalePlacement> = {};

  if (topFinalistIds.length === 1) {
    const winnerId = topFinalistIds[0] as string;
    for (const id of orderedIds) {
      placements[id] = id === winnerId ? 'WINNER' : 'RUNNER UP';
    }
    return {
      finalistIds: orderedIds,
      placements,
      winnerId,
      hadFinalLipSync: false,
      finalLipSyncParticipantIds: [],
      finalLipSyncScores: {},
    };
  }

  const { winnerId, scores } = resolveFinalLipSyncScores(topFinalistIds, rng);
  const participantSet = new Set(topFinalistIds);

  for (const id of orderedIds) {
    if (id === winnerId) {
      placements[id] = 'WINNER';
    } else if (participantSet.has(id)) {
      placements[id] = 'RUNNER UP';
    } else {
      placements[id] = 'ELIM';
    }
  }

  return {
    finalistIds: orderedIds,
    placements,
    winnerId,
    hadFinalLipSync: true,
    finalLipSyncParticipantIds: topFinalistIds,
    finalLipSyncScores: scores,
  };
}
