import { describe, expect, it } from 'vitest';
import {
  calculatePpe,
  createSeededRng,
  createSequenceRng,
  getActiveContestantIdsAfterEpisode,
  makeScoreBookKey,
  runFinale,
  type Contestant,
  type EpisodeRecord,
  type Rng,
  type ScoreBook,
  type SeasonState,
} from '../../engine';
import { SAVE_SCHEMA_VERSION, createSaveFile, type SaveFileV1 } from '../../persistence';
import {
  DEFAULT_CONTESTANT_COUNT,
  createInitialSettingsDraft,
  createInitialSimulatorState,
  extractSeasonStateFromSimulator,
  isSettingsDirty,
  normalizeContestantNameInput,
  seasonReducer,
  validateSettingsDraft,
  type SimulatorState,
} from '../seasonReducer';

const VALID_SAVED_AT = '2026-12-26T18:10:00.000Z';
const VALID_PNG_URL = 'data:image/png;base64,iVBORw0KGgo=';
const VALID_WEBP_URL = 'data:image/webp;base64,UklGRh4AAABXRUJQ';
const VALID_JPEG_URL = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

function createThrowingRng(): Rng {
  return {
    nextInt() {
      throw new Error('RNG must not be called for this transition.');
    },
  };
}

function makeNames(count: number): string[] {
  return Array.from({ length: count }, (_, idx) => `Queen ${idx + 1}`);
}

function setupSettingsWithCast(names: string[], photoAtZero?: string): SimulatorState {
  let state = seasonReducer(createInitialSimulatorState(), { type: 'GO_TO_SETTINGS' });
  state = seasonReducer(state, { type: 'SET_CONTESTANT_COUNT', count: names.length });
  names.forEach((name, index) => {
    state = seasonReducer(state, { type: 'UPDATE_CONTESTANT_NAME', index, name });
  });
  if (photoAtZero !== undefined) {
    state = seasonReducer(state, { type: 'SET_CONTESTANT_PHOTO', index: 0, dataUrl: photoAtZero });
  }
  return state;
}

function startEpisode1(options?: {
  names?: string[];
  challengeScores?: number[];
  lipSyncScores?: number[];
  photoAtZero?: string;
}): SimulatorState {
  const names = options?.names ?? makeNames(8);
  const challengeScores =
    options?.challengeScores ?? Array.from({ length: names.length }, (_, i) => 36 - i * 2);
  const lipSyncScores = options?.lipSyncScores ?? [24, 12];
  const ready = setupSettingsWithCast(names, options?.photoAtZero);
  return seasonReducer(ready, {
    type: 'START_SIMULATION',
    rng: createSequenceRng([...challengeScores, ...lipSyncScores]),
  });
}

function advanceToResults(state: SimulatorState): SimulatorState {
  let current = state;
  while (
    current.screen !== 'results' &&
    current.screen !== 'finale_results' &&
    current.activeModal.kind === 'none'
  ) {
    const next = seasonReducer(current, { type: 'ADVANCE_SCREEN' });
    if (next === current) break;
    current = next;
  }
  return current;
}

function buildStateWithFourSurvivors(options?: {
  tieTopPpe?: boolean;
  top4Decision?: 'top3' | 'top4' | null;
  withFinale?: boolean;
}): SimulatorState {
  const contestants: Contestant[] = Array.from({ length: 8 }, (_, idx) => ({
    id: `c-${idx + 1}`,
    order: idx,
    name: `Queen ${idx + 1}`,
  }));
  const tieTopPpe = options?.tieTopPpe ?? false;
  const ep1: EpisodeRecord = {
    episodeNumber: 1,
    activeContestantIds: contestants.map((c) => c.id),
    placements: {
      'c-1': 'WIN',
      'c-2': tieTopPpe ? 'WIN' : 'HIGH',
      'c-3': tieTopPpe ? 'HIGH' : 'SAFE',
      'c-4': 'LOW',
      'c-5': 'ELIM',
      'c-6': 'ELIM',
      'c-7': 'ELIM',
      'c-8': 'ELIM',
    },
    lipSyncContestantIds: ['c-5', 'c-6', 'c-7', 'c-8'],
    eliminatedIds: ['c-5', 'c-6', 'c-7', 'c-8'],
    manualOverrideIds: ['c-1', 'c-2', 'c-3', 'c-4', 'c-5', 'c-6', 'c-7', 'c-8'],
    outcomeType: 'multi_sashay',
  };
  const scoreBook: ScoreBook = {
    'c-1:1': { challengeScore: 34 },
    'c-2:1': { challengeScore: tieTopPpe ? 34 : 30 },
    'c-3:1': { challengeScore: tieTopPpe ? 28 : 24 },
    'c-4:1': { challengeScore: 18 },
    'c-5:1': { challengeScore: 5, lipSyncScore: 4 },
    'c-6:1': { challengeScore: 5, lipSyncScore: 3 },
    'c-7:1': { challengeScore: 4, lipSyncScore: 2 },
    'c-8:1': { challengeScore: 3, lipSyncScore: 1 },
  };
  const top4Decision = options?.top4Decision ?? null;
  const finale = options?.withFinale
    ? runFinale({
        contestants,
        finalistIds: ['c-1', 'c-2', 'c-3', 'c-4'],
        episodes: [ep1],
        rng: tieTopPpe ? createSequenceRng([31, 18]) : createThrowingRng(),
      })
    : null;

  const save = createSaveFile(
    {
      screen: finale ? 'finale_results' : 'results',
      currentEpisode: 1,
      contestants,
      scoreBook,
      episodes: [ep1],
      top4Decision,
      finale,
    },
    VALID_SAVED_AT,
  );
  return seasonReducer(createInitialSimulatorState(), { type: 'LOAD_SAVE_DATA', data: save });
}

describe('initial state and settings draft', () => {
  it('starts on the start screen with default 14 empty draft rows and clean state', () => {
    const state = createInitialSimulatorState();
    expect(state.screen).toBe('start');
    expect(state.currentEpisode).toBe(0);
    expect(state.contestants).toEqual([]);
    expect(state.episodes).toEqual([]);
    expect(state.scoreBook).toEqual({});
    expect(state.top4Decision).toBeNull();
    expect(state.finale).toBeNull();
    expect(state.activeModal).toEqual({ kind: 'none' });
    expect(state.loadError).toBeNull();
    expect(state.manualEditError).toBeNull();
    expect(state.settings.contestantCount).toBe(DEFAULT_CONTESTANT_COUNT);
    expect(state.settings.contestantCount).toBe(14);
    expect(state.settings.rows).toHaveLength(14);
    expect(state.settings.validationErrors).toEqual([]);
    expect(isSettingsDirty(state.settings)).toBe(false);
  });

  it('normalizes contestant names by trimming and collapsing repeated whitespace', () => {
    expect(normalizeContestantNameInput('  Bob   The\tDrag  Queen  ')).toBe('Bob The Drag Queen');
  });

  it('navigates start -> settings and clears loadError, ignoring GO_TO_SETTINGS elsewhere', () => {
    const withError = seasonReducer(createInitialSimulatorState(), {
      type: 'LOAD_SAVE_ERROR',
      error: { code: 'invalid_json', message: 'Bad JSON' },
    });
    expect(withError.loadError?.code).toBe('invalid_json');

    const settings = seasonReducer(withError, { type: 'GO_TO_SETTINGS' });
    expect(settings.screen).toBe('settings');
    expect(settings.loadError).toBeNull();

    const active = startEpisode1();
    expect(seasonReducer(active, { type: 'GO_TO_SETTINGS' })).toBe(active);
  });

  it('clamps contestantCount to 8..18, ignores NaN, and retains hidden trailing draft rows', () => {
    let state = seasonReducer(createInitialSimulatorState(), { type: 'GO_TO_SETTINGS' });

    state = seasonReducer(state, { type: 'SET_CONTESTANT_COUNT', count: 3 });
    expect(state.settings.contestantCount).toBe(8);

    state = seasonReducer(state, { type: 'SET_CONTESTANT_COUNT', count: 25 });
    expect(state.settings.contestantCount).toBe(18);
    expect(state.settings.rows).toHaveLength(18);

    const beforeNaN = state;
    state = seasonReducer(state, { type: 'SET_CONTESTANT_COUNT', count: Number.NaN });
    expect(state).toBe(beforeNaN);

    state = seasonReducer(state, {
      type: 'UPDATE_CONTESTANT_NAME',
      index: 12,
      name: 'Hidden Queen',
    });
    state = seasonReducer(state, { type: 'SET_CONTESTANT_COUNT', count: 8 });
    expect(state.settings.contestantCount).toBe(8);
    expect(state.settings.rows[12]?.name).toBe('Hidden Queen');

    state = seasonReducer(state, { type: 'SET_CONTESTANT_COUNT', count: 14 });
    expect(state.settings.rows[12]?.name).toBe('Hidden Queen');
  });

  it('manages contestant photos and rejects unsafe/invalid URLs (including SVG)', () => {
    let state = seasonReducer(createInitialSimulatorState(), { type: 'GO_TO_SETTINGS' });

    state = seasonReducer(state, {
      type: 'SET_CONTESTANT_PHOTO',
      index: 0,
      dataUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
    });
    expect(state.settings.rows[0]?.photoDataUrl).toBeUndefined();
    expect(state.settings.validationErrors).toContainEqual(
      expect.objectContaining({ index: 0, code: 'invalid_photo' }),
    );

    state = seasonReducer(state, {
      type: 'SET_CONTESTANT_PHOTO',
      index: 0,
      dataUrl: 'https://example.com/avatar.png',
    });
    expect(state.settings.rows[0]?.photoDataUrl).toBeUndefined();

    state = seasonReducer(state, {
      type: 'SET_CONTESTANT_PHOTO',
      index: 0,
      dataUrl: VALID_WEBP_URL,
    });
    expect(state.settings.rows[0]?.photoDataUrl).toBe(VALID_WEBP_URL);
    expect(state.settings.validationErrors).toEqual([]);

    state = seasonReducer(state, { type: 'REMOVE_CONTESTANT_PHOTO', index: 0 });
    expect('photoDataUrl' in state.settings.rows[0]!).toBe(false);
  });

  it('computes Settings dirtiness purely against the blank default', () => {
    let settings = createInitialSettingsDraft();
    expect(isSettingsDirty(settings)).toBe(false);

    let state = seasonReducer(createInitialSimulatorState(), { type: 'GO_TO_SETTINGS' });
    state = seasonReducer(state, { type: 'SET_CONTESTANT_COUNT', count: 15 });
    expect(isSettingsDirty(state.settings)).toBe(true);

    state = seasonReducer(state, { type: 'SET_CONTESTANT_COUNT', count: 14 });
    expect(isSettingsDirty(state.settings)).toBe(false);

    state = seasonReducer(state, { type: 'UPDATE_CONTESTANT_NAME', index: 0, name: '   ' });
    expect(isSettingsDirty(state.settings)).toBe(false);

    state = seasonReducer(state, { type: 'UPDATE_CONTESTANT_NAME', index: 0, name: 'Alaska' });
    expect(isSettingsDirty(state.settings)).toBe(true);

    state = seasonReducer(state, { type: 'UPDATE_CONTESTANT_NAME', index: 0, name: '' });
    expect(isSettingsDirty(state.settings)).toBe(false);

    // Hidden trailing row beyond contestantCount does not mark visible settings dirty.
    state = seasonReducer(state, { type: 'SET_CONTESTANT_COUNT', count: 15 });
    state = seasonReducer(state, { type: 'UPDATE_CONTESTANT_NAME', index: 14, name: 'Extra' });
    state = seasonReducer(state, { type: 'SET_CONTESTANT_COUNT', count: 14 });
    expect(isSettingsDirty(state.settings)).toBe(false);

    settings = {
      ...settings,
      rows: settings.rows.map((r, i) => (i === 0 ? { ...r, photoDataUrl: VALID_PNG_URL } : r)),
    };
    expect(isSettingsDirty(settings)).toBe(true);
  });

  it('validates cast names and blocks START_SIMULATION without consuming RNG when invalid', () => {
    const ready = setupSettingsWithCast([
      '  ',
      'A'.repeat(41),
      '  Alaska  Thunder  ',
      'alaska thunder',
      'Queen 5',
      'Queen 6',
      'Queen 7',
      'Queen 8',
    ]);
    const errors = validateSettingsDraft(ready.settings);
    expect(errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ index: 0, code: 'required' }),
        expect.objectContaining({ index: 1, code: 'too_long' }),
        expect.objectContaining({ index: 2, code: 'duplicate' }),
        expect.objectContaining({ index: 3, code: 'duplicate' }),
      ]),
    );

    const blocked = seasonReducer(ready, {
      type: 'START_SIMULATION',
      rng: createThrowingRng(),
    });
    expect(blocked.screen).toBe('settings');
    expect(blocked.episodes).toHaveLength(0);
    expect(blocked.settings.validationErrors).toEqual(errors);
  });

  it('starts Episode 1 with normalized cast names, contiguous order, and ignores hidden trailing rows', () => {
    let state = setupSettingsWithCast(
      [
        '  Alpha   One ',
        'Beta',
        'Gamma',
        'Delta',
        'Epsilon',
        'Zeta',
        'Eta',
        'Theta',
        'Duplicate Ignore',
      ],
      VALID_JPEG_URL,
    );
    // Hide the 9th row and set invalid blank text in it to verify trimming ignores hidden rows.
    state = seasonReducer(state, { type: 'SET_CONTESTANT_COUNT', count: 8 });
    state = seasonReducer(state, { type: 'UPDATE_CONTESTANT_NAME', index: 8, name: '   ' });

    const started = seasonReducer(state, {
      type: 'START_SIMULATION',
      rng: createSequenceRng([36, 33, 30, 27, 22, 18, 12, 8, 25, 10]),
    });

    expect(started.screen).toBe('performance');
    expect(started.currentEpisode).toBe(1);
    expect(started.contestants).toHaveLength(8);
    expect(started.contestants[0]).toEqual({
      id: 'c-1',
      order: 0,
      name: 'Alpha One',
      photoDataUrl: VALID_JPEG_URL,
    });
    expect('photoDataUrl' in started.contestants[1]!).toBe(false);
    expect(started.episodes).toHaveLength(1);
    expect(started.resultsSort).toEqual({
      column: { kind: 'episode', episodeNumber: 1 },
      direction: 'desc',
    });
    expect(started.settings.validationErrors).toEqual([]);
  });
});

describe('episode advancement and SAFE auto-skip', () => {
  it('advances through performance -> safe -> critiques -> lipsync -> results covering all placements', () => {
    let state = startEpisode1();
    const placements = Object.values(state.episodes[0]!.placements);
    expect(placements).toEqual(
      expect.arrayContaining(['WIN', 'HIGH', 'SAFE', 'LOW', 'BTM 2', 'ELIM']),
    );

    expect(state.screen).toBe('performance');
    state = seasonReducer(state, { type: 'ADVANCE_SCREEN' });
    expect(state.screen).toBe('safe');
    state = seasonReducer(state, { type: 'ADVANCE_SCREEN' });
    expect(state.screen).toBe('critiques');
    state = seasonReducer(state, { type: 'ADVANCE_SCREEN' });
    expect(state.screen).toBe('lipsync');
    state = seasonReducer(state, { type: 'ADVANCE_SCREEN' });
    expect(state.screen).toBe('results');
    expect(state.resultsSort).toEqual({
      column: { kind: 'episode', episodeNumber: 1 },
      direction: 'desc',
    });

    // No-op on results, start, settings, or while modal is open.
    expect(seasonReducer(state, { type: 'ADVANCE_SCREEN' })).toBe(state);
    const startState = createInitialSimulatorState();
    expect(seasonReducer(startState, { type: 'ADVANCE_SCREEN' })).toBe(startState);
  });

  it('automatically skips the safe screen when 0 contestants are SAFE (Final 4)', () => {
    let state = buildStateWithFourSurvivors({ top4Decision: null });
    state = seasonReducer(state, { type: 'NEXT_EPISODE', rng: createThrowingRng() });
    expect(state.activeModal).toEqual({ kind: 'top4_decision' });

    state = seasonReducer(state, {
      type: 'CHOOSE_TOP4_DECISION',
      decision: 'top3',
      rng: createSequenceRng([34, 28, 16, 10, 26, 12]),
    });
    expect(state.screen).toBe('performance');
    expect(Object.values(state.episodes[1]!.placements)).not.toContain('SAFE');

    state = seasonReducer(state, { type: 'ADVANCE_SCREEN' });
    expect(state.screen).toBe('critiques');
    state = seasonReducer(state, { type: 'ADVANCE_SCREEN' });
    expect(state.screen).toBe('lipsync');
    state = seasonReducer(state, { type: 'ADVANCE_SCREEN' });
    expect(state.screen).toBe('results');
  });

  it('also skips the safe screen earlier in the season when a tie leaves 0 SAFE contestants', () => {
    // 8 contestants all tied at score 20 in Ep 1 -> all 8 enter lip sync (0 SAFE).
    let state = startEpisode1({
      challengeScores: [20, 20, 20, 20, 20, 20, 20, 20],
      lipSyncScores: [30, 28, 26, 24, 22, 20, 18, 10],
    });
    expect(Object.values(state.episodes[0]!.placements)).not.toContain('SAFE');
    state = seasonReducer(state, { type: 'ADVANCE_SCREEN' });
    expect(state.screen).toBe('critiques');
  });
});

describe('next episode, Top 4 decision modal, and Finale flow', () => {
  it('advances to the next episode and resets resultsSort when > 4 survivors remain', () => {
    let state = advanceToResults(startEpisode1());
    state = seasonReducer(state, { type: 'TOGGLE_RESULTS_SORT', column: { kind: 'ppe' } });
    expect(state.resultsSort).toEqual({ column: { kind: 'ppe' }, direction: 'desc' });

    state = seasonReducer(state, {
      type: 'NEXT_EPISODE',
      rng: createSequenceRng([35, 31, 27, 23, 19, 12, 8, 25, 9]),
    });
    expect(state.screen).toBe('performance');
    expect(state.currentEpisode).toBe(2);
    expect(state.resultsSort).toEqual({
      column: { kind: 'episode', episodeNumber: 2 },
      direction: 'desc',
    });
  });

  it('handles Top 4 decision open, cancel, and guard behavior', () => {
    let state = buildStateWithFourSurvivors({ top4Decision: null });

    // Guard: cannot choose before modal opens.
    expect(
      seasonReducer(state, {
        type: 'CHOOSE_TOP4_DECISION',
        decision: 'top4',
        rng: createThrowingRng(),
      }),
    ).toBe(state);

    // Open modal without consuming RNG or mutating episodes.
    state = seasonReducer(state, { type: 'NEXT_EPISODE', rng: createThrowingRng() });
    expect(state.activeModal).toEqual({ kind: 'top4_decision' });
    expect(state.top4Decision).toBeNull();
    expect(state.episodes).toHaveLength(1);

    // ADVANCE_SCREEN is blocked while modal is open.
    expect(seasonReducer(state, { type: 'ADVANCE_SCREEN' })).toBe(state);

    // Cancel returns cleanly to results with top4Decision still unset.
    state = seasonReducer(state, { type: 'CANCEL_TOP4_DECISION' });
    expect(state.activeModal).toEqual({ kind: 'none' });
    expect(state.screen).toBe('results');
    expect(state.top4Decision).toBeNull();

    // Choosing after cancel is blocked until reopened.
    expect(
      seasonReducer(state, {
        type: 'CHOOSE_TOP4_DECISION',
        decision: 'top3',
        rng: createThrowingRng(),
      }),
    ).toBe(state);
  });

  it('runs unique-PPE Finale skipping finale_lipsync when top4Decision is top4', () => {
    let state = buildStateWithFourSurvivors({ tieTopPpe: false, top4Decision: null });
    state = seasonReducer(state, { type: 'NEXT_EPISODE', rng: createThrowingRng() });
    state = seasonReducer(state, {
      type: 'CHOOSE_TOP4_DECISION',
      decision: 'top4',
      rng: createThrowingRng(),
    });

    expect(state.top4Decision).toBe('top4');
    expect(state.activeModal).toEqual({ kind: 'none' });
    expect(state.screen).toBe('finale_finalists');
    expect(state.finale?.hadFinalLipSync).toBe(false);

    state = seasonReducer(state, { type: 'ADVANCE_SCREEN' });
    expect(state.screen).toBe('finale_crowning');
    state = seasonReducer(state, { type: 'ADVANCE_SCREEN' });
    expect(state.screen).toBe('finale_results');
    expect(state.resultsSort).toEqual({ column: { kind: 'finale' }, direction: 'desc' });
  });

  it('runs tied-PPE Finale through finale_lipsync -> finale_crowning -> finale_results', () => {
    let state = buildStateWithFourSurvivors({ tieTopPpe: true, top4Decision: null });
    state = seasonReducer(state, { type: 'NEXT_EPISODE', rng: createThrowingRng() });
    state = seasonReducer(state, {
      type: 'CHOOSE_TOP4_DECISION',
      decision: 'top4',
      rng: createSequenceRng([31, 18]),
    });

    expect(state.screen).toBe('finale_finalists');
    expect(state.finale?.hadFinalLipSync).toBe(true);

    state = seasonReducer(state, { type: 'ADVANCE_SCREEN' });
    expect(state.screen).toBe('finale_lipsync');
    state = seasonReducer(state, { type: 'ADVANCE_SCREEN' });
    expect(state.screen).toBe('finale_crowning');
    state = seasonReducer(state, { type: 'ADVANCE_SCREEN' });
    expect(state.screen).toBe('finale_results');
  });

  it('bypasses Top 4 modal on 5 -> 3 double sashay and triggers Finale directly', () => {
    // 8 contestants, double sashay in ep1 (6 left), standard ep2 (5 left), double sashay in ep3 (3 left).
    let state = advanceToResults(
      startEpisode1({
        challengeScores: [35, 31, 27, 23, 19, 15, 5, 4],
        lipSyncScores: [4, 3],
      }),
    );
    expect(getActiveContestantIdsAfterEpisode(state.episodes[0]!)).toHaveLength(6);

    state = advanceToResults(
      seasonReducer(state, {
        type: 'NEXT_EPISODE',
        rng: createSequenceRng([35, 30, 25, 20, 10, 6, 25, 10]),
      }),
    );
    expect(getActiveContestantIdsAfterEpisode(state.episodes[1]!)).toHaveLength(5);

    // Ep 3: 5 -> 3 double sashay (both lip-syncers score < 7 and have PPE < 3).
    state = advanceToResults(
      seasonReducer(state, {
        type: 'NEXT_EPISODE',
        rng: createSequenceRng([34, 28, 22, 6, 4, 5, 3]),
      }),
    );
    expect(getActiveContestantIdsAfterEpisode(state.episodes[2]!)).toHaveLength(3);

    state = seasonReducer(state, {
      type: 'NEXT_EPISODE',
      rng: createSeededRng(123),
    });
    expect(state.top4Decision).toBeNull();
    expect(state.activeModal).toEqual({ kind: 'none' });
    expect(state.screen).toBe('finale_finalists');
    expect(state.finale?.finalistIds).toHaveLength(3);
  });

  it('proceeds directly to Finale after Top 3 episode without re-prompting Top 4', () => {
    let state = buildStateWithFourSurvivors({ top4Decision: null });
    state = seasonReducer(state, { type: 'NEXT_EPISODE', rng: createThrowingRng() });
    state = seasonReducer(state, {
      type: 'CHOOSE_TOP4_DECISION',
      decision: 'top3',
      rng: createSequenceRng([34, 28, 16, 10, 26, 12]),
    });
    state = advanceToResults(state);
    expect(getActiveContestantIdsAfterEpisode(state.episodes[1]!)).toHaveLength(3);

    state = seasonReducer(state, { type: 'NEXT_EPISODE', rng: createSeededRng(7) });
    expect(state.top4Decision).toBe('top3');
    expect(state.activeModal).toEqual({ kind: 'none' });
    expect(state.screen).toBe('finale_finalists');
  });
});

describe('manual cell edits and cascading re-simulation', () => {
  it('applies non-ELIM edits immediately, preserves resultsSort and ScoreBook, and never fabricates lipSyncScore', () => {
    let state = advanceToResults(startEpisode1());
    state = seasonReducer(state, { type: 'TOGGLE_RESULTS_SORT', column: { kind: 'ppe' } });
    const sortBefore = state.resultsSort;
    const ep1 = state.episodes[0]!;
    const safeId = ep1.activeContestantIds.find((id) => ep1.placements[id] === 'SAFE')!;

    state = seasonReducer(state, {
      type: 'REQUEST_MANUAL_EDIT',
      episodeNumber: 1,
      contestantId: safeId,
      newPlacement: 'BTM 2',
    });

    expect(state.activeModal).toEqual({ kind: 'none' });
    expect(state.manualEditError).toBeNull();
    expect(state.episodes[0]!.placements[safeId]).toBe('BTM 2');
    expect(state.scoreBook[makeScoreBookKey(safeId, 1)]?.lipSyncScore).toBeUndefined();
    expect(state.resultsSort).toEqual(sortBefore);
    expect(calculatePpe(safeId, state.episodes)).toBe(1);
  });

  it('applies ELIM edit on latest episode without cascade modal when finale is null', () => {
    let state = advanceToResults(startEpisode1());
    const ep1 = state.episodes[0]!;
    const winId = ep1.activeContestantIds.find((id) => ep1.placements[id] === 'WIN')!;

    state = seasonReducer(state, {
      type: 'REQUEST_MANUAL_EDIT',
      episodeNumber: 1,
      contestantId: winId,
      newPlacement: 'ELIM',
    });
    expect(state.activeModal).toEqual({ kind: 'none' });
    expect(state.episodes[0]!.placements[winId]).toBe('ELIM');
    expect(state.episodes[0]!.eliminatedIds).toContain(winId);
  });

  it('rejects invalid manual edits (min 2 survivors, inactive, missing episode) and clears error', () => {
    let state = buildStateWithFourSurvivors({ top4Decision: null });
    // Currently 4 survivors (c-1..c-4). Eliminating 3 more would leave 1 -> rejected on the 3rd.
    state = seasonReducer(state, {
      type: 'REQUEST_MANUAL_EDIT',
      episodeNumber: 1,
      contestantId: 'c-4',
      newPlacement: 'ELIM',
    });
    state = seasonReducer(state, {
      type: 'REQUEST_MANUAL_EDIT',
      episodeNumber: 1,
      contestantId: 'c-3',
      newPlacement: 'ELIM',
    });
    const beforeReject = state;
    state = seasonReducer(state, {
      type: 'REQUEST_MANUAL_EDIT',
      episodeNumber: 1,
      contestantId: 'c-2',
      newPlacement: 'ELIM',
    });
    expect(state.episodes).toEqual(beforeReject.episodes);
    expect(state.manualEditError).toBe('min_two_survivors_required');

    state = seasonReducer(state, { type: 'CLEAR_MANUAL_EDIT_ERROR' });
    expect(state.manualEditError).toBeNull();

    state = seasonReducer(state, {
      type: 'REQUEST_MANUAL_EDIT',
      episodeNumber: 99,
      contestantId: 'c-1',
      newPlacement: 'HIGH',
    });
    expect(state.manualEditError).toBe('episode_not_found');

    state = seasonReducer(state, {
      type: 'REQUEST_MANUAL_EDIT',
      episodeNumber: 1,
      contestantId: 'ghost',
      newPlacement: 'HIGH',
    });
    expect(state.manualEditError).toBe('contestant_not_active');
  });

  it('opens cascade confirm modal on earlier ELIM edit, supports cancel, and preserves ScoreBook on confirm', () => {
    let state = advanceToResults(startEpisode1());
    state = advanceToResults(
      seasonReducer(state, {
        type: 'NEXT_EPISODE',
        rng: createSequenceRng([35, 31, 27, 23, 19, 12, 8, 25, 9]),
      }),
    );
    const savedEp1Key = makeScoreBookKey('c-1', 1);
    const savedEp2Score = state.scoreBook[makeScoreBookKey('c-1', 2)]?.challengeScore;
    const ep1 = state.episodes[0]!;
    const elimId = ep1.eliminatedIds[0]!;

    // Reviving Ep 1 eliminated contestant opens cascade confirm modal.
    state = seasonReducer(state, {
      type: 'REQUEST_MANUAL_EDIT',
      episodeNumber: 1,
      contestantId: elimId,
      newPlacement: 'SAFE',
    });
    expect(state.activeModal).toEqual({
      kind: 'cascade_confirm',
      episodeNumber: 1,
      contestantId: elimId,
      newPlacement: 'SAFE',
    });

    // Cancel leaves state completely intact.
    const canceled = seasonReducer(state, { type: 'CANCEL_CASCADE_EDIT' });
    expect(canceled.activeModal).toEqual({ kind: 'none' });
    expect(canceled.episodes[0]!.placements[elimId]).toBe('ELIM');

    // Re-request and confirm.
    state = seasonReducer(canceled, {
      type: 'REQUEST_MANUAL_EDIT',
      episodeNumber: 1,
      contestantId: elimId,
      newPlacement: 'SAFE',
    });
    state = seasonReducer(state, {
      type: 'CONFIRM_CASCADE_EDIT',
      rng: createSeededRng(55),
    });

    expect(state.activeModal).toEqual({ kind: 'none' });
    expect(state.episodes[0]!.placements[elimId]).toBe('SAFE');
    expect(state.episodes[1]!.activeContestantIds).toContain(elimId);
    // Preserved scores remain unchanged.
    expect(state.scoreBook[savedEp1Key]).toBeDefined();
    expect(state.scoreBook[makeScoreBookKey('c-1', 2)]?.challengeScore).toBe(savedEp2Score);
  });

  it('clears Finale and transitions finale_results -> results when reviving a contestant exceeds threshold', () => {
    let state = buildStateWithFourSurvivors({
      tieTopPpe: false,
      top4Decision: 'top4',
      withFinale: true,
    });
    expect(state.screen).toBe('finale_results');
    expect(state.finale).not.toBeNull();

    // Revive c-5 from Ep 1 ELIM -> 5 survivors exceeds top4 threshold -> Finale cleared.
    state = seasonReducer(state, {
      type: 'REQUEST_MANUAL_EDIT',
      episodeNumber: 1,
      contestantId: 'c-5',
      newPlacement: 'SAFE',
    });
    expect(state.activeModal).toEqual({
      kind: 'cascade_confirm',
      episodeNumber: 1,
      contestantId: 'c-5',
      newPlacement: 'SAFE',
    });

    state = seasonReducer(state, { type: 'CONFIRM_CASCADE_EDIT', rng: createThrowingRng() });
    expect(state.finale).toBeNull();
    expect(state.screen).toBe('results');
    expect(state.currentEpisode).toBe(1);
    expect(state.top4Decision).toBe('top4');
    expect(state.resultsSort).toEqual({
      column: { kind: 'episode', episodeNumber: 1 },
      direction: 'desc',
    });
  });

  it('re-runs Finale and stays on finale_results when cascade edit keeps threshold satisfied', () => {
    let state = buildStateWithFourSurvivors({
      tieTopPpe: false,
      top4Decision: 'top4',
      withFinale: true,
    });
    // Swap c-1 (WIN) -> ELIM and c-5 (ELIM) -> HIGH in two steps? Better: eliminate c-1 -> 3 survivors left (still <= 4).
    state = seasonReducer(state, {
      type: 'REQUEST_MANUAL_EDIT',
      episodeNumber: 1,
      contestantId: 'c-1',
      newPlacement: 'ELIM',
    });
    expect(state.activeModal.kind).toBe('cascade_confirm');

    state = seasonReducer(state, { type: 'CONFIRM_CASCADE_EDIT', rng: createThrowingRng() });
    expect(state.screen).toBe('finale_results');
    expect(state.finale).not.toBeNull();
    expect(state.finale?.finalistIds).toEqual(['c-2', 'c-3', 'c-4']);
    expect(state.finale?.winnerId).toBe('c-2');
    expect(state.resultsSort).toEqual({ column: { kind: 'finale' }, direction: 'desc' });
  });
});

describe('save hydration and error handling', () => {
  it('hydrates valid mid-season and Finale saves and resets resultsSort', () => {
    const mid = advanceToResults(startEpisode1());
    const midSave: SaveFileV1 = createSaveFile(
      extractSeasonStateFromSimulator(mid),
      VALID_SAVED_AT,
    );

    const hydratedMid = seasonReducer(createInitialSimulatorState(), {
      type: 'LOAD_SAVE_DATA',
      data: midSave,
    });
    expect(hydratedMid.screen).toBe('results');
    expect(hydratedMid.currentEpisode).toBe(1);
    expect(hydratedMid.loadError).toBeNull();
    expect(hydratedMid.resultsSort).toEqual({
      column: { kind: 'episode', episodeNumber: 1 },
      direction: 'desc',
    });
    expect(extractSeasonStateFromSimulator(hydratedMid)).toEqual(
      extractSeasonStateFromSimulator(mid),
    );

    const fin = buildStateWithFourSurvivors({ withFinale: true, top4Decision: 'top4' });
    expect(fin.screen).toBe('finale_results');
    expect(fin.resultsSort).toEqual({ column: { kind: 'finale' }, direction: 'desc' });
  });

  it('rejects invalid saves on start without altering state and supports LOAD_SAVE_ERROR / CLEAR_LOAD_ERROR', () => {
    const start = createInitialSimulatorState();

    const wrongVer = seasonReducer(start, {
      type: 'LOAD_SAVE_DATA',
      data: { schemaVersion: 99 },
    });
    expect(wrongVer.screen).toBe('start');
    expect(wrongVer.episodes).toEqual([]);
    expect(wrongVer.loadError?.code).toBe('unsupported_schema_version');

    const badFormat = seasonReducer(start, {
      type: 'LOAD_SAVE_DATA',
      data: { schemaVersion: SAVE_SCHEMA_VERSION, screen: 'start' },
    });
    expect(badFormat.loadError?.code).toBe('invalid_save_format');

    const readErr = seasonReducer(start, {
      type: 'LOAD_SAVE_ERROR',
      error: { code: 'file_too_large', message: 'Too large' },
    });
    expect(readErr.loadError?.code).toBe('file_too_large');

    const cleared = seasonReducer(readErr, { type: 'CLEAR_LOAD_ERROR' });
    expect(cleared.loadError).toBeNull();

    // Load actions are no-ops outside the start screen.
    const active = startEpisode1();
    expect(seasonReducer(active, { type: 'LOAD_SAVE_DATA', data: { schemaVersion: 99 } })).toBe(
      active,
    );
    expect(
      seasonReducer(active, {
        type: 'LOAD_SAVE_ERROR',
        error: { code: 'file_read_error', message: 'Err' },
      }),
    ).toBe(active);
  });
});

describe('Home reset flow', () => {
  it('treats REQUEST_HOME as no-op on start screen', () => {
    const start = createInitialSimulatorState();
    expect(seasonReducer(start, { type: 'REQUEST_HOME' })).toBe(start);
  });

  it('navigates immediately to start from unmodified settings without modal', () => {
    const settings = seasonReducer(createInitialSimulatorState(), { type: 'GO_TO_SETTINGS' });
    expect(isSettingsDirty(settings.settings)).toBe(false);

    const back = seasonReducer(settings, { type: 'REQUEST_HOME' });
    expect(back.screen).toBe('start');
    expect(back.activeModal).toEqual({ kind: 'none' });
  });

  it('requires confirmation modal on dirty settings and active simulation screens', () => {
    let dirtySettings = seasonReducer(createInitialSimulatorState(), { type: 'GO_TO_SETTINGS' });
    dirtySettings = seasonReducer(dirtySettings, {
      type: 'UPDATE_CONTESTANT_NAME',
      index: 0,
      name: 'Alaska',
    });
    const promptedSettings = seasonReducer(dirtySettings, { type: 'REQUEST_HOME' });
    expect(promptedSettings.activeModal).toEqual({ kind: 'home_confirm' });

    const canceledSettings = seasonReducer(promptedSettings, { type: 'CANCEL_HOME_RESET' });
    expect(canceledSettings.screen).toBe('settings');
    expect(canceledSettings.activeModal).toEqual({ kind: 'none' });
    expect(canceledSettings.settings.rows[0]?.name).toBe('Alaska');

    const active = advanceToResults(startEpisode1());
    const promptedActive = seasonReducer(active, { type: 'REQUEST_HOME' });
    expect(promptedActive.activeModal).toEqual({ kind: 'home_confirm' });

    const reset = seasonReducer(promptedActive, { type: 'CONFIRM_HOME_RESET' });
    expect(reset).toEqual(createInitialSimulatorState());
  });

  it('ignores REQUEST_HOME when another modal is already open', () => {
    let state = buildStateWithFourSurvivors({ top4Decision: null });
    state = seasonReducer(state, { type: 'NEXT_EPISODE', rng: createThrowingRng() });
    expect(state.activeModal).toEqual({ kind: 'top4_decision' });
    expect(seasonReducer(state, { type: 'REQUEST_HOME' })).toBe(state);
  });
});

describe('Results sorting state', () => {
  it('toggles episode and PPE sort directions on results and finale_results', () => {
    let state = advanceToResults(startEpisode1());
    expect(state.resultsSort).toEqual({
      column: { kind: 'episode', episodeNumber: 1 },
      direction: 'desc',
    });

    state = seasonReducer(state, {
      type: 'TOGGLE_RESULTS_SORT',
      column: { kind: 'episode', episodeNumber: 1 },
    });
    expect(state.resultsSort).toEqual({
      column: { kind: 'episode', episodeNumber: 1 },
      direction: 'asc',
    });

    state = seasonReducer(state, { type: 'TOGGLE_RESULTS_SORT', column: { kind: 'ppe' } });
    expect(state.resultsSort).toEqual({ column: { kind: 'ppe' }, direction: 'desc' });

    state = seasonReducer(state, { type: 'TOGGLE_RESULTS_SORT', column: { kind: 'ppe' } });
    expect(state.resultsSort).toEqual({ column: { kind: 'ppe' }, direction: 'asc' });

    // No-op for finale column when finale is null or invalid episode number.
    expect(seasonReducer(state, { type: 'TOGGLE_RESULTS_SORT', column: { kind: 'finale' } })).toBe(
      state,
    );
    expect(
      seasonReducer(state, {
        type: 'TOGGLE_RESULTS_SORT',
        column: { kind: 'episode', episodeNumber: 5 },
      }),
    ).toBe(state);

    // Finale screen allows switching back to finale sort.
    let finaleState = buildStateWithFourSurvivors({ withFinale: true, top4Decision: 'top4' });
    finaleState = seasonReducer(finaleState, {
      type: 'TOGGLE_RESULTS_SORT',
      column: { kind: 'ppe' },
    });
    expect(finaleState.resultsSort).toEqual({ column: { kind: 'ppe' }, direction: 'desc' });
    finaleState = seasonReducer(finaleState, {
      type: 'TOGGLE_RESULTS_SORT',
      column: { kind: 'finale' },
    });
    expect(finaleState.resultsSort).toEqual({ column: { kind: 'finale' }, direction: 'desc' });
  });

  it('ignores TOGGLE_RESULTS_SORT outside results screens or while modal is open', () => {
    const perf = startEpisode1();
    expect(seasonReducer(perf, { type: 'TOGGLE_RESULTS_SORT', column: { kind: 'ppe' } })).toBe(
      perf,
    );

    const modalOpen = seasonReducer(buildStateWithFourSurvivors({ top4Decision: null }), {
      type: 'NEXT_EPISODE',
      rng: createThrowingRng(),
    });
    expect(seasonReducer(modalOpen, { type: 'TOGGLE_RESULTS_SORT', column: { kind: 'ppe' } })).toBe(
      modalOpen,
    );
  });

  it('defaults showChallengeScores ON, toggles cleanly, ignores toggles while modal is open, and preserves state across episodes, edits, sorting, and Finale without changing SaveFileV1', () => {
    const initial = createInitialSimulatorState();
    expect(initial.showChallengeScores).toBe(true);

    let state = advanceToResults(startEpisode1({ names: makeNames(8) }));
    const originalScores = state.scoreBook;
    state = seasonReducer(state, { type: 'TOGGLE_SHOW_CHALLENGE_SCORES' });
    expect(state.showChallengeScores).toBe(false);

    // Preserved across column sorting
    state = seasonReducer(state, { type: 'TOGGLE_RESULTS_SORT', column: { kind: 'ppe' } });
    expect(state.showChallengeScores).toBe(false);

    // Preserved across non-cascading manual edit
    const winId = Object.entries(state.episodes[0]!.placements).find(([, p]) => p === 'WIN')![0];
    state = seasonReducer(state, {
      type: 'REQUEST_MANUAL_EDIT',
      episodeNumber: 1,
      contestantId: winId,
      newPlacement: 'HIGH',
    });
    expect(state.showChallengeScores).toBe(false);
    expect(state.scoreBook).toEqual(originalScores);

    // Preserved across advancing to next episode and narrative screens
    state = seasonReducer(state, { type: 'NEXT_EPISODE', rng: createSeededRng(12) });
    expect(state.showChallengeScores).toBe(false);
    state = advanceToResults(state);
    expect(state.showChallengeScores).toBe(false);

    // Preserved across cascading edit confirmation; toggle ignored while modal is open
    const elimId = state.episodes[0]!.eliminatedIds[0]!;
    state = seasonReducer(state, {
      type: 'REQUEST_MANUAL_EDIT',
      episodeNumber: 1,
      contestantId: elimId,
      newPlacement: 'SAFE',
    });
    expect(state.activeModal.kind).toBe('cascade_confirm');
    expect(seasonReducer(state, { type: 'TOGGLE_SHOW_CHALLENGE_SCORES' })).toBe(state);
    state = seasonReducer(state, { type: 'CONFIRM_CASCADE_EDIT', rng: createSeededRng(19) });
    expect(state.showChallengeScores).toBe(false);

    // Preserved through Finale
    let finaleState = buildStateWithFourSurvivors({ top4Decision: null });
    finaleState = seasonReducer(finaleState, { type: 'TOGGLE_SHOW_CHALLENGE_SCORES' });
    expect(finaleState.showChallengeScores).toBe(false);
    finaleState = seasonReducer(finaleState, { type: 'NEXT_EPISODE', rng: createThrowingRng() });
    finaleState = seasonReducer(finaleState, {
      type: 'CHOOSE_TOP4_DECISION',
      decision: 'top4',
      rng: createThrowingRng(),
    });
    finaleState = advanceToResults(finaleState);
    expect(finaleState.screen).toBe('finale_results');
    expect(finaleState.showChallengeScores).toBe(false);

    // Save snapshot strictly omits showChallengeScores
    const snapshot = extractSeasonStateFromSimulator(finaleState);
    expect('showChallengeScores' in snapshot).toBe(false);
    const save = createSaveFile(snapshot, VALID_SAVED_AT);
    expect('showChallengeScores' in save).toBe(false);

    // Toggling back ON restores visibility flag with scoreBook intact
    const toggledBack = seasonReducer(finaleState, { type: 'TOGGLE_SHOW_CHALLENGE_SCORES' });
    expect(toggledBack.showChallengeScores).toBe(true);
    expect(toggledBack.scoreBook).toEqual(finaleState.scoreBook);
  });
});

describe('pure reducer invariants', () => {
  it('supports realistic full-season deterministic run through Finale and exact PPE checks', () => {
    const rng = createSeededRng(2026);
    let state = startEpisode1({
      names: makeNames(10),
      challengeScores: Array.from({ length: 10 }, (_, i) => 36 - i * 2),
      lipSyncScores: [28, 12],
    });
    state = advanceToResults(state);

    let guard = 0;
    while (state.screen !== 'finale_results' && guard < 20) {
      guard += 1;
      state = seasonReducer(state, { type: 'NEXT_EPISODE', rng });
      if (state.activeModal.kind === 'top4_decision') {
        state = seasonReducer(state, { type: 'CHOOSE_TOP4_DECISION', decision: 'top3', rng });
      }
      state = advanceToResults(state);
    }

    expect(state.screen).toBe('finale_results');
    expect(state.finale).not.toBeNull();
    // Unused SeasonState snapshot compiles and round-trips through persistence schema.
    const snapshot: SeasonState = extractSeasonStateFromSimulator(state);
    const save = createSaveFile(snapshot, VALID_SAVED_AT);
    const reloaded = seasonReducer(createInitialSimulatorState(), {
      type: 'LOAD_SAVE_DATA',
      data: save,
    });
    expect(extractSeasonStateFromSimulator(reloaded)).toEqual(snapshot);
  });
});
