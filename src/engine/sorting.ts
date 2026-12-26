import { calculateAllPpes } from './scoring';
import {
  compareNamesAsc,
  makeScoreBookKey,
  type Contestant,
  type EpisodeRecord,
  type FinalePlacement,
  type FinaleResult,
  type ScoreBook,
} from './types';

/** Target column for Results table sorting. */
export type ResultsSortColumn =
  { kind: 'episode'; episodeNumber: number } | { kind: 'ppe' } | { kind: 'finale' };

/** Sort direction for interactive column headers. */
export type SortDirection = 'desc' | 'asc';

/** Active Results table sort configuration. */
export interface ResultsSortState {
  column: ResultsSortColumn;
  direction: SortDirection;
}

/** Input parameters for sorting contestants in the Results table. */
export interface SortResultsParams {
  contestants: readonly Contestant[];
  episodes: readonly EpisodeRecord[];
  scoreBook: ScoreBook;
  finale: FinaleResult | null;
  sort: ResultsSortState;
}

const FINALE_RANK: Readonly<Record<FinalePlacement, number>> = {
  WINNER: 0,
  'RUNNER UP': 1,
  ELIM: 2,
};

function isSameColumn(a: ResultsSortColumn, b: ResultsSortColumn): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'episode' && b.kind === 'episode') {
    return a.episodeNumber === b.episodeNumber;
  }
  return true;
}

/** Return the default sort state for a Results screen (competitive or Finale). */
export function getDefaultResultsSort(
  latestEpisodeNumber: number,
  hasFinale: boolean,
): ResultsSortState {
  if (hasFinale) {
    return { column: { kind: 'finale' }, direction: 'desc' };
  }
  return {
    column: { kind: 'episode', episodeNumber: latestEpisodeNumber },
    direction: 'desc',
  };
}

/** Compute the next sort state when a column header is clicked. */
export function toggleResultsSort(
  current: ResultsSortState,
  clickedColumn: ResultsSortColumn,
): ResultsSortState {
  if (clickedColumn.kind === 'finale') {
    return { column: clickedColumn, direction: 'desc' };
  }
  if (!isSameColumn(current.column, clickedColumn)) {
    return { column: clickedColumn, direction: 'desc' };
  }
  return {
    column: clickedColumn,
    direction: current.direction === 'desc' ? 'asc' : 'desc',
  };
}

function getEliminationEpisodeMap(episodes: readonly EpisodeRecord[]): Map<string, number> {
  const elimEpisodeById = new Map<string, number>();
  for (const episode of episodes) {
    for (const id of episode.activeContestantIds) {
      if (episode.placements[id] === 'ELIM') {
        elimEpisodeById.set(id, episode.episodeNumber);
      } else {
        elimEpisodeById.delete(id);
      }
    }
  }
  return elimEpisodeById;
}

function compareNumbers(a: number, b: number, direction: SortDirection): number {
  return direction === 'desc' ? b - a : a - b;
}

function compareByEpisodeStats(
  a: Contestant,
  b: Contestant,
  episodeNumber: number,
  scoreBook: ScoreBook,
  ppeById: Record<string, number | null>,
  direction: SortDirection,
): number {
  const scoreA = scoreBook[makeScoreBookKey(a.id, episodeNumber)]?.challengeScore ?? 0;
  const scoreB = scoreBook[makeScoreBookKey(b.id, episodeNumber)]?.challengeScore ?? 0;
  if (scoreA !== scoreB) {
    return compareNumbers(scoreA, scoreB, direction);
  }

  const ppeA = ppeById[a.id] ?? Number.NEGATIVE_INFINITY;
  const ppeB = ppeById[b.id] ?? Number.NEGATIVE_INFINITY;
  if (ppeA !== ppeB) {
    return compareNumbers(ppeA, ppeB, direction);
  }

  // Name tie-breaker stays A-Z regardless of sort direction.
  return compareNamesAsc(a.name, b.name);
}

/**
 * Sort contestants for the Episode or Final Results table following `SPEC.md` Section 4.3:
 * - Default competitive view (latest episode desc, no Finale) pins eliminated at bottom.
 * - Default Finale view orders WINNER -> RUNNER UP -> bronze ELIM -> earlier eliminated.
 * - Interactive Episode/PPE sorts never pin eliminated and always sink blank cells to bottom.
 */
export function sortResultsContestants(params: SortResultsParams): Contestant[] {
  const { contestants, episodes, scoreBook, finale, sort } = params;
  const ppeById = calculateAllPpes(
    contestants.map((contestant) => contestant.id),
    episodes,
  );
  const elimEpisodeById = getEliminationEpisodeMap(episodes);
  const latestEpisode = episodes[episodes.length - 1];
  const latestEpisodeNumber = latestEpisode?.episodeNumber ?? 0;

  if (sort.column.kind === 'finale' && finale !== null) {
    return [...contestants].sort((a, b) => {
      const finA = finale.placements[a.id];
      const finB = finale.placements[b.id];

      if (finA !== undefined && finB === undefined) return -1;
      if (finA === undefined && finB !== undefined) return 1;

      if (finA !== undefined && finB !== undefined) {
        const rankDiff = FINALE_RANK[finA] - FINALE_RANK[finB];
        if (rankDiff !== 0) return rankDiff;

        if (finA === 'RUNNER UP' && finale.hadFinalLipSync) {
          const lsA = finale.finalLipSyncScores[a.id] ?? Number.NEGATIVE_INFINITY;
          const lsB = finale.finalLipSyncScores[b.id] ?? Number.NEGATIVE_INFINITY;
          if (lsA !== lsB) return lsB - lsA;
        }

        const ppeA = ppeById[a.id] ?? Number.NEGATIVE_INFINITY;
        const ppeB = ppeById[b.id] ?? Number.NEGATIVE_INFINITY;
        if (ppeA !== ppeB) return ppeB - ppeA;

        return compareNamesAsc(a.name, b.name);
      }

      const elimA = elimEpisodeById.get(a.id) ?? 0;
      const elimB = elimEpisodeById.get(b.id) ?? 0;
      if (elimA !== elimB) return elimB - elimA;

      return compareByEpisodeStats(a, b, elimA, scoreBook, ppeById, 'desc');
    });
  }

  if (sort.column.kind === 'ppe') {
    const direction = sort.direction;
    return [...contestants].sort((a, b) => {
      const ppeA = ppeById[a.id];
      const ppeB = ppeById[b.id];
      if (ppeA === null && ppeB !== null) return 1;
      if (ppeA !== null && ppeB === null) return -1;
      if (ppeA !== null && ppeB !== null && ppeA !== undefined && ppeB !== undefined) {
        if (ppeA !== ppeB) {
          return compareNumbers(ppeA, ppeB, direction);
        }
      }
      return compareNamesAsc(a.name, b.name);
    });
  }

  const targetEpisodeNumber =
    sort.column.kind === 'episode' ? sort.column.episodeNumber : latestEpisodeNumber;
  const targetEpisode = episodes.find((ep) => ep.episodeNumber === targetEpisodeNumber);
  const useDefaultPinnedView =
    finale === null &&
    sort.column.kind === 'episode' &&
    sort.direction === 'desc' &&
    targetEpisodeNumber === latestEpisodeNumber;

  if (useDefaultPinnedView) {
    return [...contestants].sort((a, b) => {
      const elimA = elimEpisodeById.get(a.id);
      const elimB = elimEpisodeById.get(b.id);
      const isElimA = elimA !== undefined;
      const isElimB = elimB !== undefined;

      if (!isElimA && isElimB) return -1;
      if (isElimA && !isElimB) return 1;

      if (isElimA && isElimB) {
        if (elimA !== elimB) return elimB - elimA;
        return compareByEpisodeStats(a, b, elimA, scoreBook, ppeById, 'desc');
      }

      return compareByEpisodeStats(a, b, targetEpisodeNumber, scoreBook, ppeById, 'desc');
    });
  }

  const direction = sort.direction;
  return [...contestants].sort((a, b) => {
    const hasCellA = targetEpisode?.placements[a.id] !== undefined;
    const hasCellB = targetEpisode?.placements[b.id] !== undefined;

    // Blank post-elimination cells always sink to the bottom regardless of sort direction.
    if (hasCellA && !hasCellB) return -1;
    if (!hasCellA && hasCellB) return 1;
    if (!hasCellA && !hasCellB) return compareNamesAsc(a.name, b.name);

    return compareByEpisodeStats(a, b, targetEpisodeNumber, scoreBook, ppeById, direction);
  });
}
