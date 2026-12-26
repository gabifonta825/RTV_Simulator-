import { resolveLipSync } from './lipsync';
import { assignChallengePlacements } from './placements';
import type { Rng } from './rng';
import { MAX_SCORE, MIN_SCORE, assertValidScore, calculatePpe } from './scoring';
import {
  makeScoreBookKey,
  type Contestant,
  type EpisodeRecord,
  type Placement,
  type ScoreBook,
} from './types';

/** Input parameters for running a single competitive episode. */
export interface RunEpisodeParams {
  episodeNumber: number;
  contestants: readonly Contestant[];
  activeContestantIds: readonly string[];
  priorEpisodes: readonly EpisodeRecord[];
  scoreBook: ScoreBook;
  rng: Rng;
}

/** Output of running a competitive episode, including an immutable updated `ScoreBook`. */
export interface RunEpisodeResult {
  episode: EpisodeRecord;
  scoreBook: ScoreBook;
}

function cloneEntry(
  scoreBook: ScoreBook,
  key: string,
): {
  challengeScore?: number;
  lipSyncScore?: number;
} {
  const existing = scoreBook[key];
  return existing ? { ...existing } : {};
}

/**
 * Run a single competitive episode using existing `ScoreBook` entries where available
 * and rolling only missing required scores via the injected `Rng` in cast order.
 */
export function runCompetitiveEpisode(params: RunEpisodeParams): RunEpisodeResult {
  const { episodeNumber, contestants, activeContestantIds, priorEpisodes, scoreBook, rng } = params;

  const byId = new Map(contestants.map((contestant) => [contestant.id, contestant]));
  const activeContestants = activeContestantIds
    .map((id) => {
      const contestant = byId.get(id);
      if (!contestant) {
        throw new Error(`Active contestant "${id}" not found in contestants list.`);
      }
      return contestant;
    })
    .sort((a, b) => a.order - b.order);

  const nextScoreBook: ScoreBook = { ...scoreBook };
  const prePpeById = new Map<string, number | null>();

  const candidates = activeContestants.map((contestant) => {
    const key = makeScoreBookKey(contestant.id, episodeNumber);
    const entry = cloneEntry(nextScoreBook, key);
    if (entry.challengeScore === undefined) {
      entry.challengeScore = rng.nextInt(MIN_SCORE, MAX_SCORE);
    } else {
      assertValidScore(entry.challengeScore);
    }
    nextScoreBook[key] = entry;

    const prePpe = calculatePpe(contestant.id, priorEpisodes);
    prePpeById.set(contestant.id, prePpe);

    return {
      id: contestant.id,
      order: contestant.order,
      challengeScore: entry.challengeScore,
      prePpe,
    };
  });

  const challengeResult = assignChallengePlacements(candidates, episodeNumber);

  const lipSyncParticipants = challengeResult.lipSyncContestantIds.map((id) => {
    const contestant = byId.get(id) as Contestant;
    const key = makeScoreBookKey(id, episodeNumber);
    const entry = cloneEntry(nextScoreBook, key);
    if (entry.lipSyncScore === undefined) {
      entry.lipSyncScore = rng.nextInt(MIN_SCORE, MAX_SCORE);
    } else {
      assertValidScore(entry.lipSyncScore);
    }
    nextScoreBook[key] = entry;

    return {
      id: contestant.id,
      name: contestant.name,
      order: contestant.order,
      lipSyncScore: entry.lipSyncScore,
      prePpe: prePpeById.get(contestant.id) ?? null,
    };
  });

  const lipSyncResult = resolveLipSync({
    participants: lipSyncParticipants,
    episodeNumber,
    activeCount: activeContestants.length,
  });

  const placements: Record<string, Placement> = {
    ...challengeResult.placements,
    ...lipSyncResult.placements,
  };

  return {
    episode: {
      episodeNumber,
      activeContestantIds: activeContestants.map((contestant) => contestant.id),
      placements,
      lipSyncContestantIds: challengeResult.lipSyncContestantIds,
      eliminatedIds: lipSyncResult.eliminatedIds,
      manualOverrideIds: [],
      outcomeType: lipSyncResult.outcomeType,
    },
    scoreBook: nextScoreBook,
  };
}
