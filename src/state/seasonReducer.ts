import {
  applyManualPlacementEdit,
  getActiveContestantIdsAfterEpisode,
  getDefaultResultsSort,
  requiresCascadeConfirmation,
  runCompetitiveEpisode,
  runFinale,
  shouldPromptTop4,
  shouldTriggerFinale,
  toggleResultsSort,
  validateManualPlacementEdit,
  type Contestant,
  type ManualEditErrorReason,
  type Placement,
  type ResultsSortColumn,
  type ResultsSortState,
  type Rng,
  type SeasonState,
  type Top4Decision,
} from '../engine';
import {
  MAX_CONTESTANT_NAME_LENGTH,
  MAX_CONTESTANTS,
  MIN_CONTESTANTS,
  isValidPhotoDataUrl,
  validateSaveData,
  type PersistenceError,
} from '../persistence';

/** Default contestant count shown on the Settings screen (`SPEC.md` 2.2). */
export const DEFAULT_CONTESTANT_COUNT = 14;

/** Draft contestant row stored inside Settings state before simulation starts. */
export interface SettingsDraftRow {
  name: string;
  photoDataUrl?: string;
}

/** Machine-readable validation error codes for Settings rows. */
export type SettingsRowErrorCode = 'required' | 'too_long' | 'duplicate' | 'invalid_photo';

/** Inline validation error attached to a visible Settings row. */
export interface SettingsRowError {
  index: number;
  code: SettingsRowErrorCode;
  message: string;
}

/** Draft cast configuration managed on the Settings screen. */
export interface SettingsDraftState {
  contestantCount: number;
  rows: SettingsDraftRow[];
  validationErrors: SettingsRowError[];
}

/** Discriminated modal union guaranteeing at most one modal is open at any time. */
export type ActiveModal =
  | { kind: 'none' }
  | { kind: 'home_confirm' }
  | { kind: 'top4_decision' }
  | {
      kind: 'cascade_confirm';
      episodeNumber: number;
      contestantId: string;
      newPlacement: Placement;
    };

/** Complete pure state managed by `seasonReducer`. */
export interface SimulatorState extends SeasonState {
  settings: SettingsDraftState;
  activeModal: ActiveModal;
  resultsSort: ResultsSortState;
  showChallengeScores: boolean;
  loadError: PersistenceError | null;
  manualEditError: ManualEditErrorReason | null;
}

/** Actions dispatched to `seasonReducer`. Non-deterministic RNGs are passed via payload. */
export type SeasonAction =
  | { type: 'GO_TO_SETTINGS' }
  | { type: 'SET_CONTESTANT_COUNT'; count: number }
  | { type: 'UPDATE_CONTESTANT_NAME'; index: number; name: string }
  | { type: 'SET_CONTESTANT_PHOTO'; index: number; dataUrl: string }
  | { type: 'REMOVE_CONTESTANT_PHOTO'; index: number }
  | { type: 'START_SIMULATION'; rng: Rng }
  | { type: 'ADVANCE_SCREEN' }
  | { type: 'NEXT_EPISODE'; rng: Rng }
  | { type: 'CHOOSE_TOP4_DECISION'; decision: Top4Decision; rng: Rng }
  | { type: 'CANCEL_TOP4_DECISION' }
  | {
      type: 'REQUEST_MANUAL_EDIT';
      episodeNumber: number;
      contestantId: string;
      newPlacement: Placement;
    }
  | { type: 'CONFIRM_CASCADE_EDIT'; rng: Rng }
  | { type: 'CANCEL_CASCADE_EDIT' }
  | { type: 'CLEAR_MANUAL_EDIT_ERROR' }
  | { type: 'TOGGLE_RESULTS_SORT'; column: ResultsSortColumn }
  | { type: 'TOGGLE_SHOW_CHALLENGE_SCORES' }
  | { type: 'LOAD_SAVE_DATA'; data: unknown }
  | { type: 'LOAD_SAVE_ERROR'; error: PersistenceError }
  | { type: 'CLEAR_LOAD_ERROR' }
  | { type: 'REQUEST_HOME' }
  | { type: 'CONFIRM_HOME_RESET' }
  | { type: 'CANCEL_HOME_RESET' };

const NEVER_CALLED_RNG: Rng = {
  nextInt() {
    throw new Error('Unexpected RNG call during non-cascading manual placement edit.');
  },
};

function createEmptyRows(count: number): SettingsDraftRow[] {
  return Array.from({ length: count }, () => ({ name: '' }));
}

function getLatestEpisode(state: SimulatorState) {
  return state.episodes[state.episodes.length - 1];
}

function getCurrentSurvivors(state: SimulatorState): string[] {
  const latest = getLatestEpisode(state);
  return latest ? getActiveContestantIdsAfterEpisode(latest) : [];
}

function isResultsScreen(screen: SimulatorState['screen']): boolean {
  return screen === 'results' || screen === 'finale_results';
}

/** Trim leading/trailing whitespace and collapse consecutive internal spaces. */
export function normalizeContestantNameInput(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

/** Create the blank default Settings draft (`14` empty rows). */
export function createInitialSettingsDraft(): SettingsDraftState {
  return {
    contestantCount: DEFAULT_CONTESTANT_COUNT,
    rows: createEmptyRows(DEFAULT_CONTESTANT_COUNT),
    validationErrors: [],
  };
}

/** Create the initial application state on the Starting Page. */
export function createInitialSimulatorState(): SimulatorState {
  return {
    screen: 'start',
    currentEpisode: 0,
    contestants: [],
    scoreBook: {},
    episodes: [],
    top4Decision: null,
    finale: null,
    settings: createInitialSettingsDraft(),
    activeModal: { kind: 'none' },
    resultsSort: getDefaultResultsSort(0, false),
    showChallengeScores: true,
    loadError: null,
    manualEditError: null,
  };
}

/**
 * Return true when Settings differs from the blank default (`14` empty rows).
 * Hidden trailing rows retained after decrementing `contestantCount` do not mark Settings dirty.
 */
export function isSettingsDirty(settings: SettingsDraftState): boolean {
  if (settings.contestantCount !== DEFAULT_CONTESTANT_COUNT) {
    return true;
  }
  const activeRows = settings.rows.slice(0, settings.contestantCount);
  return activeRows.some((row) => row.name.trim().length > 0 || row.photoDataUrl !== undefined);
}

/** Validate the active `0..contestantCount - 1` Settings rows per `SPEC.md` 2.2. */
export function validateSettingsDraft(settings: SettingsDraftState): SettingsRowError[] {
  const errors: SettingsRowError[] = [];
  const activeRows = settings.rows.slice(0, settings.contestantCount);
  const indicesByLowerName = new Map<string, number[]>();

  activeRows.forEach((row, index) => {
    const normalized = normalizeContestantNameInput(row.name);
    if (normalized.length === 0) {
      errors.push({
        index,
        code: 'required',
        message: 'Name is required.',
      });
    } else if (normalized.length > MAX_CONTESTANT_NAME_LENGTH) {
      errors.push({
        index,
        code: 'too_long',
        message: `Name must be at most ${MAX_CONTESTANT_NAME_LENGTH} characters.`,
      });
    } else {
      const lower = normalized.toLowerCase();
      const existing = indicesByLowerName.get(lower);
      if (existing) {
        existing.push(index);
      } else {
        indicesByLowerName.set(lower, [index]);
      }
    }

    if (row.photoDataUrl !== undefined && !isValidPhotoDataUrl(row.photoDataUrl)) {
      errors.push({
        index,
        code: 'invalid_photo',
        message: 'Photo must be a valid JPEG, PNG, or WebP image.',
      });
    }
  });

  for (const duplicateIndices of indicesByLowerName.values()) {
    if (duplicateIndices.length < 2) continue;
    for (const index of duplicateIndices) {
      errors.push({
        index,
        code: 'duplicate',
        message: 'Contestant names must be unique.',
      });
    }
  }

  return errors.sort((a, b) => a.index - b.index);
}

/** Extract the pure `SeasonState` snapshot suitable for `src/persistence/` serialization. */
export function extractSeasonStateFromSimulator(state: SimulatorState): SeasonState {
  return {
    screen: state.screen,
    currentEpisode: state.currentEpisode,
    contestants: state.contestants,
    scoreBook: state.scoreBook,
    episodes: state.episodes,
    top4Decision: state.top4Decision,
    finale: state.finale,
  };
}

function handleStartSimulation(state: SimulatorState, rng: Rng): SimulatorState {
  if (state.screen !== 'settings' || state.activeModal.kind !== 'none') {
    return state;
  }

  const errors = validateSettingsDraft(state.settings);
  if (errors.length > 0) {
    return {
      ...state,
      settings: {
        ...state.settings,
        validationErrors: errors,
      },
    };
  }

  const contestants: Contestant[] = state.settings.rows
    .slice(0, state.settings.contestantCount)
    .map((row, index) => {
      const name = normalizeContestantNameInput(row.name);
      if (row.photoDataUrl !== undefined) {
        return {
          id: `c-${index + 1}`,
          order: index,
          name,
          photoDataUrl: row.photoDataUrl,
        };
      }
      return {
        id: `c-${index + 1}`,
        order: index,
        name,
      };
    });

  const episodeResult = runCompetitiveEpisode({
    episodeNumber: 1,
    contestants,
    activeContestantIds: contestants.map((contestant) => contestant.id),
    priorEpisodes: [],
    scoreBook: {},
    rng,
  });

  return {
    ...state,
    screen: 'performance',
    currentEpisode: 1,
    contestants,
    scoreBook: episodeResult.scoreBook,
    episodes: [episodeResult.episode],
    top4Decision: null,
    finale: null,
    settings: {
      ...state.settings,
      validationErrors: [],
    },
    activeModal: { kind: 'none' },
    resultsSort: getDefaultResultsSort(1, false),
    loadError: null,
    manualEditError: null,
  };
}

function handleAdvanceScreen(state: SimulatorState): SimulatorState {
  if (state.activeModal.kind !== 'none') {
    return state;
  }

  switch (state.screen) {
    case 'performance': {
      const latest = getLatestEpisode(state);
      const hasSafe =
        latest !== undefined &&
        latest.activeContestantIds.some((id) => latest.placements[id] === 'SAFE');
      return { ...state, screen: hasSafe ? 'safe' : 'critiques' };
    }
    case 'safe':
      return { ...state, screen: 'critiques' };
    case 'critiques':
      return { ...state, screen: 'lipsync' };
    case 'lipsync':
      return {
        ...state,
        screen: 'results',
        resultsSort: getDefaultResultsSort(state.currentEpisode, false),
      };
    case 'finale_finalists':
      if (!state.finale) return state;
      return {
        ...state,
        screen: state.finale.hadFinalLipSync ? 'finale_lipsync' : 'finale_crowning',
      };
    case 'finale_lipsync':
      return { ...state, screen: 'finale_crowning' };
    case 'finale_crowning':
      return {
        ...state,
        screen: 'finale_results',
        resultsSort: getDefaultResultsSort(state.currentEpisode, true),
      };
    default:
      return state;
  }
}

function runNextEpisodeOrFinale(
  state: SimulatorState,
  activeIds: string[],
  top4Decision: Top4Decision | null,
  rng: Rng,
): SimulatorState {
  if (shouldTriggerFinale(activeIds.length, top4Decision)) {
    const finale = runFinale({
      contestants: state.contestants,
      finalistIds: activeIds,
      episodes: state.episodes,
      rng,
    });
    return {
      ...state,
      screen: 'finale_finalists',
      top4Decision,
      finale,
      activeModal: { kind: 'none' },
      manualEditError: null,
    };
  }

  const nextEpisodeNumber = state.episodes.length + 1;
  const episodeResult = runCompetitiveEpisode({
    episodeNumber: nextEpisodeNumber,
    contestants: state.contestants,
    activeContestantIds: activeIds,
    priorEpisodes: state.episodes,
    scoreBook: state.scoreBook,
    rng,
  });

  return {
    ...state,
    screen: 'performance',
    currentEpisode: nextEpisodeNumber,
    scoreBook: episodeResult.scoreBook,
    episodes: [...state.episodes, episodeResult.episode],
    top4Decision,
    finale: null,
    activeModal: { kind: 'none' },
    resultsSort: getDefaultResultsSort(nextEpisodeNumber, false),
    manualEditError: null,
  };
}

function handleNextEpisode(state: SimulatorState, rng: Rng): SimulatorState {
  if (
    state.screen !== 'results' ||
    state.activeModal.kind !== 'none' ||
    state.finale !== null ||
    state.episodes.length === 0
  ) {
    return state;
  }

  const activeIds = getCurrentSurvivors(state);
  if (shouldPromptTop4(activeIds.length, state.top4Decision)) {
    return {
      ...state,
      activeModal: { kind: 'top4_decision' },
    };
  }

  return runNextEpisodeOrFinale(state, activeIds, state.top4Decision, rng);
}

function handleChooseTop4Decision(
  state: SimulatorState,
  decision: Top4Decision,
  rng: Rng,
): SimulatorState {
  if (
    state.activeModal.kind !== 'top4_decision' ||
    state.screen !== 'results' ||
    state.top4Decision !== null ||
    state.finale !== null
  ) {
    return state;
  }

  const activeIds = getCurrentSurvivors(state);
  if (activeIds.length !== 4) {
    return state;
  }

  return runNextEpisodeOrFinale(state, activeIds, decision, rng);
}

function handleRequestManualEdit(
  state: SimulatorState,
  episodeNumber: number,
  contestantId: string,
  newPlacement: Placement,
): SimulatorState {
  if (!isResultsScreen(state.screen) || state.activeModal.kind !== 'none') {
    return state;
  }

  const validation = validateManualPlacementEdit({
    episodes: state.episodes,
    episodeNumber,
    contestantId,
    newPlacement,
  });
  if (!validation.valid) {
    return {
      ...state,
      manualEditError: validation.reason,
    };
  }

  const needsCascade = requiresCascadeConfirmation({
    episodes: state.episodes,
    finale: state.finale,
    episodeNumber,
    contestantId,
    newPlacement,
  });
  if (needsCascade) {
    return {
      ...state,
      manualEditError: null,
      activeModal: {
        kind: 'cascade_confirm',
        episodeNumber,
        contestantId,
        newPlacement,
      },
    };
  }

  const editResult = applyManualPlacementEdit({
    contestants: state.contestants,
    episodes: state.episodes,
    scoreBook: state.scoreBook,
    top4Decision: state.top4Decision,
    finale: state.finale,
    episodeNumber,
    contestantId,
    newPlacement,
    rng: NEVER_CALLED_RNG,
  });
  if (!editResult.ok) {
    return {
      ...state,
      manualEditError: editResult.reason,
    };
  }

  return {
    ...state,
    episodes: editResult.episodes,
    scoreBook: editResult.scoreBook,
    top4Decision: editResult.top4Decision,
    finale: editResult.finale,
    manualEditError: null,
  };
}

function handleConfirmCascadeEdit(state: SimulatorState, rng: Rng): SimulatorState {
  if (state.activeModal.kind !== 'cascade_confirm') {
    return state;
  }

  const { episodeNumber, contestantId, newPlacement } = state.activeModal;
  const editResult = applyManualPlacementEdit({
    contestants: state.contestants,
    episodes: state.episodes,
    scoreBook: state.scoreBook,
    top4Decision: state.top4Decision,
    finale: state.finale,
    episodeNumber,
    contestantId,
    newPlacement,
    rng,
  });

  if (!editResult.ok) {
    return {
      ...state,
      activeModal: { kind: 'none' },
      manualEditError: editResult.reason,
    };
  }

  const nextHasFinale = editResult.finale !== null;
  const prevHasFinale = state.finale !== null;
  const nextEpisodeCount = editResult.episodes.length;
  const sortNeedsReset =
    nextEpisodeCount !== state.episodes.length || nextHasFinale !== prevHasFinale;

  return {
    ...state,
    screen: nextHasFinale ? 'finale_results' : 'results',
    currentEpisode: nextEpisodeCount,
    episodes: editResult.episodes,
    scoreBook: editResult.scoreBook,
    top4Decision: editResult.top4Decision,
    finale: editResult.finale,
    activeModal: { kind: 'none' },
    resultsSort: sortNeedsReset
      ? getDefaultResultsSort(nextEpisodeCount, nextHasFinale)
      : state.resultsSort,
    manualEditError: null,
  };
}

function handleLoadSaveData(state: SimulatorState, data: unknown): SimulatorState {
  if (state.screen !== 'start' || state.activeModal.kind !== 'none') {
    return state;
  }

  const validation = validateSaveData(data);
  if (!validation.ok) {
    return {
      ...state,
      loadError: validation.error,
    };
  }

  const loaded = validation.state;
  return {
    ...state,
    ...loaded,
    activeModal: { kind: 'none' },
    resultsSort: getDefaultResultsSort(loaded.currentEpisode, loaded.finale !== null),
    loadError: null,
    manualEditError: null,
  };
}

function handleRequestHome(state: SimulatorState): SimulatorState {
  if (state.screen === 'start' || state.activeModal.kind !== 'none') {
    return state;
  }

  if (state.screen === 'settings' && !isSettingsDirty(state.settings)) {
    return createInitialSimulatorState();
  }

  return {
    ...state,
    activeModal: { kind: 'home_confirm' },
  };
}

/**
 * Pure state machine for the RuPaul's Drag Race Simulator.
 * Contains zero `Math.random`, `Date.now`, `localStorage`, React, or DOM side effects.
 */
export function seasonReducer(state: SimulatorState, action: SeasonAction): SimulatorState {
  switch (action.type) {
    case 'GO_TO_SETTINGS':
      if (state.screen !== 'start' || state.activeModal.kind !== 'none') {
        return state;
      }
      return {
        ...state,
        screen: 'settings',
        loadError: null,
      };

    case 'SET_CONTESTANT_COUNT': {
      if (state.screen !== 'settings' || !Number.isFinite(action.count)) {
        return state;
      }
      const clamped = Math.min(
        MAX_CONTESTANTS,
        Math.max(MIN_CONTESTANTS, Math.trunc(action.count)),
      );
      const rows =
        clamped > state.settings.rows.length
          ? [...state.settings.rows, ...createEmptyRows(clamped - state.settings.rows.length)]
          : state.settings.rows;
      return {
        ...state,
        settings: {
          ...state.settings,
          contestantCount: clamped,
          rows,
          validationErrors: state.settings.validationErrors.filter(
            (error) => error.index < clamped,
          ),
        },
      };
    }

    case 'UPDATE_CONTESTANT_NAME': {
      if (
        state.screen !== 'settings' ||
        action.index < 0 ||
        action.index >= state.settings.rows.length
      ) {
        return state;
      }
      const rows = state.settings.rows.map((row, idx) =>
        idx === action.index ? { ...row, name: action.name } : row,
      );
      return {
        ...state,
        settings: {
          ...state.settings,
          rows,
          validationErrors: state.settings.validationErrors.filter(
            (error) => error.index !== action.index && error.code !== 'duplicate',
          ),
        },
      };
    }

    case 'SET_CONTESTANT_PHOTO': {
      if (
        state.screen !== 'settings' ||
        action.index < 0 ||
        action.index >= state.settings.rows.length
      ) {
        return state;
      }
      const remainingErrors = state.settings.validationErrors.filter(
        (error) => !(error.index === action.index && error.code === 'invalid_photo'),
      );
      if (!isValidPhotoDataUrl(action.dataUrl)) {
        return {
          ...state,
          settings: {
            ...state.settings,
            validationErrors: [
              ...remainingErrors,
              {
                index: action.index,
                code: 'invalid_photo',
                message: 'Photo must be a valid JPEG, PNG, or WebP image.',
              },
            ],
          },
        };
      }
      const rows = state.settings.rows.map((row, idx) =>
        idx === action.index ? { ...row, photoDataUrl: action.dataUrl } : row,
      );
      return {
        ...state,
        settings: {
          ...state.settings,
          rows,
          validationErrors: remainingErrors,
        },
      };
    }

    case 'REMOVE_CONTESTANT_PHOTO': {
      if (
        state.screen !== 'settings' ||
        action.index < 0 ||
        action.index >= state.settings.rows.length
      ) {
        return state;
      }
      const rows = state.settings.rows.map((row, idx) =>
        idx === action.index ? { name: row.name } : row,
      );
      return {
        ...state,
        settings: {
          ...state.settings,
          rows,
          validationErrors: state.settings.validationErrors.filter(
            (error) => !(error.index === action.index && error.code === 'invalid_photo'),
          ),
        },
      };
    }

    case 'START_SIMULATION':
      return handleStartSimulation(state, action.rng);

    case 'ADVANCE_SCREEN':
      return handleAdvanceScreen(state);

    case 'NEXT_EPISODE':
      return handleNextEpisode(state, action.rng);

    case 'CHOOSE_TOP4_DECISION':
      return handleChooseTop4Decision(state, action.decision, action.rng);

    case 'CANCEL_TOP4_DECISION':
      if (state.activeModal.kind !== 'top4_decision') {
        return state;
      }
      return { ...state, activeModal: { kind: 'none' } };

    case 'REQUEST_MANUAL_EDIT':
      return handleRequestManualEdit(
        state,
        action.episodeNumber,
        action.contestantId,
        action.newPlacement,
      );

    case 'CONFIRM_CASCADE_EDIT':
      return handleConfirmCascadeEdit(state, action.rng);

    case 'CANCEL_CASCADE_EDIT':
      if (state.activeModal.kind !== 'cascade_confirm') {
        return state;
      }
      return { ...state, activeModal: { kind: 'none' } };

    case 'CLEAR_MANUAL_EDIT_ERROR':
      return state.manualEditError === null ? state : { ...state, manualEditError: null };

    case 'TOGGLE_RESULTS_SORT': {
      if (!isResultsScreen(state.screen) || state.activeModal.kind !== 'none') {
        return state;
      }
      const { column } = action;
      if (column.kind === 'finale' && state.finale === null) {
        return state;
      }
      if (
        column.kind === 'episode' &&
        !state.episodes.some((ep) => ep.episodeNumber === column.episodeNumber)
      ) {
        return state;
      }
      return {
        ...state,
        resultsSort: toggleResultsSort(state.resultsSort, column),
      };
    }

    case 'TOGGLE_SHOW_CHALLENGE_SCORES':
      if (state.activeModal.kind !== 'none') {
        return state;
      }
      return {
        ...state,
        showChallengeScores: !state.showChallengeScores,
      };

    case 'LOAD_SAVE_DATA':
      return handleLoadSaveData(state, action.data);

    case 'LOAD_SAVE_ERROR':
      if (state.screen !== 'start' || state.activeModal.kind !== 'none') {
        return state;
      }
      return { ...state, loadError: action.error };

    case 'CLEAR_LOAD_ERROR':
      return state.loadError === null ? state : { ...state, loadError: null };

    case 'REQUEST_HOME':
      return handleRequestHome(state);

    case 'CONFIRM_HOME_RESET':
      if (state.activeModal.kind !== 'home_confirm') {
        return state;
      }
      return createInitialSimulatorState();

    case 'CANCEL_HOME_RESET':
      if (state.activeModal.kind !== 'home_confirm') {
        return state;
      }
      return { ...state, activeModal: { kind: 'none' } };
  }
}
