import { useCallback, useMemo, useReducer, useState } from 'react';
import {
  createRngFromFloatSource,
  type Placement,
  type ResultsSortColumn,
  type Rng,
  type SeasonState,
  type Top4Decision,
} from '../engine';
import {
  buildSaveFilename as defaultBuildSaveFilename,
  downloadSaveFile as defaultDownloadSaveFile,
  processContestantPhoto as defaultProcessContestantPhoto,
  readSaveFile as defaultReadSaveFile,
  serializeSeasonState as defaultSerializeSeasonState,
  type ImageProcessingError,
  type ProcessPhotoResult,
  type SaveValidationResult,
} from '../persistence';
import {
  createInitialSimulatorState,
  extractSeasonStateFromSimulator,
  isSettingsDirty as checkSettingsDirty,
  seasonReducer,
  type SimulatorState,
} from './seasonReducer';

/** Default filename used when exporting the Final Results Table as PNG. */
export const FINAL_RESULTS_PNG_FILENAME = 'drag-race-simulator-final-results.png';

/** Isolated adapter signature for capturing the full unclipped Final Results Table as PNG. */
export type TablePngExporter = (element: HTMLElement, filename: string) => Promise<void>;

/** Optional injectable dependencies for deterministic testing and Phase 4 adapter wiring. */
export interface UseSeasonSimulatorDeps {
  rng?: Rng;
  readSaveFile?: (file: File) => Promise<SaveValidationResult>;
  serializeSeasonState?: (state: SeasonState, savedAt?: string) => string;
  downloadSaveFile?: (json: string, filename: string) => void;
  buildSaveFilename?: (state: SeasonState) => string;
  processContestantPhoto?: (file: File) => Promise<ProcessPhotoResult>;
  exportTablePng?: TablePngExporter;
  getSavedAt?: () => string;
}

/** Public API returned by `useSeasonSimulator`. */
export interface UseSeasonSimulatorReturn {
  state: SimulatorState;
  isSettingsDirty: boolean;
  saveError: string | null;
  exportError: string | null;
  photoErrors: Record<number, ImageProcessingError>;
  isLoadingSave: boolean;
  isExportingPng: boolean;
  goToSettings: () => void;
  setContestantCount: (count: number) => void;
  updateContestantName: (index: number, name: string) => void;
  uploadContestantPhoto: (index: number, file: File) => Promise<boolean>;
  removeContestantPhoto: (index: number) => void;
  clearPhotoError: (index: number) => void;
  startSimulation: () => void;
  advanceScreen: () => void;
  nextEpisode: () => void;
  chooseTop4Decision: (decision: Top4Decision) => void;
  cancelTop4Decision: () => void;
  requestManualEdit: (episodeNumber: number, contestantId: string, newPlacement: Placement) => void;
  confirmCascadeEdit: () => void;
  cancelCascadeEdit: () => void;
  clearManualEditError: () => void;
  toggleResultsSort: (column: ResultsSortColumn) => void;
  toggleShowChallengeScores: () => void;
  saveSimulation: () => boolean;
  clearSaveError: () => void;
  loadSimulationFile: (file: File) => Promise<boolean>;
  clearLoadError: () => void;
  exportResultsPng: (element: HTMLElement | null) => Promise<boolean>;
  clearExportError: () => void;
  requestHome: () => void;
  confirmHomeReset: () => void;
  cancelHomeReset: () => void;
}

const DEFAULT_PRODUCTION_RNG: Rng = createRngFromFloatSource(() => Math.random());

const defaultExportTablePng: TablePngExporter = () =>
  Promise.reject(new Error('PNG export adapter is not configured.'));

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.length > 0 ? error.message : fallback;
}

function omitPhotoError(
  current: Record<number, ImageProcessingError>,
  index: number,
): Record<number, ImageProcessingError> {
  if (!(index in current)) {
    return current;
  }
  const next = { ...current };
  delete next[index];
  return next;
}

/**
 * Thin React orchestration hook wiring the pure `seasonReducer` to production RNG,
 * `src/persistence/` save/load and photo compression helpers, and the PNG export adapter.
 */
export function useSeasonSimulator(deps?: UseSeasonSimulatorDeps): UseSeasonSimulatorReturn {
  const [state, dispatch] = useReducer(seasonReducer, undefined, createInitialSimulatorState);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [photoErrors, setPhotoErrors] = useState<Record<number, ImageProcessingError>>({});
  const [isLoadingSave, setIsLoadingSave] = useState(false);
  const [isExportingPng, setIsExportingPng] = useState(false);

  const rng = deps?.rng ?? DEFAULT_PRODUCTION_RNG;
  const readSaveFile = deps?.readSaveFile ?? defaultReadSaveFile;
  const serializeSeasonState = deps?.serializeSeasonState ?? defaultSerializeSeasonState;
  const downloadSaveFile = deps?.downloadSaveFile ?? defaultDownloadSaveFile;
  const buildSaveFilename = deps?.buildSaveFilename ?? defaultBuildSaveFilename;
  const processContestantPhoto = deps?.processContestantPhoto ?? defaultProcessContestantPhoto;
  const exportTablePng = deps?.exportTablePng ?? defaultExportTablePng;
  const getSavedAt = deps?.getSavedAt;

  const isSettingsDirty = useMemo(() => checkSettingsDirty(state.settings), [state.settings]);

  const goToSettings = useCallback(() => {
    setSaveError(null);
    setExportError(null);
    dispatch({ type: 'GO_TO_SETTINGS' });
  }, []);

  const setContestantCount = useCallback((count: number) => {
    dispatch({ type: 'SET_CONTESTANT_COUNT', count });
  }, []);

  const updateContestantName = useCallback((index: number, name: string) => {
    dispatch({ type: 'UPDATE_CONTESTANT_NAME', index, name });
  }, []);

  const clearPhotoError = useCallback((index: number) => {
    setPhotoErrors((current) => omitPhotoError(current, index));
  }, []);

  const removeContestantPhoto = useCallback((index: number) => {
    setPhotoErrors((current) => omitPhotoError(current, index));
    dispatch({ type: 'REMOVE_CONTESTANT_PHOTO', index });
  }, []);

  const uploadContestantPhoto = useCallback(
    async (index: number, file: File): Promise<boolean> => {
      let result: ProcessPhotoResult;
      try {
        result = await processContestantPhoto(file);
      } catch {
        setPhotoErrors((current) => ({
          ...current,
          [index]: {
            code: 'image_decode_failed',
            message: 'Could not read the selected image file. Please try another photo.',
          },
        }));
        return false;
      }

      if (!result.ok) {
        setPhotoErrors((current) => ({ ...current, [index]: result.error }));
        return false;
      }

      setPhotoErrors((current) => omitPhotoError(current, index));
      dispatch({ type: 'SET_CONTESTANT_PHOTO', index, dataUrl: result.dataUrl });
      return true;
    },
    [processContestantPhoto],
  );

  const startSimulation = useCallback(() => {
    setPhotoErrors({});
    setSaveError(null);
    setExportError(null);
    dispatch({ type: 'START_SIMULATION', rng });
  }, [rng]);

  const advanceScreen = useCallback(() => {
    dispatch({ type: 'ADVANCE_SCREEN' });
  }, []);

  const nextEpisode = useCallback(() => {
    dispatch({ type: 'NEXT_EPISODE', rng });
  }, [rng]);

  const chooseTop4Decision = useCallback(
    (decision: Top4Decision) => {
      dispatch({ type: 'CHOOSE_TOP4_DECISION', decision, rng });
    },
    [rng],
  );

  const cancelTop4Decision = useCallback(() => {
    dispatch({ type: 'CANCEL_TOP4_DECISION' });
  }, []);

  const requestManualEdit = useCallback(
    (episodeNumber: number, contestantId: string, newPlacement: Placement) => {
      dispatch({
        type: 'REQUEST_MANUAL_EDIT',
        episodeNumber,
        contestantId,
        newPlacement,
      });
    },
    [],
  );

  const confirmCascadeEdit = useCallback(() => {
    dispatch({ type: 'CONFIRM_CASCADE_EDIT', rng });
  }, [rng]);

  const cancelCascadeEdit = useCallback(() => {
    dispatch({ type: 'CANCEL_CASCADE_EDIT' });
  }, []);

  const clearManualEditError = useCallback(() => {
    dispatch({ type: 'CLEAR_MANUAL_EDIT_ERROR' });
  }, []);

  const toggleResultsSort = useCallback((column: ResultsSortColumn) => {
    dispatch({ type: 'TOGGLE_RESULTS_SORT', column });
  }, []);

  const toggleShowChallengeScores = useCallback(() => {
    dispatch({ type: 'TOGGLE_SHOW_CHALLENGE_SCORES' });
  }, []);

  const clearSaveError = useCallback(() => {
    setSaveError(null);
  }, []);

  const saveSimulation = useCallback((): boolean => {
    try {
      const snapshot = extractSeasonStateFromSimulator(state);
      const savedAt = getSavedAt ? getSavedAt() : undefined;
      const json = serializeSeasonState(snapshot, savedAt);
      const filename = buildSaveFilename(snapshot);
      downloadSaveFile(json, filename);
      setSaveError(null);
      return true;
    } catch (error) {
      setSaveError(getErrorMessage(error, 'Could not save the simulation. Please try again.'));
      return false;
    }
  }, [buildSaveFilename, downloadSaveFile, getSavedAt, serializeSeasonState, state]);

  const clearLoadError = useCallback(() => {
    dispatch({ type: 'CLEAR_LOAD_ERROR' });
  }, []);

  const loadSimulationFile = useCallback(
    async (file: File): Promise<boolean> => {
      // Preserve active simulation state untouched if a load is attempted mid-session.
      if (state.screen !== 'start' || state.activeModal.kind !== 'none') {
        return false;
      }

      setIsLoadingSave(true);
      try {
        const result = await readSaveFile(file);
        if (!result.ok) {
          dispatch({ type: 'LOAD_SAVE_ERROR', error: result.error });
          return false;
        }
        setSaveError(null);
        setExportError(null);
        setPhotoErrors({});
        dispatch({ type: 'LOAD_SAVE_DATA', data: result.save });
        return true;
      } catch {
        dispatch({
          type: 'LOAD_SAVE_ERROR',
          error: {
            code: 'file_read_error',
            message: 'Could not read the selected save file. Please try again.',
          },
        });
        return false;
      } finally {
        setIsLoadingSave(false);
      }
    },
    [readSaveFile, state.activeModal.kind, state.screen],
  );

  const clearExportError = useCallback(() => {
    setExportError(null);
  }, []);

  const exportResultsPng = useCallback(
    async (element: HTMLElement | null): Promise<boolean> => {
      if (state.screen !== 'finale_results') {
        setExportError('PNG export is only available on the Final Results Table.');
        return false;
      }
      if (!element) {
        setExportError('Results table is not available to export.');
        return false;
      }

      setIsExportingPng(true);
      setExportError(null);
      try {
        await exportTablePng(element, FINAL_RESULTS_PNG_FILENAME);
        return true;
      } catch (error) {
        setExportError(getErrorMessage(error, 'Could not export the results table as PNG.'));
        return false;
      } finally {
        setIsExportingPng(false);
      }
    },
    [exportTablePng, state.screen],
  );

  const requestHome = useCallback(() => {
    dispatch({ type: 'REQUEST_HOME' });
  }, []);

  const confirmHomeReset = useCallback(() => {
    setSaveError(null);
    setExportError(null);
    setPhotoErrors({});
    dispatch({ type: 'CONFIRM_HOME_RESET' });
  }, []);

  const cancelHomeReset = useCallback(() => {
    dispatch({ type: 'CANCEL_HOME_RESET' });
  }, []);

  return {
    state,
    isSettingsDirty,
    saveError,
    exportError,
    photoErrors,
    isLoadingSave,
    isExportingPng,
    goToSettings,
    setContestantCount,
    updateContestantName,
    uploadContestantPhoto,
    removeContestantPhoto,
    clearPhotoError,
    startSimulation,
    advanceScreen,
    nextEpisode,
    chooseTop4Decision,
    cancelTop4Decision,
    requestManualEdit,
    confirmCascadeEdit,
    cancelCascadeEdit,
    clearManualEditError,
    toggleResultsSort,
    toggleShowChallengeScores,
    saveSimulation,
    clearSaveError,
    loadSimulationFile,
    clearLoadError,
    exportResultsPng,
    clearExportError,
    requestHome,
    confirmHomeReset,
    cancelHomeReset,
  };
}
