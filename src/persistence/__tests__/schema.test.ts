import { describe, expect, it } from 'vitest';
import {
  applyManualPlacementEdit,
  createSeededRng,
  createSequenceRng,
  getActiveContestantIdsAfterEpisode,
  makeScoreBookKey,
  runCompetitiveEpisode,
  runFinale,
  shouldTriggerFinale,
  type Contestant,
  type EpisodeRecord,
  type FinaleResult,
  type ScoreBook,
  type Top4Decision,
} from '../../engine';
import {
  ACTIVE_SIMULATION_SCREENS,
  MAX_CONTESTANT_NAME_LENGTH,
  MAX_CONTESTANTS,
  MAX_SAVE_FILE_BYTES,
  MIN_CONTESTANTS,
  SAVE_SCHEMA_VERSION,
  extractSeasonState,
  isNormalizedContestantName,
  isValidPhotoDataUrl,
  parseScoreBookKey,
  validateSaveData,
  type SaveFileV1,
} from '../schema';

const VALID_SAVED_AT = '2026-12-26T16:45:00.000Z';
const VALID_JPEG_URL = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
const VALID_PNG_URL = 'data:image/png;base64,iVBORw0KGgo=';
const VALID_WEBP_URL = 'data:image/webp;base64,UklGRh4AAABXRUJQ';

function makeContestants(count = 8): Contestant[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `c-${index + 1}`,
    order: index,
    name: `Queen ${index + 1}`,
  }));
}

function buildEpisode1Save(count = 8): SaveFileV1 {
  const contestants = makeContestants(count);
  contestants[0]!.photoDataUrl = VALID_JPEG_URL;
  contestants[1]!.photoDataUrl = VALID_PNG_URL;
  contestants[2]!.photoDataUrl = VALID_WEBP_URL;

  const result = runCompetitiveEpisode({
    episodeNumber: 1,
    contestants,
    activeContestantIds: contestants.map((c) => c.id),
    priorEpisodes: [],
    scoreBook: {},
    // Distinct scores ensure a standard SAFE group exists for episode screen checks.
    rng: createSequenceRng([...Array.from({ length: count }, (_, i) => 36 - i * 2), 20, 10]),
  });

  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    savedAt: VALID_SAVED_AT,
    screen: 'results',
    currentEpisode: 1,
    contestants,
    scoreBook: result.scoreBook,
    episodes: [result.episode],
    top4Decision: null,
    finale: null,
  };
}

function buildFullSeasonSave(options: {
  count?: number;
  seed?: number;
  top4Decision?: Top4Decision;
  stopAtActiveCount?: number;
}): SaveFileV1 {
  const count = options.count ?? 8;
  const seed = options.seed ?? 42;
  const top4Decision: Top4Decision = options.top4Decision ?? 'top4';
  const rng = createSeededRng(seed);
  const contestants = makeContestants(count);
  let activeIds = contestants.map((c) => c.id);
  const episodes: EpisodeRecord[] = [];
  let scoreBook: ScoreBook = {};
  let appliedTop4: Top4Decision | null = null;
  let episodeNumber = 1;

  while (!shouldTriggerFinale(activeIds.length, appliedTop4)) {
    if (activeIds.length === 4 && appliedTop4 === null) {
      appliedTop4 = top4Decision;
      if (appliedTop4 === 'top4') {
        break;
      }
    }
    if (options.stopAtActiveCount !== undefined && activeIds.length <= options.stopAtActiveCount) {
      break;
    }

    const res = runCompetitiveEpisode({
      episodeNumber,
      contestants,
      activeContestantIds: activeIds,
      priorEpisodes: episodes,
      scoreBook,
      rng,
    });
    episodes.push(res.episode);
    scoreBook = res.scoreBook;
    activeIds = getActiveContestantIdsAfterEpisode(res.episode);
    episodeNumber += 1;
  }

  let finale: FinaleResult | null = null;
  const isDone = shouldTriggerFinale(activeIds.length, appliedTop4);
  if (isDone) {
    finale = runFinale({
      contestants,
      finalistIds: activeIds,
      episodes,
      rng,
    });
  }

  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    savedAt: VALID_SAVED_AT,
    screen: finale ? 'finale_results' : 'results',
    currentEpisode: episodes.length,
    contestants,
    scoreBook,
    episodes,
    top4Decision: appliedTop4,
    finale,
  };
}

function build3WayLipSyncSave(): SaveFileV1 {
  const contestants = makeContestants(8);
  // 3 contestants tied at the bottom score (5) in Ep 1 -> all 3 enter lip sync.
  const challengeScores = [35, 30, 25, 22, 18, 5, 5, 5];
  const lipSyncScores = [28, 22, 10];
  const result = runCompetitiveEpisode({
    episodeNumber: 1,
    contestants,
    activeContestantIds: contestants.map((c) => c.id),
    priorEpisodes: [],
    scoreBook: {},
    rng: createSequenceRng([...challengeScores, ...lipSyncScores]),
  });

  expect(result.episode.lipSyncContestantIds).toHaveLength(3);

  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    savedAt: VALID_SAVED_AT,
    screen: 'lipsync',
    currentEpisode: 1,
    contestants,
    scoreBook: result.scoreBook,
    episodes: [result.episode],
    top4Decision: null,
    finale: null,
  };
}

function buildNoTieFinaleSave(): SaveFileV1 {
  const contestants = makeContestants(8);
  const ep1: EpisodeRecord = {
    episodeNumber: 1,
    activeContestantIds: contestants.map((c) => c.id),
    placements: {
      'c-1': 'WIN',
      'c-2': 'HIGH',
      'c-3': 'SAFE',
      'c-4': 'LOW',
      'c-5': 'ELIM',
      'c-6': 'ELIM',
      'c-7': 'ELIM',
      'c-8': 'ELIM',
    },
    lipSyncContestantIds: ['c-5', 'c-6', 'c-7', 'c-8'],
    eliminatedIds: ['c-5', 'c-6', 'c-7', 'c-8'],
    manualOverrideIds: ['c-4', 'c-5', 'c-6', 'c-7', 'c-8'],
    outcomeType: 'multi_sashay',
  };
  const scoreBook: ScoreBook = {
    'c-1:1': { challengeScore: 34 },
    'c-2:1': { challengeScore: 30 },
    'c-3:1': { challengeScore: 24 },
    'c-4:1': { challengeScore: 18 },
    'c-5:1': { challengeScore: 5, lipSyncScore: 4 },
    'c-6:1': { challengeScore: 5, lipSyncScore: 3 },
    'c-7:1': { challengeScore: 4, lipSyncScore: 2 },
    'c-8:1': { challengeScore: 3, lipSyncScore: 1 },
  };
  const finale = runFinale({
    contestants,
    finalistIds: ['c-1', 'c-2', 'c-3', 'c-4'],
    episodes: [ep1],
    rng: createSequenceRng([]),
  });

  expect(finale.hadFinalLipSync).toBe(false);

  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    savedAt: VALID_SAVED_AT,
    screen: 'finale_results',
    currentEpisode: 1,
    contestants,
    scoreBook,
    episodes: [ep1],
    top4Decision: 'top4',
    finale,
  };
}

function buildTiedFinaleSave(): SaveFileV1 {
  const contestants = makeContestants(8);
  // Build a deterministic 2-episode season ending at 4 finalists where c-1 and c-2 tie on PPE (5.00),
  // c-3 has 4.00, and c-4 has 3.00 -> bronze ELIM for c-3 and c-4, Final Lip Sync between c-1 and c-2.
  const ep1Placements: EpisodeRecord['placements'] = {
    'c-1': 'WIN',
    'c-2': 'WIN',
    'c-3': 'HIGH',
    'c-4': 'SAFE',
    'c-5': 'ELIM',
    'c-6': 'ELIM',
    'c-7': 'ELIM',
    'c-8': 'ELIM',
  };
  const ep1: EpisodeRecord = {
    episodeNumber: 1,
    activeContestantIds: contestants.map((c) => c.id),
    placements: ep1Placements,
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
    rng: createSequenceRng([31, 18]),
  });

  expect(finale.hadFinalLipSync).toBe(true);
  expect(finale.placements['c-3']).toBe('ELIM');
  expect(finale.placements['c-4']).toBe('ELIM');

  return {
    schemaVersion: SAVE_SCHEMA_VERSION,
    savedAt: VALID_SAVED_AT,
    screen: 'finale_lipsync',
    currentEpisode: 1,
    contestants,
    scoreBook,
    episodes: [ep1],
    top4Decision: 'top4',
    finale,
  };
}

function cloneSave<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

describe('schema constants and pure helpers', () => {
  it('exports expected contract constants', () => {
    expect(SAVE_SCHEMA_VERSION).toBe(1);
    expect(MAX_SAVE_FILE_BYTES).toBe(10 * 1024 * 1024);
    expect(MIN_CONTESTANTS).toBe(8);
    expect(MAX_CONTESTANTS).toBe(18);
    expect(MAX_CONTESTANT_NAME_LENGTH).toBe(40);
    expect(ACTIVE_SIMULATION_SCREENS).toEqual([
      'performance',
      'safe',
      'critiques',
      'lipsync',
      'results',
      'finale_finalists',
      'finale_lipsync',
      'finale_crowning',
      'finale_results',
    ]);
  });

  it('validates photo data URLs strictly and rejects SVG/external/malformed URLs', () => {
    expect(isValidPhotoDataUrl(VALID_JPEG_URL)).toBe(true);
    expect(isValidPhotoDataUrl(VALID_PNG_URL)).toBe(true);
    expect(isValidPhotoDataUrl(VALID_WEBP_URL)).toBe(true);

    expect(isValidPhotoDataUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=')).toBe(false);
    expect(isValidPhotoDataUrl('data:image/svg+xml;utf8,<svg/>')).toBe(false);
    expect(isValidPhotoDataUrl('data:image/gif;base64,R0lGODlh')).toBe(false);
    expect(isValidPhotoDataUrl('https://example.com/photo.png')).toBe(false);
    expect(isValidPhotoDataUrl('http://example.com/photo.jpg')).toBe(false);
    expect(isValidPhotoDataUrl('javascript:alert(1)')).toBe(false);
    expect(isValidPhotoDataUrl('data:image/png;base64,')).toBe(false);
    expect(isValidPhotoDataUrl('data:image/png;base64,abc')).toBe(false);
    expect(isValidPhotoDataUrl('data:image/png;base64,ab===')).toBe(false);
    expect(isValidPhotoDataUrl('data:image/png;base64,ab!@')).toBe(false);
    expect(isValidPhotoDataUrl('data:image/png;base64,a=bc')).toBe(false);
  });

  it('validates normalized contestant names per SPEC.md 2.2', () => {
    expect(isNormalizedContestantName('Alaska')).toBe(true);
    expect(isNormalizedContestantName('Bob The Drag Queen')).toBe(true);
    expect(isNormalizedContestantName('A'.repeat(40))).toBe(true);

    expect(isNormalizedContestantName('')).toBe(false);
    expect(isNormalizedContestantName('   ')).toBe(false);
    expect(isNormalizedContestantName(' Alaska')).toBe(false);
    expect(isNormalizedContestantName('Alaska ')).toBe(false);
    expect(isNormalizedContestantName('Bob  The Queen')).toBe(false);
    expect(isNormalizedContestantName('Bob\tThe Queen')).toBe(false);
    expect(isNormalizedContestantName('A'.repeat(41))).toBe(false);
  });

  it('parses canonical ScoreBook keys strictly', () => {
    expect(parseScoreBookKey('c-1:1')).toEqual({ contestantId: 'c-1', episodeNumber: 1 });
    expect(parseScoreBookKey('queen:alpha:12')).toEqual({
      contestantId: 'queen:alpha',
      episodeNumber: 12,
    });

    expect(parseScoreBookKey('c-1:')).toBeNull();
    expect(parseScoreBookKey(':1')).toBeNull();
    expect(parseScoreBookKey('c-1:0')).toBeNull();
    expect(parseScoreBookKey('c-1:01')).toBeNull();
    expect(parseScoreBookKey('c-1:-1')).toBeNull();
    expect(parseScoreBookKey('c-1:abc')).toBeNull();
    expect(parseScoreBookKey('no-colon')).toBeNull();
  });
});

describe('validateSaveData - valid saves', () => {
  it('accepts Episode 1 saves across all competitive screens with valid photo data URLs', () => {
    const base = buildEpisode1Save(8);
    for (const screen of ['performance', 'safe', 'critiques', 'lipsync', 'results'] as const) {
      const save = { ...base, screen };
      const result = validateSaveData(save);
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(extractSeasonState(result.save)).toEqual({
          screen,
          currentEpisode: 1,
          contestants: base.contestants,
          scoreBook: base.scoreBook,
          episodes: base.episodes,
          top4Decision: null,
          finale: null,
        });
      }
    }
  });

  it('accepts mid-season saves for 8, 14, and 18 contestants', () => {
    for (const count of [8, 14, 18]) {
      const save = buildFullSeasonSave({ count, seed: count * 7, stopAtActiveCount: 6 });
      const result = validateSaveData(save);
      expect(result.ok).toBe(true);
    }
  });

  it('accepts saves with a 3-way lip sync episode', () => {
    const save = build3WayLipSyncSave();
    const result = validateSaveData(save);
    expect(result.ok).toBe(true);
  });

  it('accepts saves with manual non-lip-sync BTM 2/ELIM overrides lacking lipSyncScore', () => {
    const save = buildEpisode1Save(8);
    const ep = save.episodes[0]!;
    const nonLipSyncId = ep.activeContestantIds.find(
      (id) => !ep.lipSyncContestantIds.includes(id),
    )!;

    const edit = applyManualPlacementEdit({
      contestants: save.contestants,
      episodes: save.episodes,
      scoreBook: save.scoreBook,
      top4Decision: save.top4Decision,
      finale: save.finale,
      episodeNumber: 1,
      contestantId: nonLipSyncId,
      newPlacement: 'BTM 2',
      rng: createSeededRng(1),
    });
    expect(edit.ok).toBe(true);
    if (!edit.ok) return;

    // Confirm no lipSyncScore was fabricated for the manually overridden non-lip-sync queen.
    expect(edit.scoreBook[makeScoreBookKey(nonLipSyncId, 1)]?.lipSyncScore).toBeUndefined();

    const editedSave: SaveFileV1 = {
      ...save,
      scoreBook: edit.scoreBook,
      episodes: edit.episodes,
    };
    expect(validateSaveData(editedSave).ok).toBe(true);
  });

  it('accepts saves where manual ELIM edit diverges from outcomeType and cascades preserve extra ScoreBook entries', () => {
    const base = buildFullSeasonSave({ count: 8, seed: 12, top4Decision: 'top4' });
    const ep1 = base.episodes[0]!;
    const survivorInEp1 = ep1.activeContestantIds.find(
      (id) => ep1.placements[id] !== 'ELIM' && !ep1.lipSyncContestantIds.includes(id),
    )!;
    const origEpisodeCount = base.episodes.length;

    const edit = applyManualPlacementEdit({
      contestants: base.contestants,
      episodes: base.episodes,
      scoreBook: base.scoreBook,
      top4Decision: base.top4Decision,
      finale: base.finale,
      episodeNumber: 1,
      contestantId: survivorInEp1,
      newPlacement: 'ELIM',
      rng: createSeededRng(99),
    });
    expect(edit.ok).toBe(true);
    if (!edit.ok) return;

    // Extra scoreBook entries from earlier truncated episodes remain valid.
    expect(edit.episodes.length).toBeLessThanOrEqual(origEpisodeCount);
    const editedSave: SaveFileV1 = {
      ...base,
      screen: edit.finale ? 'finale_results' : 'results',
      currentEpisode: edit.episodes.length,
      scoreBook: edit.scoreBook,
      episodes: edit.episodes,
      top4Decision: edit.top4Decision,
      finale: edit.finale,
    };
    expect(validateSaveData(editedSave).ok).toBe(true);
  });

  it('accepts 4-contestant episodes when top4Decision is top3 or null (cascaded pre-decision state)', () => {
    const top3FinaleSave = buildFullSeasonSave({ count: 8, seed: 11, top4Decision: 'top3' });
    expect(validateSaveData(top3FinaleSave).ok).toBe(true);

    // Construct an episode with exactly 4 active contestants and top4Decision === null.
    const contestants = makeContestants(8);
    const ep1: EpisodeRecord = {
      episodeNumber: 1,
      activeContestantIds: contestants.map((c) => c.id),
      placements: {
        'c-1': 'WIN',
        'c-2': 'HIGH',
        'c-3': 'SAFE',
        'c-4': 'SAFE',
        'c-5': 'ELIM',
        'c-6': 'ELIM',
        'c-7': 'ELIM',
        'c-8': 'ELIM',
      },
      lipSyncContestantIds: ['c-5', 'c-6', 'c-7', 'c-8'],
      eliminatedIds: ['c-5', 'c-6', 'c-7', 'c-8'],
      manualOverrideIds: ['c-5', 'c-6', 'c-7', 'c-8'],
      outcomeType: 'multi_sashay',
    };
    const scoreBook: ScoreBook = {
      'c-1:1': { challengeScore: 34 },
      'c-2:1': { challengeScore: 30 },
      'c-3:1': { challengeScore: 24 },
      'c-4:1': { challengeScore: 20 },
      'c-5:1': { challengeScore: 5, lipSyncScore: 4 },
      'c-6:1': { challengeScore: 5, lipSyncScore: 3 },
      'c-7:1': { challengeScore: 4, lipSyncScore: 2 },
      'c-8:1': { challengeScore: 3, lipSyncScore: 1 },
    };
    const ep2 = runCompetitiveEpisode({
      episodeNumber: 2,
      contestants,
      activeContestantIds: ['c-1', 'c-2', 'c-3', 'c-4'],
      priorEpisodes: [ep1],
      scoreBook,
      rng: createSequenceRng([32, 26, 15, 10, 28, 12]),
    });

    const save: SaveFileV1 = {
      schemaVersion: SAVE_SCHEMA_VERSION,
      savedAt: VALID_SAVED_AT,
      screen: 'results',
      currentEpisode: 2,
      contestants,
      scoreBook: ep2.scoreBook,
      episodes: [ep1, ep2.episode],
      top4Decision: null,
      finale: null,
    };
    expect(validateSaveData(save).ok).toBe(true);
  });

  it('accepts completed Finale saves with and without Final Lip Sync across finale screens', () => {
    const tiedFinale = buildTiedFinaleSave();
    for (const screen of [
      'finale_finalists',
      'finale_lipsync',
      'finale_crowning',
      'finale_results',
    ] as const) {
      expect(validateSaveData({ ...tiedFinale, screen }).ok).toBe(true);
    }

    const noTieFinale = buildNoTieFinaleSave();
    expect(noTieFinale.finale?.hadFinalLipSync).toBe(false);
    expect(validateSaveData({ ...noTieFinale, screen: 'finale_finalists' }).ok).toBe(true);
    expect(validateSaveData({ ...noTieFinale, screen: 'finale_crowning' }).ok).toBe(true);
    expect(validateSaveData({ ...noTieFinale, screen: 'finale_results' }).ok).toBe(true);
  });
});

describe('validateSaveData - invalid and tampered saves', () => {
  it('rejects non-object roots with invalid_save_format', () => {
    for (const root of [null, undefined, [], 'hello', 123, true]) {
      const result = validateSaveData(root);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('invalid_save_format');
      }
    }
  });

  it('rejects missing or unsupported schemaVersion with unsupported_schema_version', () => {
    const base = buildEpisode1Save();
    for (const version of [undefined, null, 0, 2, '1']) {
      const raw = { ...cloneSave(base), schemaVersion: version };
      if (version === undefined) {
        delete (raw as Record<string, unknown>).schemaVersion;
      }
      const result = validateSaveData(raw);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('unsupported_schema_version');
      }
    }
  });

  it('rejects unexpected extra keys at every object level (strict object validation)', () => {
    const base = buildTiedFinaleSave();

    const rootExtra = { ...cloneSave(base), extra: true };
    expect(validateSaveData(rootExtra).ok).toBe(false);

    const contestantExtra = cloneSave(base);
    (contestantExtra.contestants[0] as unknown as Record<string, unknown>).nickname = 'X';
    expect(validateSaveData(contestantExtra).ok).toBe(false);

    const scoreExtra = cloneSave(base);
    (scoreExtra.scoreBook['c-1:1'] as unknown as Record<string, unknown>).bonus = 5;
    expect(validateSaveData(scoreExtra).ok).toBe(false);

    const episodeExtra = cloneSave(base);
    (episodeExtra.episodes[0] as unknown as Record<string, unknown>).notes = 'tampered';
    expect(validateSaveData(episodeExtra).ok).toBe(false);

    const finaleExtra = cloneSave(base);
    (finaleExtra.finale as unknown as Record<string, unknown>).rigged = true;
    expect(validateSaveData(finaleExtra).ok).toBe(false);
  });

  it('rejects invalid savedAt timestamps', () => {
    const save = { ...buildEpisode1Save(), savedAt: 'not-a-date' };
    const result = validateSaveData(save);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('invalid_save_format');
    }
  });

  it('rejects disallowed screens (start, settings, unknown) and screen/state mismatches', () => {
    const base = buildEpisode1Save();
    for (const screen of ['start', 'settings', 'unknown_screen']) {
      expect(validateSaveData({ ...base, screen }).ok).toBe(false);
    }

    // currentEpisode mismatch
    expect(validateSaveData({ ...base, currentEpisode: 2 }).ok).toBe(false);

    // finale present on episode screen
    const finaleSave = buildTiedFinaleSave();
    expect(validateSaveData({ ...finaleSave, screen: 'results' }).ok).toBe(false);

    // finale missing on finale screen
    expect(validateSaveData({ ...base, screen: 'finale_results' }).ok).toBe(false);

    // finale_lipsync when hadFinalLipSync is false
    const noTie = buildNoTieFinaleSave();
    expect(noTie.finale?.hadFinalLipSync).toBe(false);
    expect(validateSaveData({ ...noTie, screen: 'finale_lipsync' }).ok).toBe(false);

    // safe screen when latest episode has zero SAFE placements
    const noSafe = cloneSave(buildEpisode1Save());
    for (const id of Object.keys(noSafe.episodes[0]!.placements)) {
      if (noSafe.episodes[0]!.placements[id] === 'SAFE') {
        noSafe.episodes[0]!.placements[id] = 'HIGH';
      }
    }
    expect(validateSaveData({ ...noSafe, screen: 'safe' }).ok).toBe(false);
  });

  it('rejects cast violations (count, IDs, order, names, duplicate names)', () => {
    const tooFew = cloneSave(buildEpisode1Save(8));
    tooFew.contestants.pop();
    expect(validateSaveData(tooFew).ok).toBe(false);

    const tooMany = cloneSave(buildEpisode1Save(18));
    tooMany.contestants.push({ id: 'c-19', order: 18, name: 'Queen 19' });
    expect(validateSaveData(tooMany).ok).toBe(false);

    const dupId = cloneSave(buildEpisode1Save(8));
    dupId.contestants[1]!.id = dupId.contestants[0]!.id;
    expect(validateSaveData(dupId).ok).toBe(false);

    const badOrder = cloneSave(buildEpisode1Save(8));
    badOrder.contestants[0]!.order = 1;
    badOrder.contestants[1]!.order = 1;
    expect(validateSaveData(badOrder).ok).toBe(false);

    const badNames = ['', '   ', ' Queen', 'Queen ', 'Double  Space', 'A'.repeat(41)];
    for (const name of badNames) {
      const save = cloneSave(buildEpisode1Save(8));
      save.contestants[0]!.name = name;
      expect(validateSaveData(save).ok).toBe(false);
    }

    const dupNameCase = cloneSave(buildEpisode1Save(8));
    dupNameCase.contestants[1]!.name = dupNameCase.contestants[0]!.name.toUpperCase();
    expect(validateSaveData(dupNameCase).ok).toBe(false);
  });

  it('rejects unsafe or malformed photoDataUrl values including SVG', () => {
    const badUrls = [
      'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
      'data:image/svg+xml;utf8,<svg onload=alert(1)/>',
      'data:image/gif;base64,R0lGODlh',
      'http://evil.example/a.png',
      'https://evil.example/a.png',
      'javascript:alert(1)',
      'data:image/png;base64,',
      'data:image/webp;base64,invalid!!!',
    ];
    for (const badUrl of badUrls) {
      const save = cloneSave(buildEpisode1Save(8));
      save.contestants[0]!.photoDataUrl = badUrl;
      expect(validateSaveData(save).ok).toBe(false);
    }
  });

  it('rejects invalid scores, empty scoreBook entries, malformed keys, and missing required scores', () => {
    const badScores = [0, 37, -5, 15.5, Number.NaN];
    for (const badScore of badScores) {
      const save = cloneSave(buildEpisode1Save(8));
      save.scoreBook['c-1:1'] = { challengeScore: badScore };
      expect(validateSaveData(save).ok).toBe(false);
    }

    const emptyEntry = cloneSave(buildEpisode1Save(8));
    emptyEntry.scoreBook['c-1:1'] = {};
    expect(validateSaveData(emptyEntry).ok).toBe(false);

    const badKeys = ['c-1:', ':1', 'c-1:0', 'c-1:01', 'c-1:-1', 'c-1:abc', 'ghost:1'];
    for (const badKey of badKeys) {
      const save = cloneSave(buildEpisode1Save(8));
      save.scoreBook[badKey] = { challengeScore: 20 };
      expect(validateSaveData(save).ok).toBe(false);
    }

    // Missing challengeScore for an active contestant
    const missingChallenge = cloneSave(buildEpisode1Save(8));
    delete missingChallenge.scoreBook['c-1:1'];
    expect(validateSaveData(missingChallenge).ok).toBe(false);

    // Missing lipSyncScore for a lipSyncContestantIds participant
    const missingLipSync = cloneSave(buildEpisode1Save(8));
    const lsId = missingLipSync.episodes[0]!.lipSyncContestantIds[0]!;
    delete missingLipSync.scoreBook[makeScoreBookKey(lsId, 1)]!.lipSyncScore;
    expect(validateSaveData(missingLipSync).ok).toBe(false);
  });

  it('rejects broken episode invariants', () => {
    // Non-sequential episodeNumber
    const badSeq = cloneSave(buildEpisode1Save(8));
    badSeq.episodes[0]!.episodeNumber = 2;
    expect(validateSaveData(badSeq).ok).toBe(false);

    // Ep 1 missing a cast member
    const missingEp1Cast = cloneSave(buildEpisode1Save(8));
    missingEp1Cast.episodes[0]!.activeContestantIds.pop();
    delete missingEp1Cast.episodes[0]!.placements['c-8'];
    expect(validateSaveData(missingEp1Cast).ok).toBe(false);

    // Empty episodes array
    const emptyEps = { ...cloneSave(buildEpisode1Save(8)), episodes: [], currentEpisode: 0 };
    expect(validateSaveData(emptyEps).ok).toBe(false);

    // Episode 2 active set not matching Episode 1 survivors
    const mid = buildFullSeasonSave({ count: 8, seed: 42, stopAtActiveCount: 5 });
    const badActive = cloneSave(mid);
    const elimFromEp1 = badActive.episodes[0]!.eliminatedIds[0]!;
    badActive.episodes[1]!.activeContestantIds.push(elimFromEp1);
    badActive.episodes[1]!.placements[elimFromEp1] = 'SAFE';
    badActive.scoreBook[makeScoreBookKey(elimFromEp1, 2)] = { challengeScore: 20 };
    expect(validateSaveData(badActive).ok).toBe(false);

    // 4 active contestants when top4Decision === 'top4'
    const top4Conflict = cloneSave(buildTiedFinaleSave());
    top4Conflict.episodes.push({
      episodeNumber: 2,
      activeContestantIds: ['c-1', 'c-2', 'c-3', 'c-4'],
      placements: { 'c-1': 'WIN', 'c-2': 'HIGH', 'c-3': 'BTM 2', 'c-4': 'ELIM' },
      lipSyncContestantIds: ['c-3', 'c-4'],
      eliminatedIds: ['c-4'],
      manualOverrideIds: [],
      outcomeType: 'single_elim',
    });
    top4Conflict.scoreBook['c-1:2'] = { challengeScore: 30 };
    top4Conflict.scoreBook['c-2:2'] = { challengeScore: 25 };
    top4Conflict.scoreBook['c-3:2'] = { challengeScore: 15, lipSyncScore: 20 };
    top4Conflict.scoreBook['c-4:2'] = { challengeScore: 10, lipSyncScore: 12 };
    top4Conflict.currentEpisode = 2;
    top4Conflict.screen = 'results';
    top4Conflict.finale = null;
    expect(validateSaveData(top4Conflict).ok).toBe(false);

    // Fewer than 2 survivors after an episode
    const tooFewSurvivors = cloneSave(buildEpisode1Save(8));
    for (const id of tooFewSurvivors.episodes[0]!.activeContestantIds.slice(1)) {
      tooFewSurvivors.episodes[0]!.placements[id] = 'ELIM';
    }
    tooFewSurvivors.episodes[0]!.eliminatedIds =
      tooFewSurvivors.episodes[0]!.activeContestantIds.slice(1);
    expect(validateSaveData(tooFewSurvivors).ok).toBe(false);

    // Placements keys mismatch activeContestantIds
    const badPlacements = cloneSave(buildEpisode1Save(8));
    delete badPlacements.episodes[0]!.placements['c-1'];
    expect(validateSaveData(badPlacements).ok).toBe(false);

    // lipSyncContestantIds fewer than 2, duplicate, or inactive
    const shortLs = cloneSave(buildEpisode1Save(8));
    shortLs.episodes[0]!.lipSyncContestantIds = ['c-8'];
    expect(validateSaveData(shortLs).ok).toBe(false);

    const dupLs = cloneSave(buildEpisode1Save(8));
    dupLs.episodes[0]!.lipSyncContestantIds = ['c-8', 'c-8'];
    expect(validateSaveData(dupLs).ok).toBe(false);

    // eliminatedIds mismatch ELIM placements
    const badElim = cloneSave(buildEpisode1Save(8));
    badElim.episodes[0]!.eliminatedIds = [];
    expect(validateSaveData(badElim).ok).toBe(false);

    // manualOverrideIds duplicates or inactive
    const dupOverride = cloneSave(buildEpisode1Save(8));
    dupOverride.episodes[0]!.manualOverrideIds = ['c-1', 'c-1'];
    expect(validateSaveData(dupOverride).ok).toBe(false);

    const ghostOverride = cloneSave(buildEpisode1Save(8));
    ghostOverride.episodes[0]!.manualOverrideIds = ['ghost'];
    expect(validateSaveData(ghostOverride).ok).toBe(false);
  });

  it('rejects broken finale invariants', () => {
    const noTie = buildNoTieFinaleSave();

    // Wrong finalistIds
    const badFinalists = cloneSave(noTie);
    badFinalists.finale!.finalistIds = badFinalists.finale!.finalistIds.slice(0, 2);
    expect(validateSaveData(badFinalists).ok).toBe(false);

    // Finale present before trigger threshold
    const earlyFinale = cloneSave(buildEpisode1Save(8));
    earlyFinale.screen = 'finale_results';
    earlyFinale.finale = {
      finalistIds: getActiveContestantIdsAfterEpisode(earlyFinale.episodes[0]!),
      placements: Object.fromEntries(
        getActiveContestantIdsAfterEpisode(earlyFinale.episodes[0]!).map((id, idx) => [
          id,
          idx === 0 ? 'WINNER' : 'RUNNER UP',
        ]),
      ),
      winnerId: getActiveContestantIdsAfterEpisode(earlyFinale.episodes[0]!)[0]!,
      hadFinalLipSync: false,
      finalLipSyncParticipantIds: [],
      finalLipSyncScores: {},
    };
    expect(validateSaveData(earlyFinale).ok).toBe(false);

    // Multiple winners
    const twoWinners = cloneSave(noTie);
    const secondFinalist = twoWinners.finale!.finalistIds.find(
      (id) => id !== twoWinners.finale!.winnerId,
    )!;
    twoWinners.finale!.placements[secondFinalist] = 'WINNER';
    expect(validateSaveData(twoWinners).ok).toBe(false);

    // hadFinalLipSync false with leftover lip sync scores
    const staleScores = cloneSave(noTie);
    staleScores.finale!.finalLipSyncScores = { [staleScores.finale!.winnerId]: 30 };
    expect(validateSaveData(staleScores).ok).toBe(false);

    // hadFinalLipSync false with bronze ELIM
    const bronzeNoLs = cloneSave(noTie);
    bronzeNoLs.finale!.placements[secondFinalist] = 'ELIM';
    expect(validateSaveData(bronzeNoLs).ok).toBe(false);

    // Final Lip Sync invariants
    const tied = buildTiedFinaleSave();

    // Tied top Final Lip Sync score
    const tiedTopScore = cloneSave(tied);
    tiedTopScore.finale!.finalLipSyncScores = { 'c-1': 25, 'c-2': 25 };
    expect(validateSaveData(tiedTopScore).ok).toBe(false);

    // Winner did not achieve top lip sync score
    const wrongWinner = cloneSave(tied);
    wrongWinner.finale!.finalLipSyncScores = { 'c-1': 12, 'c-2': 30 };
    expect(validateSaveData(wrongWinner).ok).toBe(false);

    // Non-participant not marked ELIM
    const wrongNonParticipant = cloneSave(tied);
    wrongNonParticipant.finale!.placements['c-3'] = 'RUNNER UP';
    expect(validateSaveData(wrongNonParticipant).ok).toBe(false);

    // Participant marked ELIM
    const wrongParticipant = cloneSave(tied);
    wrongParticipant.finale!.placements['c-2'] = 'ELIM';
    expect(validateSaveData(wrongParticipant).ok).toBe(false);

    // Fewer than 2 participants
    const oneParticipant = cloneSave(tied);
    oneParticipant.finale!.finalLipSyncParticipantIds = ['c-1'];
    oneParticipant.finale!.finalLipSyncScores = { 'c-1': 31 };
    expect(validateSaveData(oneParticipant).ok).toBe(false);

    // Out-of-range final lip sync score
    const badLsScore = cloneSave(tied);
    badLsScore.finale!.finalLipSyncScores = { 'c-1': 37, 'c-2': 18 };
    expect(validateSaveData(badLsScore).ok).toBe(false);
  });
});
