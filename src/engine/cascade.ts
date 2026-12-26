import { runCompetitiveEpisode } from './episode';
import { runFinale, shouldTriggerFinale } from './finale';
import type { Rng } from './rng';
import type {
  Contestant,
  EpisodeRecord,
  FinaleResult,
  Placement,
  ScoreBook,
  Top4Decision,
} from './types';

/** Reason codes returned when a manual placement edit is rejected. */
export type ManualEditErrorReason =
  'episode_not_found' | 'contestant_not_active' | 'min_two_survivors_required';

/** Validation result for a proposed manual placement edit. */
export type ManualEditValidation =
  { valid: true } | { valid: false; reason: ManualEditErrorReason };

/** Input parameters for validating a manual placement edit. */
export interface ValidateManualEditParams {
  episodes: readonly EpisodeRecord[];
  episodeNumber: number;
  contestantId: string;
  newPlacement: Placement;
}

/** Input parameters for checking whether an edit requires cascade confirmation. */
export interface RequiresCascadeParams extends ValidateManualEditParams {
  finale: FinaleResult | null;
}

/** Input parameters for applying a manual placement edit (with cascade if needed). */
export interface ApplyManualEditParams {
  contestants: readonly Contestant[];
  episodes: readonly EpisodeRecord[];
  scoreBook: ScoreBook;
  top4Decision: Top4Decision | null;
  finale: FinaleResult | null;
  episodeNumber: number;
  contestantId: string;
  newPlacement: Placement;
  rng: Rng;
}

/** Result of attempting to apply a manual placement edit. */
export type ApplyManualEditResult =
  | {
      ok: true;
      episodes: EpisodeRecord[];
      scoreBook: ScoreBook;
      top4Decision: Top4Decision | null;
      finale: FinaleResult | null;
      cascaded: boolean;
    }
  | {
      ok: false;
      reason: ManualEditErrorReason;
    };

/** Return contestant IDs still active after the given episode (preserving cast order). */
export function getActiveContestantIdsAfterEpisode(episode: EpisodeRecord): string[] {
  return episode.activeContestantIds.filter((id) => episode.placements[id] !== 'ELIM');
}

/** Return true if changing between two placements adds or removes an elimination. */
export function isElimTransition(previous: Placement, next: Placement): boolean {
  return (previous === 'ELIM') !== (next === 'ELIM');
}

/**
 * Validate whether a manual edit targets an active cell in an existing episode
 * and preserves at least 2 surviving contestants (ADR-015).
 */
export function validateManualPlacementEdit(
  params: ValidateManualEditParams,
): ManualEditValidation {
  const { episodes, episodeNumber, contestantId, newPlacement } = params;
  const episode = episodes.find((ep) => ep.episodeNumber === episodeNumber);
  if (!episode) {
    return { valid: false, reason: 'episode_not_found' };
  }

  const currentPlacement = episode.placements[contestantId];
  if (currentPlacement === undefined || !episode.activeContestantIds.includes(contestantId)) {
    return { valid: false, reason: 'contestant_not_active' };
  }

  if (newPlacement === 'ELIM') {
    const survivingCount = episode.activeContestantIds.filter((id) => {
      const effectivePlacement = id === contestantId ? newPlacement : episode.placements[id];
      return effectivePlacement !== 'ELIM';
    }).length;
    if (survivingCount < 2) {
      return { valid: false, reason: 'min_two_survivors_required' };
    }
  }

  return { valid: true };
}

/**
 * Return true when an edit triggers an `ELIM` transition and there are later
 * simulated episodes or an existing Finale that will be re-simulated or cleared.
 */
export function requiresCascadeConfirmation(params: RequiresCascadeParams): boolean {
  const { episodes, finale, episodeNumber, contestantId, newPlacement } = params;
  const index = episodes.findIndex((ep) => ep.episodeNumber === episodeNumber);
  if (index === -1) return false;

  const episode = episodes[index] as EpisodeRecord;
  const currentPlacement = episode.placements[contestantId];
  if (currentPlacement === undefined) return false;
  if (!isElimTransition(currentPlacement, newPlacement)) return false;

  return index < episodes.length - 1 || finale !== null;
}

/**
 * Apply a manual placement edit to a competitive episode.
 * - Non-`ELIM` ↔ non-`ELIM` edits update only the targeted cell and never fabricate `lipSyncScore`.
 * - `ELIM` transitions cascade across subsequent simulated episodes using preserved `ScoreBook`
 *   entries, clear manual overrides in episodes `> e`, and keep `top4Decision` permanently fixed.
 */
export function applyManualPlacementEdit(params: ApplyManualEditParams): ApplyManualEditResult {
  const {
    contestants,
    episodes,
    scoreBook,
    top4Decision,
    finale,
    episodeNumber,
    contestantId,
    newPlacement,
    rng,
  } = params;

  const validation = validateManualPlacementEdit({
    episodes,
    episodeNumber,
    contestantId,
    newPlacement,
  });
  if (!validation.valid) {
    return { ok: false, reason: validation.reason };
  }

  const targetIndex = episodes.findIndex((ep) => ep.episodeNumber === episodeNumber);
  const originalEpisode = episodes[targetIndex] as EpisodeRecord;
  const previousPlacement = originalEpisode.placements[contestantId] as Placement;
  const elimChanged = isElimTransition(previousPlacement, newPlacement);

  const updatedPlacements: Record<string, Placement> = {
    ...originalEpisode.placements,
    [contestantId]: newPlacement,
  };
  const updatedOverrides = originalEpisode.manualOverrideIds.includes(contestantId)
    ? [...originalEpisode.manualOverrideIds]
    : [...originalEpisode.manualOverrideIds, contestantId];
  const updatedEliminatedIds = originalEpisode.activeContestantIds.filter(
    (id) => updatedPlacements[id] === 'ELIM',
  );

  const updatedEpisode: EpisodeRecord = {
    ...originalEpisode,
    placements: updatedPlacements,
    eliminatedIds: updatedEliminatedIds,
    manualOverrideIds: updatedOverrides,
  };

  if (!elimChanged) {
    const nextEpisodes = episodes.map((ep, idx) => (idx === targetIndex ? updatedEpisode : ep));
    return {
      ok: true,
      episodes: nextEpisodes,
      scoreBook: { ...scoreBook },
      top4Decision,
      finale,
      cascaded: false,
    };
  }

  const nextEpisodes: EpisodeRecord[] = [...episodes.slice(0, targetIndex), updatedEpisode];
  let nextScoreBook: ScoreBook = { ...scoreBook };
  let activeIds = getActiveContestantIdsAfterEpisode(updatedEpisode);

  for (let i = targetIndex + 1; i < episodes.length; i += 1) {
    if (shouldTriggerFinale(activeIds.length, top4Decision)) {
      break;
    }

    const previousLaterEpisode = episodes[i] as EpisodeRecord;
    const rerun = runCompetitiveEpisode({
      episodeNumber: previousLaterEpisode.episodeNumber,
      contestants,
      activeContestantIds: activeIds,
      priorEpisodes: nextEpisodes,
      scoreBook: nextScoreBook,
      rng,
    });
    nextEpisodes.push(rerun.episode);
    nextScoreBook = rerun.scoreBook;
    activeIds = getActiveContestantIdsAfterEpisode(rerun.episode);
  }

  let nextFinale: FinaleResult | null = null;
  if (finale !== null && shouldTriggerFinale(activeIds.length, top4Decision)) {
    nextFinale = runFinale({
      contestants,
      finalistIds: activeIds,
      episodes: nextEpisodes,
      rng,
    });
  }

  return {
    ok: true,
    episodes: nextEpisodes,
    scoreBook: nextScoreBook,
    top4Decision,
    finale: nextFinale,
    cascaded: true,
  };
}
