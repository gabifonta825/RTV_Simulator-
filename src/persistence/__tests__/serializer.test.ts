import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  applyManualPlacementEdit,
  createSeededRng,
  createSequenceRng,
  getActiveContestantIdsAfterEpisode,
  runCompetitiveEpisode,
  runFinale,
  type Contestant,
  type EpisodeRecord,
  type ScoreBook,
  type SeasonState,
} from '../../engine';
import { MAX_SAVE_FILE_BYTES, SAVE_SCHEMA_VERSION } from '../schema';
import {
  buildSaveFilename,
  createSaveFile,
  downloadSaveFile,
  getUtf8ByteLength,
  parseSaveJson,
  readSaveFile,
  serializeSeasonState,
} from '../serializer';

const SAVED_AT = '2026-12-26T18:00:00.000Z';
const VALID_WEBP = 'data:image/webp;base64,UklGRh4AAABXRUJQ';

function makeContestants(count = 8): Contestant[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `c-${index + 1}`,
    order: index,
    name: `Queen ${index + 1}`,
  }));
}

function buildEpisode1State(): SeasonState {
  const contestants = makeContestants(8);
  contestants[0]!.photoDataUrl = VALID_WEBP;
  const ep = runCompetitiveEpisode({
    episodeNumber: 1,
    contestants,
    activeContestantIds: contestants.map((c) => c.id),
    priorEpisodes: [],
    scoreBook: {},
    rng: createSequenceRng([36, 33, 30, 27, 22, 18, 12, 8, 25, 10]),
  });

  return {
    screen: 'results',
    currentEpisode: 1,
    contestants,
    scoreBook: ep.scoreBook,
    episodes: [ep.episode],
    top4Decision: null,
    finale: null,
  };
}

function buildMidSeasonEditedState(): SeasonState {
  const contestants = makeContestants(8);
  const rng = createSeededRng(101);
  let activeIds = contestants.map((c) => c.id);
  const episodes: EpisodeRecord[] = [];
  let scoreBook: ScoreBook = {};

  for (let epNum = 1; epNum <= 3; epNum += 1) {
    const res = runCompetitiveEpisode({
      episodeNumber: epNum,
      contestants,
      activeContestantIds: activeIds,
      priorEpisodes: episodes,
      scoreBook,
      rng,
    });
    episodes.push(res.episode);
    scoreBook = res.scoreBook;
    activeIds = getActiveContestantIdsAfterEpisode(res.episode);
  }

  const ep1Survivor = episodes[0]!.activeContestantIds.find(
    (id) =>
      episodes[0]!.placements[id] !== 'ELIM' && !episodes[0]!.lipSyncContestantIds.includes(id),
  )!;
  const edit = applyManualPlacementEdit({
    contestants,
    episodes,
    scoreBook,
    top4Decision: 'top3',
    finale: null,
    episodeNumber: 1,
    contestantId: ep1Survivor,
    newPlacement: 'ELIM',
    rng: createSeededRng(202),
  });
  expect(edit.ok).toBe(true);
  if (!edit.ok) throw new Error('Expected manual edit to succeed');

  return {
    screen: 'results',
    currentEpisode: edit.episodes.length,
    contestants,
    scoreBook: edit.scoreBook,
    episodes: edit.episodes,
    top4Decision: edit.top4Decision,
    finale: edit.finale,
  };
}

function buildTiedFinaleState(): SeasonState {
  const contestants = makeContestants(8);
  const ep1: EpisodeRecord = {
    episodeNumber: 1,
    activeContestantIds: contestants.map((c) => c.id),
    placements: {
      'c-1': 'WIN',
      'c-2': 'WIN',
      'c-3': 'HIGH',
      'c-4': 'SAFE',
      'c-5': 'ELIM',
      'c-6': 'ELIM',
      'c-7': 'ELIM',
      'c-8': 'ELIM',
    },
    lipSyncContestantIds: ['c-5', 'c-6', 'c-7', 'c-8'],
    eliminatedIds: ['c-5', 'c-6', 'c-7', 'c-8'],
    manualOverrideIds: ['c-1', 'c-2', 'c-5', 'c-6', 'c-7', 'c-8'],
    outcomeType: 'multi_sashay',
  };
  const scoreBook: ScoreBook = {
    'c-1:1': { challengeScore: 34 },
    'c-2:1': { challengeScore: 34 },
    'c-3:1': { challengeScore: 28 },
    'c-4:1': { challengeScore: 22 },
    'c-5:1': { challengeScore: 5, lipSyncScore: 4 },
    'c-6:1': { challengeScore: 5, lipSyncScore: 3 },
    'c-7:1': { challengeScore: 4, lipSyncScore: 2 },
    'c-8:1': { challengeScore: 3, lipSyncScore: 1 },
  };
  const finale = runFinale({
    contestants,
    finalistIds: ['c-1', 'c-2', 'c-3', 'c-4'],
    episodes: [ep1],
    rng: createSequenceRng([32, 17]),
  });

  return {
    screen: 'finale_results',
    currentEpisode: 1,
    contestants,
    scoreBook,
    episodes: [ep1],
    top4Decision: 'top4',
    finale,
  };
}

describe('serializer pure helpers', () => {
  it('measures UTF-8 byte length accurately for ASCII and multi-byte strings', () => {
    expect(getUtf8ByteLength('hello')).toBe(5);
    expect(getUtf8ByteLength('é')).toBe(2);
    expect(getUtf8ByteLength('👑')).toBe(4);
  });

  it('builds SaveFileV1 cleanly without explicit undefined photoDataUrl keys', () => {
    const state = buildEpisode1State();
    const save = createSaveFile(state, SAVED_AT);

    expect(save.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    expect(save.savedAt).toBe(SAVED_AT);
    expect(save.contestants[0]!.photoDataUrl).toBe(VALID_WEBP);
    expect('photoDataUrl' in save.contestants[1]!).toBe(false);
  });

  it('round-trips Episode 1, mid-season edited, and tied Finale states identically', () => {
    for (const state of [
      buildEpisode1State(),
      buildMidSeasonEditedState(),
      buildTiedFinaleState(),
    ]) {
      const json = serializeSeasonState(state, SAVED_AT);
      const parsed = parseSaveJson(json);

      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.save.schemaVersion).toBe(SAVE_SCHEMA_VERSION);
        expect(parsed.save.savedAt).toBe(SAVED_AT);
        expect(parsed.state).toEqual(state);
      }
    }
  });

  it('throws when attempting to serialize an invalid season state', () => {
    const invalidState: SeasonState = {
      ...buildEpisode1State(),
      screen: 'start',
    };

    expect(() => serializeSeasonState(invalidState, SAVED_AT)).toThrow(/invalid/i);
  });

  it('rejects malformed JSON strings with invalid_json', () => {
    const result = parseSaveJson('{broken json');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('invalid_json');
    }
  });

  it('rejects oversized ASCII and multi-byte UTF-8 payloads over 10 MB with file_too_large', () => {
    const oversizedAscii = `"${'a'.repeat(MAX_SAVE_FILE_BYTES)}"`;
    const asciiResult = parseSaveJson(oversizedAscii);
    expect(asciiResult.ok).toBe(false);
    if (!asciiResult.ok) {
      expect(asciiResult.error.code).toBe('file_too_large');
    }

    // 2-byte UTF-8 character: 5,242,881 chars = 10,485,762 bytes (> 10 MB) with < 10M JS code units.
    const oversizedUtf8 = 'é'.repeat(MAX_SAVE_FILE_BYTES / 2 + 1);
    expect(oversizedUtf8.length).toBeLessThan(MAX_SAVE_FILE_BYTES);
    const utf8Result = parseSaveJson(oversizedUtf8);
    expect(utf8Result.ok).toBe(false);
    if (!utf8Result.ok) {
      expect(utf8Result.error.code).toBe('file_too_large');
    }
  });

  it('surfaces unsupported_schema_version, invalid_save_format, and invalid_save_state from parseSaveJson', () => {
    const wrongVersion = parseSaveJson(JSON.stringify({ schemaVersion: 2 }));
    expect(wrongVersion.ok).toBe(false);
    if (!wrongVersion.ok) expect(wrongVersion.error.code).toBe('unsupported_schema_version');

    const badFormat = parseSaveJson(JSON.stringify({ schemaVersion: 1, extra: true }));
    expect(badFormat.ok).toBe(false);
    if (!badFormat.ok) expect(badFormat.error.code).toBe('invalid_save_format');

    const brokenRef = JSON.parse(serializeSeasonState(buildEpisode1State(), SAVED_AT));
    brokenRef.currentEpisode = 99;
    const badState = parseSaveJson(JSON.stringify(brokenRef));
    expect(badState.ok).toBe(false);
    if (!badState.ok) expect(badState.error.code).toBe('invalid_save_state');
  });

  it('builds deterministic save filenames for competitive episodes and finale', () => {
    expect(buildSaveFilename(buildEpisode1State())).toBe('drag-race-simulator-episode-1.json');
    expect(buildSaveFilename(buildMidSeasonEditedState())).toBe(
      'drag-race-simulator-episode-3.json',
    );
    expect(buildSaveFilename(buildTiedFinaleState())).toBe('drag-race-simulator-finale.json');
  });
});

describe('serializer browser file helpers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reads and validates a valid .json File object', async () => {
    const state = buildEpisode1State();
    const json = serializeSeasonState(state, SAVED_AT);
    const file = new File([json], 'save.json', { type: 'application/json' });

    const result = await readSaveFile(file);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.state).toEqual(state);
    }
  });

  it('rejects oversized File objects before reading their contents', async () => {
    const textSpy = vi.fn().mockRejectedValue(new Error('should not be called'));
    const file = new File(['{}'], 'huge.json', { type: 'application/json' });
    Object.defineProperty(file, 'size', { value: MAX_SAVE_FILE_BYTES + 1 });
    Object.defineProperty(file, 'text', { value: textSpy });

    const result = await readSaveFile(file);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('file_too_large');
    }
    expect(textSpy).not.toHaveBeenCalled();
  });

  it('returns file_read_error when reading the File fails', async () => {
    const file = new File(['{}'], 'broken.json', { type: 'application/json' });
    Object.defineProperty(file, 'text', {
      value: vi.fn().mockRejectedValue(new Error('disk error')),
    });

    const result = await readSaveFile(file);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('file_read_error');
    }
  });

  it('downloads JSON via Blob anchor and revokes object URL even if click throws', () => {
    const createObjectUrlSpy = vi.fn().mockReturnValue('blob:mock-save-url');
    const revokeObjectUrlSpy = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: createObjectUrlSpy,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: revokeObjectUrlSpy,
    });

    const capturedAnchor: { href?: string; download?: string } = {};
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      capturedAnchor.href = this.href;
      capturedAnchor.download = this.download;
    });

    downloadSaveFile('{"ok":true}', 'test-save.json');

    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
    const blobArg = createObjectUrlSpy.mock.calls[0]?.[0] as Blob;
    expect(blobArg).toBeInstanceOf(Blob);
    expect(blobArg.type).toBe('application/json;charset=utf-8');
    expect(capturedAnchor.href).toBe('blob:mock-save-url');
    expect(capturedAnchor.download).toBe('test-save.json');
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:mock-save-url');

    // Verify cleanup still happens when click() throws.
    clickSpy.mockImplementationOnce(() => {
      throw new Error('blocked download');
    });
    expect(() => downloadSaveFile('{}', 'fail.json')).toThrow('blocked download');
    expect(revokeObjectUrlSpy).toHaveBeenCalledTimes(2);
  });
});
