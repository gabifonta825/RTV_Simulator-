import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  createSeededRng,
  createSequenceRng,
  runCompetitiveEpisode,
  runFinale,
  type Contestant,
  type EpisodeRecord,
  type ScoreBook,
} from '../../engine';
import { createSaveFile, type SaveFileV1 } from '../../persistence';
import {
  FINAL_RESULTS_PNG_FILENAME,
  useSeasonSimulator,
  type UseSeasonSimulatorDeps,
} from '../useSeasonSimulator';

const FIXED_SAVED_AT = '2026-12-26T18:20:00.000Z';
const VALID_WEBP = 'data:image/webp;base64,UklGRh4AAABXRUJQ';

function makeNames(count: number): string[] {
  return Array.from({ length: count }, (_, idx) => `Queen ${idx + 1}`);
}

function buildValidSave(options?: { withFinale?: boolean }): SaveFileV1 {
  const contestants: Contestant[] = Array.from({ length: 8 }, (_, idx) => ({
    id: `c-${idx + 1}`,
    order: idx,
    name: `Queen ${idx + 1}`,
  }));

  if (!options?.withFinale) {
    const ep = runCompetitiveEpisode({
      episodeNumber: 1,
      contestants,
      activeContestantIds: contestants.map((c) => c.id),
      priorEpisodes: [],
      scoreBook: {},
      rng: createSequenceRng([36, 33, 30, 27, 22, 18, 12, 8, 25, 10]),
    });
    return createSaveFile(
      {
        screen: 'results',
        currentEpisode: 1,
        contestants,
        scoreBook: ep.scoreBook,
        episodes: [ep.episode],
        top4Decision: null,
        finale: null,
      },
      FIXED_SAVED_AT,
    );
  }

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
    manualOverrideIds: ['c-1', 'c-2', 'c-3', 'c-4', 'c-5', 'c-6', 'c-7', 'c-8'],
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

  return createSaveFile(
    {
      screen: 'finale_results',
      currentEpisode: 1,
      contestants,
      scoreBook,
      episodes: [ep1],
      top4Decision: 'top4',
      finale,
    },
    FIXED_SAVED_AT,
  );
}

function makeDeps(overrides?: Partial<UseSeasonSimulatorDeps>) {
  const deps: UseSeasonSimulatorDeps = {
    rng: createSeededRng(42),
    readSaveFile: vi.fn(),
    serializeSeasonState: vi.fn((state, savedAt) =>
      JSON.stringify(createSaveFile(state, savedAt ?? FIXED_SAVED_AT)),
    ),
    downloadSaveFile: vi.fn(),
    buildSaveFilename: vi.fn((state) =>
      state.finale
        ? 'drag-race-simulator-finale.json'
        : `drag-race-simulator-episode-${state.currentEpisode}.json`,
    ),
    processContestantPhoto: vi.fn().mockResolvedValue({
      ok: true,
      dataUrl: VALID_WEBP,
      mimeType: 'image/webp',
    }),
    exportTablePng: vi.fn().mockResolvedValue(undefined),
    getSavedAt: () => FIXED_SAVED_AT,
    ...overrides,
  };
  return deps;
}

describe('useSeasonSimulator', () => {
  it('initializes cleanly with default zero-arg dependencies', () => {
    const { result } = renderHook(() => useSeasonSimulator());
    expect(result.current.state.screen).toBe('start');
    expect(result.current.isSettingsDirty).toBe(false);
    expect(result.current.saveError).toBeNull();
    expect(result.current.exportError).toBeNull();
    expect(result.current.photoErrors).toEqual({});
    expect(result.current.isLoadingSave).toBe(false);
    expect(result.current.isExportingPng).toBe(false);
    expect(result.current.state.settings.contestantCount).toBe(14);
  });

  it('handles settings updates, photo upload success/error, and photo removal', async () => {
    const processPhoto = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        error: { code: 'svg_not_allowed', message: 'SVG images are not allowed.' },
      })
      .mockRejectedValueOnce(new Error('unexpected decode crash'))
      .mockResolvedValueOnce({
        ok: true,
        dataUrl: VALID_WEBP,
        mimeType: 'image/webp',
      });
    const deps = makeDeps({ processContestantPhoto: processPhoto });
    const { result } = renderHook(() => useSeasonSimulator(deps));

    act(() => {
      result.current.goToSettings();
      result.current.setContestantCount(8);
      result.current.updateContestantName(0, 'Alaska');
    });
    expect(result.current.state.screen).toBe('settings');
    expect(result.current.isSettingsDirty).toBe(true);

    const svgFile = new File(['<svg/>'], 'bad.svg', { type: 'image/svg+xml' });
    let ok = true;
    await act(async () => {
      ok = await result.current.uploadContestantPhoto(0, svgFile);
    });
    expect(ok).toBe(false);
    expect(result.current.photoErrors[0]).toEqual({
      code: 'svg_not_allowed',
      message: 'SVG images are not allowed.',
    });
    expect(result.current.state.settings.rows[0]?.photoDataUrl).toBeUndefined();

    // Unexpected rejection surfaces cleanly without unhandled promise error.
    const pngFile = new File(['img'], 'crash.png', { type: 'image/png' });
    await act(async () => {
      ok = await result.current.uploadContestantPhoto(0, pngFile);
    });
    expect(ok).toBe(false);
    expect(result.current.photoErrors[0]?.code).toBe('image_decode_failed');

    // Clear photo error helper.
    act(() => {
      result.current.clearPhotoError(0);
    });
    expect(result.current.photoErrors[0]).toBeUndefined();

    // Successful upload stores compressed WebP and clears prior errors.
    await act(async () => {
      ok = await result.current.uploadContestantPhoto(0, pngFile);
    });
    expect(ok).toBe(true);
    expect(result.current.state.settings.rows[0]?.photoDataUrl).toBe(VALID_WEBP);
    expect(result.current.photoErrors[0]).toBeUndefined();

    act(() => {
      result.current.removeContestantPhoto(0);
    });
    expect(result.current.state.settings.rows[0]?.photoDataUrl).toBeUndefined();
  });

  it('runs simulation, navigation, Top 4 modal, manual edits, cascade, and sorting through injected RNG', () => {
    const rng = createSequenceRng([
      // Ep 1 (8 queens)
      36, 33, 30, 27, 22, 18, 12, 8, 25, 10,
      // Ep 2 (7 queens)
      35, 31, 27, 23, 19, 12, 8, 25, 10,
    ]);
    const deps = makeDeps({ rng });
    const { result } = renderHook(() => useSeasonSimulator(deps));

    act(() => {
      result.current.goToSettings();
      result.current.setContestantCount(8);
      makeNames(8).forEach((name, idx) => result.current.updateContestantName(idx, name));
      result.current.startSimulation();
    });
    expect(result.current.state.screen).toBe('performance');
    expect(result.current.state.currentEpisode).toBe(1);

    act(() => {
      result.current.advanceScreen(); // safe
      result.current.advanceScreen(); // critiques
      result.current.advanceScreen(); // lipsync
      result.current.advanceScreen(); // results
    });
    expect(result.current.state.screen).toBe('results');

    act(() => {
      result.current.toggleResultsSort({ kind: 'ppe' });
    });
    expect(result.current.state.resultsSort).toEqual({
      column: { kind: 'ppe' },
      direction: 'desc',
    });

    act(() => {
      result.current.nextEpisode();
    });
    expect(result.current.state.currentEpisode).toBe(2);
    expect(result.current.state.screen).toBe('performance');

    act(() => {
      result.current.advanceScreen();
      result.current.advanceScreen();
      result.current.advanceScreen();
      result.current.advanceScreen();
    });
    expect(result.current.state.screen).toBe('results');

    // Invalid manual edit error + clear
    act(() => {
      result.current.requestManualEdit(99, 'c-1', 'HIGH');
    });
    expect(result.current.state.manualEditError).toBe('episode_not_found');
    act(() => {
      result.current.clearManualEditError();
    });
    expect(result.current.state.manualEditError).toBeNull();

    // Trigger cascade modal on Ep 1 ELIM revival and cancel cleanly.
    const elimId = result.current.state.episodes[0]!.eliminatedIds[0]!;
    act(() => {
      result.current.requestManualEdit(1, elimId, 'SAFE');
    });
    expect(result.current.state.activeModal.kind).toBe('cascade_confirm');
    act(() => {
      result.current.cancelCascadeEdit();
    });
    expect(result.current.state.activeModal.kind).toBe('none');
    expect(result.current.state.episodes[0]!.placements[elimId]).toBe('ELIM');

    // Confirm cascade with fresh deterministic RNG inside a new hook using seeded RNG.
    const seededDeps = makeDeps({ rng: createSeededRng(77) });
    const seeded = renderHook(() => useSeasonSimulator(seededDeps));
    const save = buildValidSave({ withFinale: false });
    act(() => {
      seeded.result.current.goToSettings();
      seeded.result.current.setContestantCount(8);
      save.contestants.forEach((c, idx) => seeded.result.current.updateContestantName(idx, c.name));
      seeded.result.current.startSimulation();
      seeded.result.current.advanceScreen();
      seeded.result.current.advanceScreen();
      seeded.result.current.advanceScreen();
      seeded.result.current.advanceScreen();
      seeded.result.current.nextEpisode();
      seeded.result.current.advanceScreen();
      seeded.result.current.advanceScreen();
      seeded.result.current.advanceScreen();
      seeded.result.current.advanceScreen();
    });
    const seededElimId = seeded.result.current.state.episodes[0]!.eliminatedIds[0]!;
    act(() => {
      seeded.result.current.requestManualEdit(1, seededElimId, 'SAFE');
      seeded.result.current.confirmCascadeEdit();
    });
    expect(seeded.result.current.state.episodes[0]!.placements[seededElimId]).toBe('SAFE');
    expect(seeded.result.current.state.activeModal.kind).toBe('none');
  });

  it('delegates Top 4 decision choose and cancel handlers properly', async () => {
    const save = buildValidSave({ withFinale: false });
    // Eliminate 3 more contestants manually to reach 4 survivors, then open Top 4 modal.
    const deps = makeDeps({
      rng: createSeededRng(19),
      readSaveFile: vi.fn().mockResolvedValue({
        ok: true,
        save,
        state: {
          screen: save.screen,
          currentEpisode: save.currentEpisode,
          contestants: save.contestants,
          scoreBook: save.scoreBook,
          episodes: save.episodes,
          top4Decision: save.top4Decision,
          finale: save.finale,
        },
      }),
    });
    const { result } = renderHook(() => useSeasonSimulator(deps));

    await act(async () => {
      await result.current.loadSimulationFile(
        new File(['{}'], 'save.json', { type: 'application/json' }),
      );
    });
    const survivors = result.current.state.episodes[0]!.activeContestantIds.filter(
      (id) => result.current.state.episodes[0]!.placements[id] !== 'ELIM',
    );
    act(() => {
      result.current.requestManualEdit(1, survivors[4]!, 'ELIM');
      result.current.requestManualEdit(1, survivors[5]!, 'ELIM');
      result.current.requestManualEdit(1, survivors[6]!, 'ELIM');
      result.current.nextEpisode();
    });
    expect(result.current.state.activeModal).toEqual({ kind: 'top4_decision' });

    act(() => {
      result.current.cancelTop4Decision();
    });
    expect(result.current.state.activeModal).toEqual({ kind: 'none' });
    expect(result.current.state.top4Decision).toBeNull();

    act(() => {
      result.current.nextEpisode();
      result.current.chooseTop4Decision('top4');
    });
    expect(result.current.state.top4Decision).toBe('top4');
    expect(result.current.state.screen).toBe('finale_finalists');
  });

  it('saves simulation JSON via persistence helpers and surfaces save errors cleanly', async () => {
    const save = buildValidSave({ withFinale: false });
    const serializeSpy = vi.fn(() => '{"saved":true}');
    const downloadSpy = vi.fn();
    const filenameSpy = vi.fn(() => 'custom-ep-1.json');
    const deps = makeDeps({
      readSaveFile: vi.fn().mockResolvedValue({
        ok: true,
        save,
        state: {
          screen: save.screen,
          currentEpisode: save.currentEpisode,
          contestants: save.contestants,
          scoreBook: save.scoreBook,
          episodes: save.episodes,
          top4Decision: save.top4Decision,
          finale: save.finale,
        },
      }),
      serializeSeasonState: serializeSpy,
      downloadSaveFile: downloadSpy,
      buildSaveFilename: filenameSpy,
    });
    const { result } = renderHook(() => useSeasonSimulator(deps));

    await act(async () => {
      await result.current.loadSimulationFile(
        new File(['{}'], 'save.json', { type: 'application/json' }),
      );
    });

    let ok = false;
    act(() => {
      ok = result.current.saveSimulation();
    });
    expect(ok).toBe(true);
    expect(serializeSpy).toHaveBeenCalledWith(
      expect.objectContaining({ currentEpisode: 1, screen: 'results' }),
      FIXED_SAVED_AT,
    );
    expect(filenameSpy).toHaveBeenCalledTimes(1);
    expect(downloadSpy).toHaveBeenCalledWith('{"saved":true}', 'custom-ep-1.json');
    expect(result.current.saveError).toBeNull();

    // Error during download surfaces cleanly and preserves active state.
    downloadSpy.mockImplementationOnce(() => {
      throw new Error('Download blocked');
    });
    act(() => {
      ok = result.current.saveSimulation();
    });
    expect(ok).toBe(false);
    expect(result.current.saveError).toBe('Download blocked');
    expect(result.current.state.screen).toBe('results');

    act(() => {
      result.current.clearSaveError();
    });
    expect(result.current.saveError).toBeNull();
  });

  it('loads valid saves via LOAD_SAVE_DATA, surfaces invalid loads via LOAD_SAVE_ERROR, and preserves active state mid-session', async () => {
    const save = buildValidSave({ withFinale: false });
    const readSaveFile = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        error: { code: 'invalid_json', message: 'Bad JSON file.' },
      })
      .mockRejectedValueOnce(new Error('disk unreadable'))
      .mockResolvedValueOnce({
        ok: true,
        save,
        state: {
          screen: save.screen,
          currentEpisode: save.currentEpisode,
          contestants: save.contestants,
          scoreBook: save.scoreBook,
          episodes: save.episodes,
          top4Decision: save.top4Decision,
          finale: save.finale,
        },
      })
      .mockResolvedValueOnce({
        ok: false,
        error: { code: 'file_too_large', message: 'Too large.' },
      });

    const deps = makeDeps({ readSaveFile });
    const { result } = renderHook(() => useSeasonSimulator(deps));
    const dummyFile = new File(['{}'], 'save.json', { type: 'application/json' });

    // Invalid file on start
    let ok = true;
    await act(async () => {
      ok = await result.current.loadSimulationFile(dummyFile);
    });
    expect(ok).toBe(false);
    expect(result.current.isLoadingSave).toBe(false);
    expect(result.current.state.screen).toBe('start');
    expect(result.current.state.loadError).toEqual({
      code: 'invalid_json',
      message: 'Bad JSON file.',
    });

    // Unexpected rejection on start
    await act(async () => {
      ok = await result.current.loadSimulationFile(dummyFile);
    });
    expect(ok).toBe(false);
    expect(result.current.state.loadError?.code).toBe('file_read_error');

    act(() => {
      result.current.clearLoadError();
    });
    expect(result.current.state.loadError).toBeNull();

    // Valid file on start hydrates state
    await act(async () => {
      ok = await result.current.loadSimulationFile(dummyFile);
    });
    expect(ok).toBe(true);
    expect(result.current.state.screen).toBe('results');
    expect(result.current.state.currentEpisode).toBe(1);
    expect(result.current.state.loadError).toBeNull();

    // Mid-session load error preserves active simulation state completely.
    const episodesBefore = result.current.state.episodes;
    await act(async () => {
      ok = await result.current.loadSimulationFile(dummyFile);
    });
    expect(ok).toBe(false);
    expect(result.current.state.screen).toBe('results');
    expect(result.current.state.episodes).toBe(episodesBefore);
    expect(result.current.state.loadError).toBeNull();
  });

  it('exports Final Results PNG cleanly and rejects invalid screens, null elements, and adapter errors', async () => {
    const finaleSave = buildValidSave({ withFinale: true });
    const exportTablePng = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('Canvas render failed'));
    const deps = makeDeps({
      exportTablePng,
      readSaveFile: vi.fn().mockResolvedValue({
        ok: true,
        save: finaleSave,
        state: {
          screen: finaleSave.screen,
          currentEpisode: finaleSave.currentEpisode,
          contestants: finaleSave.contestants,
          scoreBook: finaleSave.scoreBook,
          episodes: finaleSave.episodes,
          top4Decision: finaleSave.top4Decision,
          finale: finaleSave.finale,
        },
      }),
    });
    const { result } = renderHook(() => useSeasonSimulator(deps));
    const tableEl = document.createElement('div');

    // Rejected outside finale_results
    let ok = true;
    await act(async () => {
      ok = await result.current.exportResultsPng(tableEl);
    });
    expect(ok).toBe(false);
    expect(result.current.exportError).toBeTruthy();
    expect(exportTablePng).not.toHaveBeenCalled();

    // Hydrate finale_results
    await act(async () => {
      await result.current.loadSimulationFile(
        new File(['{}'], 'f.json', { type: 'application/json' }),
      );
    });
    expect(result.current.state.screen).toBe('finale_results');

    // Null element rejected
    await act(async () => {
      ok = await result.current.exportResultsPng(null);
    });
    expect(ok).toBe(false);
    expect(exportTablePng).not.toHaveBeenCalled();

    // Valid export
    await act(async () => {
      ok = await result.current.exportResultsPng(tableEl);
    });
    expect(ok).toBe(true);
    expect(exportTablePng).toHaveBeenCalledWith(tableEl, FINAL_RESULTS_PNG_FILENAME);
    expect(result.current.isExportingPng).toBe(false);
    expect(result.current.exportError).toBeNull();

    // Adapter rejection surfaced cleanly
    await act(async () => {
      ok = await result.current.exportResultsPng(tableEl);
    });
    expect(ok).toBe(false);
    expect(result.current.isExportingPng).toBe(false);
    expect(result.current.exportError).toBe('Canvas render failed');

    act(() => {
      result.current.clearExportError();
    });
    expect(result.current.exportError).toBeNull();

    // Default unconfigured export adapter rejects safely without crashing.
    const defaultHook = renderHook(() =>
      useSeasonSimulator({
        readSaveFile: deps.readSaveFile,
      }),
    );
    await act(async () => {
      await defaultHook.result.current.loadSimulationFile(
        new File(['{}'], 'f.json', { type: 'application/json' }),
      );
    });
    await act(async () => {
      ok = await defaultHook.result.current.exportResultsPng(tableEl);
    });
    expect(ok).toBe(false);
    expect(defaultHook.result.current.exportError).toMatch(/not configured/i);
  });

  it('clears ephemeral hook errors when Home reset is confirmed', async () => {
    const save = buildValidSave({ withFinale: true });
    const deps = makeDeps({
      downloadSaveFile: vi.fn(() => {
        throw new Error('Save failed');
      }),
      exportTablePng: vi.fn().mockRejectedValue(new Error('Export failed')),
      readSaveFile: vi.fn().mockResolvedValue({
        ok: true,
        save,
        state: {
          screen: save.screen,
          currentEpisode: save.currentEpisode,
          contestants: save.contestants,
          scoreBook: save.scoreBook,
          episodes: save.episodes,
          top4Decision: save.top4Decision,
          finale: save.finale,
        },
      }),
    });
    const { result } = renderHook(() => useSeasonSimulator(deps));

    await act(async () => {
      await result.current.loadSimulationFile(
        new File(['{}'], 'f.json', { type: 'application/json' }),
      );
    });
    await act(async () => {
      result.current.saveSimulation();
      await result.current.exportResultsPng(document.createElement('div'));
    });
    expect(result.current.saveError).toBe('Save failed');
    expect(result.current.exportError).toBe('Export failed');

    act(() => {
      result.current.requestHome();
    });
    expect(result.current.state.activeModal).toEqual({ kind: 'home_confirm' });

    act(() => {
      result.current.cancelHomeReset();
    });
    expect(result.current.state.screen).toBe('finale_results');
    expect(result.current.saveError).toBe('Save failed');

    act(() => {
      result.current.requestHome();
      result.current.confirmHomeReset();
    });
    expect(result.current.state.screen).toBe('start');
    expect(result.current.saveError).toBeNull();
    expect(result.current.exportError).toBeNull();
    expect(result.current.photoErrors).toEqual({});
  });

  it('defaults showChallengeScores ON, toggles it, keeps save output valid, and persists across navigation', async () => {
    const save = buildValidSave();
    const serializeSeasonState = vi.fn((state, savedAt) =>
      JSON.stringify(createSaveFile(state, savedAt ?? FIXED_SAVED_AT)),
    );
    const deps = makeDeps({
      serializeSeasonState,
      readSaveFile: vi.fn().mockResolvedValue({
        ok: true,
        save,
        state: {
          screen: save.screen,
          currentEpisode: save.currentEpisode,
          contestants: save.contestants,
          scoreBook: save.scoreBook,
          episodes: save.episodes,
          top4Decision: save.top4Decision,
          finale: save.finale,
        },
      }),
    });
    const { result } = renderHook(() => useSeasonSimulator(deps));

    expect(result.current.state.showChallengeScores).toBe(true);
    await act(async () => {
      await result.current.loadSimulationFile(
        new File(['{}'], 'save.json', { type: 'application/json' }),
      );
    });

    act(() => {
      result.current.toggleShowChallengeScores();
    });
    expect(result.current.state.showChallengeScores).toBe(false);

    // Save still produces a strict SaveFileV1 without showChallengeScores
    act(() => {
      expect(result.current.saveSimulation()).toBe(true);
    });
    const savedState = serializeSeasonState.mock.calls[0]?.[0];
    expect(savedState).toBeDefined();
    expect('showChallengeScores' in savedState).toBe(false);

    // Persists across Next Episode
    act(() => {
      result.current.nextEpisode();
    });
    expect(result.current.state.currentEpisode).toBe(2);
    expect(result.current.state.showChallengeScores).toBe(false);

    act(() => {
      result.current.toggleShowChallengeScores();
    });
    expect(result.current.state.showChallengeScores).toBe(true);
  });
});
