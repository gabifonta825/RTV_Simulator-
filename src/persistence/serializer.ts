import type { Contestant, SeasonState } from '../engine';
import {
  MAX_SAVE_FILE_BYTES,
  SAVE_SCHEMA_VERSION,
  validateSaveData,
  type ActiveSimulationScreen,
  type SaveFileV1,
  type SaveValidationResult,
} from './schema';

const utf8Encoder = new TextEncoder();

/** Return the UTF-8 byte length of a string (handles multi-byte characters accurately). */
export function getUtf8ByteLength(text: string): number {
  return utf8Encoder.encode(text).byteLength;
}

function cloneContestantForSave(contestant: Contestant): Contestant {
  if (contestant.photoDataUrl !== undefined) {
    return {
      id: contestant.id,
      order: contestant.order,
      name: contestant.name,
      photoDataUrl: contestant.photoDataUrl,
    };
  }
  return {
    id: contestant.id,
    order: contestant.order,
    name: contestant.name,
  };
}

/**
 * Build a validated `SaveFileV1` snapshot from the current `SeasonState`.
 * Throws an `Error` if the state violates the save-file contract so corrupt saves are never written.
 */
export function createSaveFile(
  state: SeasonState,
  savedAt: string = new Date().toISOString(),
): SaveFileV1 {
  const candidate = {
    schemaVersion: SAVE_SCHEMA_VERSION,
    savedAt,
    screen: state.screen as ActiveSimulationScreen,
    currentEpisode: state.currentEpisode,
    contestants: state.contestants.map(cloneContestantForSave),
    scoreBook: state.scoreBook,
    episodes: state.episodes,
    top4Decision: state.top4Decision,
    finale: state.finale,
  };

  const validation = validateSaveData(candidate);
  if (!validation.ok) {
    const details = validation.error.details?.join('; ');
    throw new Error(
      details
        ? `Invalid season state cannot be saved: ${details}`
        : `Invalid season state cannot be saved: ${validation.error.message}`,
    );
  }

  return validation.save;
}

/** Serialize a valid `SeasonState` into formatted `.json` text matching `schemaVersion: 1`. */
export function serializeSeasonState(state: SeasonState, savedAt?: string): string {
  const save = createSaveFile(state, savedAt);
  return JSON.stringify(save, null, 2);
}

/**
 * Safely parse and validate raw `.json` save text.
 * Enforces the 10 MB UTF-8 byte limit before invoking `JSON.parse`.
 */
export function parseSaveJson(rawJson: string): SaveValidationResult {
  if (getUtf8ByteLength(rawJson) > MAX_SAVE_FILE_BYTES) {
    return {
      ok: false,
      error: {
        code: 'file_too_large',
        message: 'Save file exceeds the maximum allowed size of 10 MB.',
      },
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      ok: false,
      error: {
        code: 'invalid_json',
        message: 'Could not read save file because it does not contain valid JSON.',
      },
    };
  }

  return validateSaveData(parsed);
}

/** Build a deterministic download filename for the current season snapshot. */
export function buildSaveFilename(state: SeasonState): string {
  if (state.finale !== null) {
    return 'drag-race-simulator-finale.json';
  }
  return `drag-race-simulator-episode-${state.currentEpisode}.json`;
}

function readFileWithFileReader(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Expected text content from FileReader.'));
      }
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error('Failed to read file.'));
    };
    reader.readAsText(file, 'utf-8');
  });
}

/**
 * Read a user-selected `.json` `File` in the browser and validate it via `parseSaveJson`.
 * Checks the 10 MB limit before reading file contents into memory.
 */
export async function readSaveFile(file: File): Promise<SaveValidationResult> {
  if (file.size > MAX_SAVE_FILE_BYTES) {
    return {
      ok: false,
      error: {
        code: 'file_too_large',
        message: 'Save file exceeds the maximum allowed size of 10 MB.',
      },
    };
  }

  let rawText: string;
  try {
    rawText =
      typeof file.text === 'function' ? await file.text() : await readFileWithFileReader(file);
  } catch {
    return {
      ok: false,
      error: {
        code: 'file_read_error',
        message: 'Could not read the selected save file. Please try again.',
      },
    };
  }

  return parseSaveJson(rawText);
}

/** Trigger a client-side download of serialized save JSON and always revoke its object URL. */
export function downloadSaveFile(json: string, filename: string): void {
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;

  try {
    anchor.click();
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
