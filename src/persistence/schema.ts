import { z } from 'zod';
import {
  MAX_SCORE,
  MIN_SCORE,
  getActiveContestantIdsAfterEpisode,
  makeScoreBookKey,
  shouldTriggerFinale,
  type Contestant,
  type EpisodeRecord,
  type FinaleResult,
  type ScoreBook,
  type SeasonState,
} from '../engine';

/** Current supported save-file schema version. */
export const SAVE_SCHEMA_VERSION = 1 as const;

/** Maximum allowed size in bytes for imported `.json` save files (10 MB). */
export const MAX_SAVE_FILE_BYTES = 10 * 1024 * 1024;

/** Minimum contestant count allowed in a simulated season. */
export const MIN_CONTESTANTS = 8;

/** Maximum contestant count allowed in a simulated season. */
export const MAX_CONTESTANTS = 18;

/** Maximum allowed length for a normalized contestant name. */
export const MAX_CONTESTANT_NAME_LENGTH = 40;

/** Active competitive episode screen identifiers permitted in save files. */
export const EPISODE_SCREENS = ['performance', 'safe', 'critiques', 'lipsync', 'results'] as const;

/** Season Finale screen identifiers permitted in save files. */
export const FINALE_SCREENS = [
  'finale_finalists',
  'finale_lipsync',
  'finale_crowning',
  'finale_results',
] as const;

/** All active simulation screens permitted in imported save files (excludes start/settings). */
export const ACTIVE_SIMULATION_SCREENS = [...EPISODE_SCREENS, ...FINALE_SCREENS] as const;

/** Screen union permitted inside a persisted `SaveFileV1`. */
export type ActiveSimulationScreen = (typeof ACTIVE_SIMULATION_SCREENS)[number];

/** Serialized `.json` save file contract (`schemaVersion: 1`). */
export interface SaveFileV1 extends Omit<SeasonState, 'screen'> {
  schemaVersion: typeof SAVE_SCHEMA_VERSION;
  savedAt: string;
  screen: ActiveSimulationScreen;
}

/** Machine-readable error codes returned by save parsing and validation. */
export type PersistenceErrorCode =
  | 'file_too_large'
  | 'invalid_json'
  | 'unsupported_schema_version'
  | 'invalid_save_format'
  | 'invalid_save_state'
  | 'file_read_error';

/** Typed, user-safe persistence error suitable for direct UI display. */
export interface PersistenceError {
  code: PersistenceErrorCode;
  message: string;
  details?: string[];
}

/** Discriminated result returned when validating or loading a save file. */
export type SaveValidationResult =
  { ok: true; save: SaveFileV1; state: SeasonState } | { ok: false; error: PersistenceError };

const PHOTO_DATA_URL_PREFIX = /^data:image\/(?:jpeg|png|webp);base64,/;
const BASE64_PAYLOAD_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;
const EPISODE_SUFFIX_PATTERN = /^[1-9]\d*$/;
const EPISODE_SCREEN_SET = new Set<string>(EPISODE_SCREENS);
const FINALE_SCREEN_SET = new Set<string>(FINALE_SCREENS);

/**
 * Validate that a persisted photo data URL uses only JPEG, PNG, or WebP Base64 encoding.
 * Uses prefix matching and linear character validation to avoid regex backtracking and block SVG/URLs.
 */
export function isValidPhotoDataUrl(value: string): boolean {
  const match = PHOTO_DATA_URL_PREFIX.exec(value);
  if (!match) return false;
  const payload = value.slice(match[0].length);
  return payload.length >= 4 && payload.length % 4 === 0 && BASE64_PAYLOAD_PATTERN.test(payload);
}

/**
 * Return true when a contestant name is already normalized per `SPEC.md` 2.2:
 * non-empty, max 40 characters, trimmed, and using single spaces internally.
 */
export function isNormalizedContestantName(name: string): boolean {
  if (name.length < 1 || name.length > MAX_CONTESTANT_NAME_LENGTH) {
    return false;
  }
  return name === name.trim().replace(/\s+/g, ' ');
}

/**
 * Parse a canonical `ScoreBook` key (`contestantId:episodeNumber`).
 * Returns `null` for malformed keys, leading zeros, or non-positive episode numbers.
 */
export function parseScoreBookKey(
  key: string,
): { contestantId: string; episodeNumber: number } | null {
  const separatorIndex = key.lastIndexOf(':');
  if (separatorIndex <= 0 || separatorIndex === key.length - 1) {
    return null;
  }

  const contestantId = key.slice(0, separatorIndex);
  const episodeSuffix = key.slice(separatorIndex + 1);
  if (!EPISODE_SUFFIX_PATTERN.test(episodeSuffix)) {
    return null;
  }

  const episodeNumber = Number(episodeSuffix);
  if (!Number.isSafeInteger(episodeNumber) || episodeNumber < 1) {
    return null;
  }

  if (makeScoreBookKey(contestantId, episodeNumber) !== key) {
    return null;
  }

  return { contestantId, episodeNumber };
}

const scoreSchema = z.number().int().min(MIN_SCORE).max(MAX_SCORE);
const placementSchema = z.enum(['WIN', 'HIGH', 'SAFE', 'LOW', 'BTM 2', 'ELIM']);
const finalePlacementSchema = z.enum(['WINNER', 'RUNNER UP', 'ELIM']);
const lipSyncOutcomeSchema = z.enum(['single_elim', 'multi_sashay', 'multi_shantay', 'draw']);
const top4DecisionSchema = z.enum(['top3', 'top4']).nullable();
const activeScreenSchema = z.enum(ACTIVE_SIMULATION_SCREENS);

const contestantSchema = z.strictObject({
  id: z.string().min(1),
  order: z.number().int().min(0),
  name: z.string().refine(isNormalizedContestantName, {
    message: 'Contestant name must be trimmed, single-spaced, and 1-40 characters long.',
  }),
  photoDataUrl: z
    .string()
    .refine(isValidPhotoDataUrl, {
      message: 'Photo data URL must be a valid base64-encoded JPEG, PNG, or WebP image.',
    })
    .optional(),
});

const scoreBookEntrySchema = z
  .strictObject({
    challengeScore: scoreSchema.optional(),
    lipSyncScore: scoreSchema.optional(),
  })
  .refine((entry) => entry.challengeScore !== undefined || entry.lipSyncScore !== undefined, {
    message: 'ScoreBook entry must contain at least one score.',
  });

const episodeRecordSchema = z.strictObject({
  episodeNumber: z.number().int().min(1),
  activeContestantIds: z.array(z.string().min(1)).min(4),
  placements: z.record(z.string().min(1), placementSchema),
  lipSyncContestantIds: z.array(z.string().min(1)).min(2),
  eliminatedIds: z.array(z.string().min(1)),
  manualOverrideIds: z.array(z.string().min(1)),
  outcomeType: lipSyncOutcomeSchema,
});

const finaleResultSchema = z.strictObject({
  finalistIds: z.array(z.string().min(1)).min(2).max(4),
  placements: z.record(z.string().min(1), finalePlacementSchema),
  winnerId: z.string().min(1),
  hadFinalLipSync: z.boolean(),
  finalLipSyncParticipantIds: z.array(z.string().min(1)),
  finalLipSyncScores: z.record(z.string().min(1), scoreSchema),
});

const saveFileV1Schema = z.strictObject({
  schemaVersion: z.literal(SAVE_SCHEMA_VERSION),
  savedAt: z.iso.datetime({ offset: true }),
  screen: activeScreenSchema,
  currentEpisode: z.number().int().min(1),
  contestants: z.array(contestantSchema).min(MIN_CONTESTANTS).max(MAX_CONTESTANTS),
  scoreBook: z.record(z.string(), scoreBookEntrySchema),
  episodes: z.array(episodeRecordSchema).min(1),
  top4Decision: top4DecisionSchema,
  finale: finaleResultSchema.nullable(),
});

function hasUniqueValues(values: readonly string[]): boolean {
  return new Set(values).size === values.length;
}

function sameStringSet(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const setA = new Set(a);
  if (setA.size !== b.length) return false;
  return b.every((item) => setA.has(item));
}

function formatZodIssues(issues: readonly z.core.$ZodIssue[]): string[] {
  return issues.map((issue) => {
    const path = issue.path.length > 0 ? issue.path.join('.') : 'root';
    return `${path}: ${issue.message}`;
  });
}

function validateContestants(contestants: readonly Contestant[], issues: string[]): Set<string> {
  const ids = new Set<string>();
  const orders = new Set<number>();
  const normalizedNames = new Set<string>();

  for (const contestant of contestants) {
    if (ids.has(contestant.id)) {
      issues.push(`Duplicate contestant ID "${contestant.id}".`);
    }
    ids.add(contestant.id);

    if (orders.has(contestant.order) || contestant.order >= contestants.length) {
      issues.push(
        `Contestant order values must be contiguous from 0 to ${contestants.length - 1}.`,
      );
    }
    orders.add(contestant.order);

    const lowerName = contestant.name.toLowerCase();
    if (normalizedNames.has(lowerName)) {
      issues.push(`Duplicate contestant name "${contestant.name}" (case-insensitive).`);
    }
    normalizedNames.add(lowerName);
  }

  return ids;
}

function validateScoreBook(
  scoreBook: ScoreBook,
  contestantIds: ReadonlySet<string>,
  issues: string[],
): void {
  for (const key of Object.keys(scoreBook)) {
    const parsed = parseScoreBookKey(key);
    if (!parsed) {
      issues.push(`Malformed ScoreBook key "${key}".`);
      continue;
    }
    if (!contestantIds.has(parsed.contestantId)) {
      issues.push(`ScoreBook key "${key}" references unknown contestant "${parsed.contestantId}".`);
    }
  }
}

function validateEpisodes(
  episodes: readonly EpisodeRecord[],
  contestantIds: ReadonlySet<string>,
  scoreBook: ScoreBook,
  top4Decision: SaveFileV1['top4Decision'],
  issues: string[],
): string[] {
  let expectedActiveIds = [...contestantIds];

  for (let index = 0; index < episodes.length; index += 1) {
    const episode = episodes[index] as EpisodeRecord;
    const expectedEpisodeNumber = index + 1;

    if (episode.episodeNumber !== expectedEpisodeNumber) {
      issues.push(
        `Episode at index ${index} has episodeNumber ${episode.episodeNumber}; expected ${expectedEpisodeNumber}.`,
      );
    }

    if (!hasUniqueValues(episode.activeContestantIds)) {
      issues.push(`Episode ${episode.episodeNumber} has duplicate activeContestantIds.`);
    }

    if (!sameStringSet(episode.activeContestantIds, expectedActiveIds)) {
      issues.push(
        `Episode ${episode.episodeNumber} active contestants do not match the expected survivors.`,
      );
    }

    // ADR-016: 4 active contestants is allowed for top4Decision 'top3' or null (post-cascade), not 'top4'.
    if (episode.activeContestantIds.length === 4 && top4Decision === 'top4') {
      issues.push(
        `Episode ${episode.episodeNumber} cannot run with 4 active contestants when top4Decision is "top4".`,
      );
    }

    const activeSet = new Set(episode.activeContestantIds);
    const placementKeys = Object.keys(episode.placements);
    if (!sameStringSet(placementKeys, episode.activeContestantIds)) {
      issues.push(
        `Episode ${episode.episodeNumber} placements keys must match activeContestantIds.`,
      );
    }

    if (!hasUniqueValues(episode.lipSyncContestantIds)) {
      issues.push(`Episode ${episode.episodeNumber} has duplicate lipSyncContestantIds.`);
    }
    for (const id of episode.lipSyncContestantIds) {
      if (!activeSet.has(id)) {
        issues.push(
          `Episode ${episode.episodeNumber} lip sync contestant "${id}" is not active in this episode.`,
        );
      }
      const entry = scoreBook[makeScoreBookKey(id, episode.episodeNumber)];
      if (entry?.lipSyncScore === undefined) {
        issues.push(
          `Episode ${episode.episodeNumber} is missing lipSyncScore for lip sync contestant "${id}".`,
        );
      }
    }

    for (const id of episode.activeContestantIds) {
      const entry = scoreBook[makeScoreBookKey(id, episode.episodeNumber)];
      if (entry?.challengeScore === undefined) {
        issues.push(
          `Episode ${episode.episodeNumber} is missing challengeScore for active contestant "${id}".`,
        );
      }
    }

    const elimFromPlacements = episode.activeContestantIds.filter(
      (id) => episode.placements[id] === 'ELIM',
    );
    if (!sameStringSet(episode.eliminatedIds, elimFromPlacements)) {
      issues.push(
        `Episode ${episode.episodeNumber} eliminatedIds do not match placements marked "ELIM".`,
      );
    }

    if (!hasUniqueValues(episode.manualOverrideIds)) {
      issues.push(`Episode ${episode.episodeNumber} has duplicate manualOverrideIds.`);
    }
    for (const id of episode.manualOverrideIds) {
      if (!activeSet.has(id)) {
        issues.push(
          `Episode ${episode.episodeNumber} manual override "${id}" is not active in this episode.`,
        );
      }
    }

    const survivingIds = getActiveContestantIdsAfterEpisode(episode);
    if (survivingIds.length < 2) {
      issues.push(`Episode ${episode.episodeNumber} must leave at least 2 surviving contestants.`);
    }

    expectedActiveIds = survivingIds;
  }

  return expectedActiveIds;
}

function validateFinale(
  finale: FinaleResult,
  survivorsAfterLastEpisode: readonly string[],
  top4Decision: SaveFileV1['top4Decision'],
  issues: string[],
): void {
  if (!shouldTriggerFinale(survivorsAfterLastEpisode.length, top4Decision)) {
    issues.push(
      `Finale cannot exist with ${survivorsAfterLastEpisode.length} surviving contestants and top4Decision "${String(top4Decision)}".`,
    );
  }

  if (!hasUniqueValues(finale.finalistIds)) {
    issues.push('Finale finalistIds contain duplicate IDs.');
  }

  if (!sameStringSet(finale.finalistIds, survivorsAfterLastEpisode)) {
    issues.push(
      'Finale finalistIds do not match the surviving contestants after the last episode.',
    );
  }

  const finalistSet = new Set(finale.finalistIds);
  const placementKeys = Object.keys(finale.placements);
  if (!sameStringSet(placementKeys, finale.finalistIds)) {
    issues.push('Finale placements keys must match finalistIds.');
  }

  if (!finalistSet.has(finale.winnerId)) {
    issues.push(`Finale winnerId "${finale.winnerId}" is not in finalistIds.`);
  }

  const winners = finale.finalistIds.filter((id) => finale.placements[id] === 'WINNER');
  if (winners.length !== 1 || winners[0] !== finale.winnerId) {
    issues.push('Finale must have exactly one "WINNER" placement matching winnerId.');
  }

  if (!finale.hadFinalLipSync) {
    if (finale.finalLipSyncParticipantIds.length > 0) {
      issues.push('Finale cannot list finalLipSyncParticipantIds when hadFinalLipSync is false.');
    }
    if (Object.keys(finale.finalLipSyncScores).length > 0) {
      issues.push('Finale cannot contain finalLipSyncScores when hadFinalLipSync is false.');
    }
    for (const id of finale.finalistIds) {
      const expected = id === finale.winnerId ? 'WINNER' : 'RUNNER UP';
      if (finale.placements[id] !== expected) {
        issues.push(
          `Finale placement for "${id}" must be "${expected}" when there was no Final Lip Sync.`,
        );
      }
    }
    return;
  }

  if (finale.finalLipSyncParticipantIds.length < 2) {
    issues.push('Final Lip Sync requires at least 2 participants.');
  }
  if (!hasUniqueValues(finale.finalLipSyncParticipantIds)) {
    issues.push('Finale finalLipSyncParticipantIds contain duplicate IDs.');
  }

  const participantSet = new Set(finale.finalLipSyncParticipantIds);
  for (const id of finale.finalLipSyncParticipantIds) {
    if (!finalistSet.has(id)) {
      issues.push(`Final Lip Sync participant "${id}" is not in finalistIds.`);
    }
  }

  const scoreKeys = Object.keys(finale.finalLipSyncScores);
  if (!sameStringSet(scoreKeys, finale.finalLipSyncParticipantIds)) {
    issues.push('Finale finalLipSyncScores keys must match finalLipSyncParticipantIds.');
  }

  if (!participantSet.has(finale.winnerId)) {
    issues.push(
      `Final Lip Sync winnerId "${finale.winnerId}" must be a Final Lip Sync participant.`,
    );
  }

  let maxScore = Number.NEGATIVE_INFINITY;
  for (const id of finale.finalLipSyncParticipantIds) {
    const score = finale.finalLipSyncScores[id];
    if (score !== undefined && score > maxScore) {
      maxScore = score;
    }
  }
  const topScorers = finale.finalLipSyncParticipantIds.filter(
    (id) => finale.finalLipSyncScores[id] === maxScore,
  );
  if (topScorers.length !== 1 || topScorers[0] !== finale.winnerId) {
    issues.push('Final Lip Sync must have a unique highest score matching winnerId.');
  }

  for (const id of finale.finalistIds) {
    const expected =
      id === finale.winnerId ? 'WINNER' : participantSet.has(id) ? 'RUNNER UP' : 'ELIM';
    if (finale.placements[id] !== expected) {
      issues.push(
        `Finale placement for "${id}" must be "${expected}" for the recorded Final Lip Sync.`,
      );
    }
  }
}

function validateScreenInvariants(save: SaveFileV1, issues: string[]): void {
  if (save.currentEpisode !== save.episodes.length) {
    issues.push(
      `currentEpisode (${save.currentEpisode}) must equal episodes.length (${save.episodes.length}).`,
    );
  }

  if (EPISODE_SCREEN_SET.has(save.screen) && save.finale !== null) {
    issues.push(`Screen "${save.screen}" cannot include a finale result.`);
  }

  if (FINALE_SCREEN_SET.has(save.screen) && save.finale === null) {
    issues.push(`Screen "${save.screen}" requires a finale result.`);
  }

  if (save.screen === 'finale_lipsync' && save.finale && !save.finale.hadFinalLipSync) {
    issues.push('Screen "finale_lipsync" requires finale.hadFinalLipSync to be true.');
  }

  if (save.screen === 'safe') {
    const latestEpisode = save.episodes[save.episodes.length - 1];
    const hasSafeContestant =
      latestEpisode !== undefined &&
      latestEpisode.activeContestantIds.some((id) => latestEpisode.placements[id] === 'SAFE');
    if (!hasSafeContestant) {
      issues.push('Screen "safe" requires at least one SAFE contestant in the latest episode.');
    }
  }
}

/** Extract a clean `SeasonState` snapshot from a validated `SaveFileV1`. */
export function extractSeasonState(save: SaveFileV1): SeasonState {
  const contestants: Contestant[] = save.contestants.map((contestant) =>
    contestant.photoDataUrl !== undefined
      ? {
          id: contestant.id,
          order: contestant.order,
          name: contestant.name,
          photoDataUrl: contestant.photoDataUrl,
        }
      : {
          id: contestant.id,
          order: contestant.order,
          name: contestant.name,
        },
  );

  const scoreBook: ScoreBook = {};
  for (const [key, entry] of Object.entries(save.scoreBook)) {
    const clonedEntry: { challengeScore?: number; lipSyncScore?: number } = {};
    if (entry.challengeScore !== undefined) clonedEntry.challengeScore = entry.challengeScore;
    if (entry.lipSyncScore !== undefined) clonedEntry.lipSyncScore = entry.lipSyncScore;
    scoreBook[key] = clonedEntry;
  }

  const episodes: EpisodeRecord[] = save.episodes.map((episode) => ({
    episodeNumber: episode.episodeNumber,
    activeContestantIds: [...episode.activeContestantIds],
    placements: { ...episode.placements },
    lipSyncContestantIds: [...episode.lipSyncContestantIds],
    eliminatedIds: [...episode.eliminatedIds],
    manualOverrideIds: [...episode.manualOverrideIds],
    outcomeType: episode.outcomeType,
  }));

  const finale: FinaleResult | null = save.finale
    ? {
        finalistIds: [...save.finale.finalistIds],
        placements: { ...save.finale.placements },
        winnerId: save.finale.winnerId,
        hadFinalLipSync: save.finale.hadFinalLipSync,
        finalLipSyncParticipantIds: [...save.finale.finalLipSyncParticipantIds],
        finalLipSyncScores: { ...save.finale.finalLipSyncScores },
      }
    : null;

  return {
    screen: save.screen,
    currentEpisode: save.currentEpisode,
    contestants,
    scoreBook,
    episodes,
    top4Decision: save.top4Decision,
    finale,
  };
}

/**
 * Validate an unknown parsed JSON value against `SaveFileV1` schema and domain invariants.
 * Returns typed, user-safe errors instead of throwing.
 */
export function validateSaveData(raw: unknown): SaveValidationResult {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return {
      ok: false,
      error: {
        code: 'invalid_save_format',
        message: 'Invalid save file format. Expected a JSON object.',
      },
    };
  }

  const version = (raw as Record<string, unknown>).schemaVersion;
  if (version !== SAVE_SCHEMA_VERSION) {
    return {
      ok: false,
      error: {
        code: 'unsupported_schema_version',
        message: `Unsupported save file version (${String(version)}). Expected version ${SAVE_SCHEMA_VERSION}.`,
      },
    };
  }

  const parsed = saveFileV1Schema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: 'invalid_save_format',
        message: 'Save file structure is invalid or contains unsupported fields.',
        details: formatZodIssues(parsed.error.issues),
      },
    };
  }

  const save = parsed.data as SaveFileV1;
  const issues: string[] = [];

  const contestantIds = validateContestants(save.contestants, issues);
  validateScoreBook(save.scoreBook, contestantIds, issues);
  const survivors = validateEpisodes(
    save.episodes,
    contestantIds,
    save.scoreBook,
    save.top4Decision,
    issues,
  );
  if (save.finale !== null) {
    validateFinale(save.finale, survivors, save.top4Decision, issues);
  }
  validateScreenInvariants(save, issues);

  if (issues.length > 0) {
    return {
      ok: false,
      error: {
        code: 'invalid_save_state',
        message: 'Save file data is inconsistent and cannot be loaded safely.',
        details: issues,
      },
    };
  }

  return {
    ok: true,
    save,
    state: extractSeasonState(save),
  };
}
