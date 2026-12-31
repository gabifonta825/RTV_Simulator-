import { PERFORMANCE_TIERS_DESC, getPerformanceTier } from './scoring';
import {
  makeScoreBookKey,
  type Contestant,
  type EpisodeRecord,
  type FinalePlacement,
  type FinaleResult,
  type PerformanceTier,
  type Placement,
  type ScoreBook,
  type ScoreBookEntry,
} from './types';

/** Ordered list of contestants + caption rendered together on narrative screens. */
export interface NarrativeGroup {
  contestantIds: string[];
  caption: string;
}

/** Single non-empty tier row displayed on the Performance Summary screen. */
export interface PerformanceTierGroup extends NarrativeGroup {
  tier: PerformanceTier;
}

/** Structured copy blocks for the Critiques, WIN & BTM 2 screen. */
export interface CritiquesSummary {
  positive: NarrativeGroup | null;
  negative: NarrativeGroup | null;
  winners: NarrativeGroup | null;
  bottom: NarrativeGroup | null;
}

/** Structured copy blocks for the competitive Lip Sync screen (no numeric scores). */
export interface LipSyncNarrative {
  callout: string;
  tierLines: string[];
  shantay: NarrativeGroup | null;
  sashay: NarrativeGroup | null;
}

/** Structured copy blocks for the Season Finale narrative flow. */
export interface FinaleNarrative {
  header: string;
  finalistsLine: string;
  finalLipSync: {
    callout: string;
    tierLines: string[];
  } | null;
  crowningLine: string;
}

/** Confirmed English copy for the Top 4 decision modal. */
export const TOP4_PROMPT_COPY = {
  prompt: '4 contestants remain! How would you like to conclude the season?',
  top3Option: 'One More Episode (Top 3)',
  top4Option: 'Finish Now (Top 4)',
} as const;

/** Format a list of contestant names with no Oxford comma (`"A, B and C"`). */
export function formatNameList(names: readonly string[]): string {
  if (names.length === 0) return '';
  if (names.length === 1) return names[0] as string;
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function getOrderedContestantsById(
  contestants: readonly Contestant[],
  ids: ReadonlySet<string>,
): Contestant[] {
  return contestants
    .filter((contestant) => ids.has(contestant.id))
    .sort((a, b) => a.order - b.order);
}

function buildGroup(contestants: readonly Contestant[], caption: string): NarrativeGroup {
  return {
    contestantIds: contestants.map((contestant) => contestant.id),
    caption,
  };
}

/**
 * Group active contestants by challenge score tier (best to worst), returning only
 * non-empty tiers. Within each tier, contestants stay in cast order to avoid spoilers.
 */
export function buildPerformanceSummaryGroups(
  contestants: readonly Contestant[],
  episode: EpisodeRecord,
  scoreBook: ScoreBook,
): PerformanceTierGroup[] {
  const byTier = new Map<PerformanceTier, Contestant[]>();
  const activeSet = new Set(episode.activeContestantIds);
  const orderedActive = getOrderedContestantsById(contestants, activeSet);

  for (const contestant of orderedActive) {
    const score = scoreBook[makeScoreBookKey(contestant.id, episode.episodeNumber)]?.challengeScore;
    if (score === undefined) continue;
    const tier = getPerformanceTier(score);
    const list = byTier.get(tier);
    if (list) {
      list.push(contestant);
    } else {
      byTier.set(tier, [contestant]);
    }
  }

  const groups: PerformanceTierGroup[] = [];
  for (const tier of PERFORMANCE_TIERS_DESC) {
    const tierContestants = byTier.get(tier);
    if (!tierContestants || tierContestants.length === 0) continue;
    const names = formatNameList(tierContestants.map((contestant) => contestant.name));
    groups.push({
      tier,
      contestantIds: tierContestants.map((contestant) => contestant.id),
      caption: `${names} did ${tier}`,
    });
  }

  return groups;
}

/** Build the SAFE Announcement copy in cast order, or `null` when 0 contestants are SAFE. */
export function buildSafeAnnouncement(
  contestants: readonly Contestant[],
  episode: EpisodeRecord,
): NarrativeGroup | null {
  const safeIds = new Set(
    episode.activeContestantIds.filter((id) => episode.placements[id] === 'SAFE'),
  );
  if (safeIds.size === 0) return null;

  const orderedSafe = getOrderedContestantsById(contestants, safeIds);
  const names = formatNameList(orderedSafe.map((contestant) => contestant.name));
  return buildGroup(orderedSafe, `${names}, you are safe!`);
}

/** Build the four Critiques, WIN & BTM 2 blocks (omitting empty groups as `null`). */
export function buildCritiquesSummary(
  contestants: readonly Contestant[],
  episode: EpisodeRecord,
): CritiquesSummary {
  const lipSyncSet = new Set(episode.lipSyncContestantIds);

  const positiveIds = new Set(
    episode.activeContestantIds.filter((id) => {
      const p = episode.placements[id];
      return p === 'WIN' || p === 'HIGH';
    }),
  );
  const negativeIds = new Set(
    episode.activeContestantIds.filter(
      (id) => episode.placements[id] === 'LOW' || lipSyncSet.has(id),
    ),
  );
  const winnerIds = new Set(
    episode.activeContestantIds.filter((id) => episode.placements[id] === 'WIN'),
  );

  const orderedPositive = getOrderedContestantsById(contestants, positiveIds);
  const orderedNegative = getOrderedContestantsById(contestants, negativeIds);
  const orderedWinners = getOrderedContestantsById(contestants, winnerIds);
  const orderedBottom = getOrderedContestantsById(contestants, lipSyncSet);

  const positive =
    orderedPositive.length > 0
      ? buildGroup(
          orderedPositive,
          `${formatNameList(orderedPositive.map((c) => c.name))} got positive critiques`,
        )
      : null;

  const negative =
    orderedNegative.length > 0
      ? buildGroup(
          orderedNegative,
          `${formatNameList(orderedNegative.map((c) => c.name))} got negative critiques`,
        )
      : null;

  const winners =
    orderedWinners.length > 0
      ? buildGroup(
          orderedWinners,
          `${formatNameList(orderedWinners.map((c) => c.name))}, congratulations, you are the ${
            orderedWinners.length === 1 ? 'winner' : 'winners'
          } of this week's challenge`,
        )
      : null;

  const bottom =
    orderedBottom.length > 0
      ? buildGroup(
          orderedBottom,
          orderedBottom.length === 2
            ? `${formatNameList(orderedBottom.map((c) => c.name))}, I'm sorry my dears but you are both up for elimination`
            : `${formatNameList(orderedBottom.map((c) => c.name))}, I'm sorry my dears, you are all up for elimination`,
        )
      : null;

  return { positive, negative, winners, bottom };
}

/**
 * Group lip-sync participants by performance tier (highest to lowest) with no numeric scores.
 * Uses `both did` for 2 contestants, `all did` for 3+, and `did` for 1 contestant.
 */
export function buildLipSyncTierLines(
  contestants: readonly Contestant[],
  participantIds: readonly string[],
  scoresById: Readonly<Record<string, number | undefined>>,
): string[] {
  const orderedParticipants = getOrderedContestantsById(contestants, new Set(participantIds));
  const byTier = new Map<PerformanceTier, Contestant[]>();

  for (const participant of orderedParticipants) {
    const score = scoresById[participant.id];
    if (score === undefined) continue;
    const tier = getPerformanceTier(score);
    const list = byTier.get(tier);
    if (list) {
      list.push(participant);
    } else {
      byTier.set(tier, [participant]);
    }
  }

  const lines: string[] = [];
  for (const tier of PERFORMANCE_TIERS_DESC) {
    const group = byTier.get(tier);
    if (!group || group.length === 0) continue;
    const names = formatNameList(group.map((c) => c.name));
    if (group.length === 1) {
      lines.push(`${names} did ${tier}`);
    } else if (group.length === 2) {
      lines.push(`${names} both did ${tier}`);
    } else {
      lines.push(`${names} all did ${tier}`);
    }
  }

  return lines;
}

/** Build the Lip Sync screen narrative copy without revealing any numeric scores. */
export function buildLipSyncNarrative(
  contestants: readonly Contestant[],
  episode: EpisodeRecord,
  scoreBook: ScoreBook,
): LipSyncNarrative {
  const orderedParticipants = getOrderedContestantsById(
    contestants,
    new Set(episode.lipSyncContestantIds),
  );
  const participantNames = formatNameList(orderedParticipants.map((c) => c.name));

  const scoresById: Record<string, number | undefined> = {};
  for (const participant of orderedParticipants) {
    scoresById[participant.id] =
      scoreBook[makeScoreBookKey(participant.id, episode.episodeNumber)]?.lipSyncScore;
  }

  const eliminatedSet = new Set(episode.eliminatedIds);
  const orderedStayed = orderedParticipants.filter((c) => !eliminatedSet.has(c.id));
  const orderedEliminated = orderedParticipants.filter((c) => eliminatedSet.has(c.id));

  const shantay =
    orderedStayed.length === 0
      ? null
      : buildGroup(
          orderedStayed,
          orderedStayed.length === 1
            ? `${orderedStayed[0]!.name}, shantay, you stay!`
            : orderedStayed.length === 2
              ? `${formatNameList(orderedStayed.map((c) => c.name))}, shantay, you both stay!`
              : `${formatNameList(orderedStayed.map((c) => c.name))}, shantay, you all stay!`,
        );

  const sashay =
    orderedEliminated.length === 0
      ? null
      : buildGroup(
          orderedEliminated,
          orderedEliminated.length === 1
            ? `${orderedEliminated[0]!.name}, sashay, away!`
            : orderedEliminated.length === 2
              ? `${formatNameList(orderedEliminated.map((c) => c.name))}, I'm sorry my dears, you must both sashay away!`
              : `${formatNameList(orderedEliminated.map((c) => c.name))}, I'm sorry my dears, you must all sashay away!`,
        );

  return {
    callout: `${participantNames}, the time has come for you to lipsync FOR YOUR... LIFE!!!`,
    tierLines: buildLipSyncTierLines(contestants, episode.lipSyncContestantIds, scoresById),
    shantay,
    sashay,
  };
}

/** Build the Season Finale narrative blocks (finalists, optional Final Lip Sync, crowning). */
export function buildFinaleNarrative(
  contestants: readonly Contestant[],
  finale: FinaleResult,
): FinaleNarrative {
  const byId = new Map(contestants.map((contestant) => [contestant.id, contestant]));
  const orderedFinalists = getOrderedContestantsById(contestants, new Set(finale.finalistIds));
  const winner = byId.get(finale.winnerId);

  let finalLipSync: FinaleNarrative['finalLipSync'] = null;
  if (finale.hadFinalLipSync) {
    const orderedParticipants = getOrderedContestantsById(
      contestants,
      new Set(finale.finalLipSyncParticipantIds),
    );
    finalLipSync = {
      callout: `${formatNameList(orderedParticipants.map((c) => c.name))}, you are tied at the top! The time has come for you to lipsync FOR THE CROWN!!!`,
      tierLines: buildLipSyncTierLines(
        contestants,
        finale.finalLipSyncParticipantIds,
        finale.finalLipSyncScores,
      ),
    };
  }

  return {
    header: "It's time for our Grand Finale!",
    finalistsLine: `Finalists: ${formatNameList(orderedFinalists.map((c) => c.name))}`,
    finalLipSync,
    crowningLine: `${winner?.name ?? ''}, congratulations, you are the winner of this season!`,
  };
}

/**
 * Format a competitive episode Results table cell.
 * Shows `challenge / lipSync` only for `BTM 2`/`ELIM` cells with a recorded `lipSyncScore` (ADR-015).
 * When `showScores` is `false`, returns only the placement label without hiding underlying data.
 */
export function formatEpisodeCellText(
  placement: Placement,
  entry: ScoreBookEntry | undefined,
  showScores = true,
): string {
  if (!showScores) return placement;

  const challengeScore = entry?.challengeScore;
  if (challengeScore === undefined) return placement;

  if ((placement === 'BTM 2' || placement === 'ELIM') && entry?.lipSyncScore !== undefined) {
    return `${placement} (${challengeScore} / ${entry.lipSyncScore})`;
  }

  return `${placement} (${challengeScore})`;
}

/**
 * Format a Season Finale Results table cell.
 * When `showScores` is `false`, returns only the placement label without hiding underlying data.
 */
export function formatFinaleCellText(
  placement: FinalePlacement,
  hadFinalLipSync: boolean,
  finalLipSyncScore?: number,
  showScores = true,
): string {
  if (!showScores) return placement;

  if (hadFinalLipSync && placement !== 'ELIM' && finalLipSyncScore !== undefined) {
    return `${placement} (${finalLipSyncScore})`;
  }
  return placement;
}
