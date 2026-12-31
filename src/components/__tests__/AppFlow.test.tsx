import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';

const mockToPng = vi.fn<() => Promise<string>>();

vi.mock('html-to-image', () => ({
  toPng: () => mockToPng(),
}));
import {
  createSeededRng,
  createSequenceRng,
  runCompetitiveEpisode,
  type Contestant,
  type EpisodeRecord,
  type ScoreBook,
} from '../../engine';
import { createSaveFile, type SaveFileV1 } from '../../persistence';
import type { UseSeasonSimulatorDeps } from '../../state';

function makeDeps(overrides?: Partial<UseSeasonSimulatorDeps>): UseSeasonSimulatorDeps {
  return {
    rng: createSeededRng(101),
    readSaveFile: vi.fn(),
    serializeSeasonState: vi.fn((state, savedAt) =>
      JSON.stringify(createSaveFile(state, savedAt ?? '2026-12-26T19:00:00.000Z')),
    ),
    downloadSaveFile: vi.fn(),
    buildSaveFilename: vi.fn(() => 'save.json'),
    processContestantPhoto: vi.fn(),
    exportTablePng: vi.fn().mockResolvedValue(undefined),
    getSavedAt: () => '2026-12-26T19:00:00.000Z',
    ...overrides,
  };
}

function make4ActiveSave(
  screenName: SaveFileV1['screen'] = 'results',
  options?: { tieTopPpe?: boolean },
): SaveFileV1 {
  const tieTopPpe = options?.tieTopPpe ?? false;
  const contestants: Contestant[] = Array.from({ length: 8 }, (_, idx) => ({
    id: `c-${idx + 1}`,
    order: idx,
    name: `Queen ${idx + 1}`,
  }));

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
    'c-1:1': { challengeScore: 35 },
    'c-2:1': { challengeScore: tieTopPpe ? 35 : 30 },
    'c-3:1': { challengeScore: tieTopPpe ? 28 : 22 },
    'c-4:1': { challengeScore: 15 },
    'c-5:1': { challengeScore: 5, lipSyncScore: 4 },
    'c-6:1': { challengeScore: 5, lipSyncScore: 3 },
    'c-7:1': { challengeScore: 4, lipSyncScore: 2 },
    'c-8:1': { challengeScore: 3, lipSyncScore: 1 },
  };

  return createSaveFile(
    {
      screen: screenName,
      currentEpisode: 1,
      contestants,
      scoreBook,
      episodes: [ep1],
      top4Decision: null,
      finale: null,
    },
    '2026-12-26T19:00:00.000Z',
  );
}

function makeStandardEp1Save(): SaveFileV1 {
  const contestants: Contestant[] = Array.from({ length: 8 }, (_, idx) => ({
    id: `c-${idx + 1}`,
    order: idx,
    name: `Queen ${idx + 1}`,
  }));
  const ep1 = runCompetitiveEpisode({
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
      scoreBook: ep1.scoreBook,
      episodes: [ep1.episode],
      top4Decision: null,
      finale: null,
    },
    '2026-12-26T19:00:00.000Z',
  );
}

describe('App end-to-end UI flow', () => {
  afterEach(() => {
    mockToPng.mockReset();
    vi.restoreAllMocks();
  });
  it('supports invalid save error dismissal, clean Home exit, and dirty Home confirmation modal', async () => {
    const user = userEvent.setup();
    const readSaveFile = vi.fn().mockResolvedValue({
      ok: false,
      error: { code: 'invalid_json', message: 'Invalid save JSON.' },
    });

    render(<App deps={makeDeps({ readSaveFile })} />);

    expect(screen.getByRole('button', { name: 'Home' })).toBeDisabled();

    const fileInput = screen.getByLabelText(/Load simulation save file/i);
    fireEvent.change(fileInput, {
      target: { files: [new File(['bad'], 'bad.json', { type: 'application/json' })] },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid save JSON.');
    await user.click(screen.getByRole('button', { name: /Dismiss/i }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    // Clean Settings -> immediate return without modal
    await user.click(screen.getByRole('button', { name: /START A NEW SIMULATION/i }));
    expect(screen.getByRole('heading', { level: 1, name: 'SETTINGS' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Home' }));
    expect(screen.getByRole('heading', { level: 1, name: 'DRAG RACE SIMULATOR' })).toBeVisible();

    // Dirty Settings -> opens HomeConfirmModal
    await user.click(screen.getByRole('button', { name: /START A NEW SIMULATION/i }));
    await user.type(screen.getByRole('textbox', { name: '1 - Name' }), 'Sasha');
    await user.click(screen.getByRole('button', { name: 'Home' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'NO, GO BACK' }));
    expect(screen.getByRole('textbox', { name: '1 - Name' })).toHaveValue('Sasha');

    await user.click(screen.getByRole('button', { name: 'Home' }));
    await user.click(screen.getByRole('button', { name: 'YES, RETURN' }));
    expect(screen.getByRole('heading', { level: 1, name: 'DRAG RACE SIMULATOR' })).toBeVisible();
  });

  it('walks through Episode 1 narrative flow showing scores only on Results', async () => {
    const user = userEvent.setup();
    const deps = makeDeps({
      rng: createSequenceRng([36, 33, 30, 27, 22, 18, 12, 8, 25, 10]),
    });

    const { container } = render(<App deps={deps} />);

    await user.click(screen.getByRole('button', { name: /START A NEW SIMULATION/i }));
    for (let i = 0; i < 6; i += 1) {
      await user.click(screen.getByRole('button', { name: /Decrease number of contestants/i }));
    }

    const nameInputs = screen.getAllByRole('textbox', { name: /^\d+ - Name$/ });
    expect(nameInputs).toHaveLength(8);
    for (let i = 0; i < nameInputs.length; i += 1) {
      await user.type(nameInputs[i] as HTMLElement, `Queen ${i + 1}`);
    }

    await user.click(screen.getByRole('button', { name: 'START SIMULATION' }));

    // Performance Summary (no scores)
    expect(screen.getByRole('heading', { level: 1, name: 'EPISODE 1' })).toBeVisible();
    expect(container.textContent).not.toContain('WIN (36)');
    await user.click(screen.getByRole('button', { name: /NEXT/i }));

    // SAFE screen
    expect(screen.getByText(/you are safe!/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /NEXT/i }));

    // Critiques screen
    expect(screen.getByText(/got positive critiques/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /NEXT/i }));

    // Lip Sync screen
    expect(screen.getByText(/lipsync FOR YOUR... LIFE!!!/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /NEXT/i }));

    // Results screen (scores visible here)
    expect(screen.getByRole('heading', { level: 1, name: 'EPISODE 1 RESULTS' })).toBeVisible();
    expect(screen.getByText('WIN (36)')).toBeInTheDocument();
    expect(screen.getByText('BTM 2 (12 / 25)')).toBeInTheDocument();
    expect(screen.getByText('ELIM (8 / 10)')).toBeInTheDocument();

    // Save calls persistence adapters
    await user.click(screen.getByRole('button', { name: /SAVE SIMULATION/i }));
    expect(deps.serializeSeasonState).toHaveBeenCalledTimes(1);
    expect(deps.downloadSaveFile).toHaveBeenCalledTimes(1);
  });

  it('supports Top 4 modal Cancel, Top 3 continuation (skipping SAFE), and cascade confirmation on ELIM edits', async () => {
    const user = userEvent.setup();
    const save = make4ActiveSave('results');
    const deps = makeDeps({
      rng: createSequenceRng([34, 28, 12, 8, 25, 10, 34, 28, 12, 8, 25, 10]),
      readSaveFile: vi.fn().mockResolvedValue({ ok: true, save }),
    });

    render(<App deps={deps} />);

    fireEvent.change(screen.getByLabelText(/Load simulation save file/i), {
      target: { files: [new File(['{}'], 'top4.json', { type: 'application/json' })] },
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'EPISODE 1 RESULTS' }),
    ).toBeVisible();

    // Top 4 modal -> Cancel keeps state on Results
    await user.click(screen.getByRole('button', { name: /NEXT.*EPISODE/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'EPISODE 1 RESULTS' })).toBeVisible();

    // Choose Top 3 -> Episode 2 skips SAFE directly to Critiques
    await user.click(screen.getByRole('button', { name: /NEXT.*EPISODE/i }));
    await user.click(screen.getByRole('button', { name: 'One More Episode (Top 3)' }));
    expect(screen.getByRole('heading', { level: 1, name: 'EPISODE 2' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: /NEXT/i }));
    expect(screen.getByText(/got positive critiques/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /NEXT/i }));
    await user.click(screen.getByRole('button', { name: /NEXT/i }));
    expect(screen.getByRole('heading', { level: 1, name: 'EPISODE 2 RESULTS' })).toBeVisible();

    // ELIM edit in Episode 1 triggers CascadeConfirmModal because Episode 2 exists
    await user.click(screen.getByRole('button', { name: 'ELIM (5 / 4)' }));
    const menu = screen.getByRole('menu', { name: 'Edit placement for Queen 5, Episode 1' });
    await user.click(within(menu).getByRole('menuitemradio', { name: 'SAFE' }));
    expect(screen.getByRole('dialog', { name: 'Re-simulate later episodes?' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'YES, APPLY CHANGE' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('walks through Top 4 Finish Now -> Finale -> EXPORT AS PNG', async () => {
    const user = userEvent.setup();
    const save = make4ActiveSave('results');
    const exportTablePng = vi.fn().mockResolvedValue(undefined);
    const deps = makeDeps({
      readSaveFile: vi.fn().mockResolvedValue({ ok: true, save }),
      exportTablePng,
    });

    render(<App deps={deps} />);

    fireEvent.change(screen.getByLabelText(/Load simulation save file/i), {
      target: { files: [new File(['{}'], 'top4.json', { type: 'application/json' })] },
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'EPISODE 1 RESULTS' }),
    ).toBeVisible();

    await user.click(screen.getByRole('button', { name: /NEXT.*EPISODE/i }));
    await user.click(screen.getByRole('button', { name: 'Finish Now (Top 4)' }));

    // Finalists -> Crowning (no PPE tie) -> Final Results
    expect(screen.getByRole('heading', { level: 1, name: 'SEASON FINALE' })).toBeVisible();
    expect(screen.getByText("It's time for our Grand Finale!")).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /NEXT/i }));
    expect(screen.getByText(/you are the winner of this season!/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /NEXT/i }));

    expect(screen.getByRole('columnheader', { name: 'Finale' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /EXPORT AS PNG/i }));
    expect(exportTablePng).toHaveBeenCalledTimes(1);
  });

  it('applies non-ELIM manual edits immediately without opening CascadeConfirmModal', async () => {
    const user = userEvent.setup();
    const save = makeStandardEp1Save();
    const deps = makeDeps({
      readSaveFile: vi.fn().mockResolvedValue({ ok: true, save }),
    });

    render(<App deps={deps} />);

    fireEvent.change(screen.getByLabelText(/Load simulation save file/i), {
      target: { files: [new File(['{}'], 'ep1.json', { type: 'application/json' })] },
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'EPISODE 1 RESULTS' }),
    ).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'WIN (36)' }));
    const menu = screen.getByRole('menu', { name: 'Edit placement for Queen 1, Episode 1' });
    await user.click(within(menu).getByRole('menuitemradio', { name: 'HIGH' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'HIGH (36)' })).toBeInTheDocument();
  });

  it('completes a real save/load JSON round-trip across Home reset', async () => {
    const user = userEvent.setup();
    let downloadedJson = '';
    const deps = makeDeps({
      rng: createSequenceRng([36, 33, 30, 27, 22, 18, 12, 8, 25, 10]),
      downloadSaveFile: (json) => {
        downloadedJson = json;
      },
      // Leave readSaveFile and serializeSeasonState as real production defaults.
      readSaveFile: undefined,
      serializeSeasonState: undefined,
    });

    render(<App deps={deps} />);

    await user.click(screen.getByRole('button', { name: /START A NEW SIMULATION/i }));
    for (let i = 0; i < 6; i += 1) {
      await user.click(screen.getByRole('button', { name: /Decrease number of contestants/i }));
    }
    const nameInputs = screen.getAllByRole('textbox', { name: /^\d+ - Name$/ });
    for (let i = 0; i < nameInputs.length; i += 1) {
      await user.type(nameInputs[i] as HTMLElement, `Queen ${i + 1}`);
    }
    await user.click(screen.getByRole('button', { name: 'START SIMULATION' }));
    // Advance Performance -> SAFE -> Critiques -> LipSync -> Results
    for (let step = 0; step < 4; step += 1) {
      await user.click(screen.getByRole('button', { name: /NEXT/i }));
    }
    expect(screen.getByRole('heading', { level: 1, name: 'EPISODE 1 RESULTS' })).toBeVisible();
    expect(screen.getByText('WIN (36)')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /SAVE SIMULATION/i }));
    expect(downloadedJson.length).toBeGreaterThan(0);

    // Return to Starting Page via HomeConfirmModal
    await user.click(screen.getByRole('button', { name: 'Home' }));
    await user.click(screen.getByRole('button', { name: 'YES, RETURN' }));
    expect(screen.getByRole('heading', { level: 1, name: 'DRAG RACE SIMULATOR' })).toBeVisible();

    // Load the real serialized JSON back through the real readSaveFile validator
    const saveFile = new File([downloadedJson], 'roundtrip.json', { type: 'application/json' });
    fireEvent.change(screen.getByLabelText(/Load simulation save file/i), {
      target: { files: [saveFile] },
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: 'EPISODE 1 RESULTS' }),
    ).toBeVisible();
    expect(screen.getByText('WIN (36)')).toBeInTheDocument();
    expect(screen.getByText('BTM 2 (12 / 25)')).toBeInTheDocument();
    expect(screen.getByText('ELIM (8 / 10)')).toBeInTheDocument();
  });

  it('wires the Phase 4.4 exportTablePng adapter into App by default', async () => {
    const user = userEvent.setup();
    mockToPng.mockResolvedValue('data:image/png;base64,iVBORw0KGgo=');
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const save = make4ActiveSave('results');

    render(
      <App
        deps={{
          readSaveFile: vi.fn().mockResolvedValue({ ok: true, save }),
        }}
      />,
    );

    fireEvent.change(screen.getByLabelText(/Load simulation save file/i), {
      target: { files: [new File(['{}'], 'top4.json', { type: 'application/json' })] },
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'EPISODE 1 RESULTS' }),
    ).toBeVisible();

    await user.click(screen.getByRole('button', { name: /NEXT.*EPISODE/i }));
    await user.click(screen.getByRole('button', { name: 'Finish Now (Top 4)' }));
    await user.click(screen.getByRole('button', { name: /NEXT/i }));
    await user.click(screen.getByRole('button', { name: /NEXT/i }));

    await user.click(screen.getByRole('button', { name: /EXPORT AS PNG/i }));

    expect(mockToPng).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('walks through a PPE-tied Finale full screen flow including Final Lip Sync re-roll with no numeric scores', async () => {
    const user = userEvent.setup();
    const save = make4ActiveSave('results', { tieTopPpe: true });
    const deps = makeDeps({
      rng: createSequenceRng([25, 25, 32, 18]),
      readSaveFile: vi.fn().mockResolvedValue({ ok: true, save }),
    });

    const { container } = render(<App deps={deps} />);

    fireEvent.change(screen.getByLabelText(/Load simulation save file/i), {
      target: { files: [new File(['{}'], 'tied-top4.json', { type: 'application/json' })] },
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'EPISODE 1 RESULTS' }),
    ).toBeVisible();

    await user.click(screen.getByRole('button', { name: /NEXT.*EPISODE/i }));
    await user.click(screen.getByRole('button', { name: 'Finish Now (Top 4)' }));

    // Finalists announcement
    expect(screen.getByRole('heading', { level: 1, name: 'SEASON FINALE' })).toBeVisible();
    expect(screen.getByText("It's time for our Grand Finale!")).toBeInTheDocument();
    expect(
      screen.getByText('Finalists: Queen 1, Queen 2, Queen 3 and Queen 4'),
    ).toBeInTheDocument();

    // Final Lip Sync (no numeric scores)
    await user.click(screen.getByRole('button', { name: /NEXT/i }));
    expect(screen.getByText(/lipsync FOR THE CROWN!!!/)).toBeInTheDocument();
    expect(screen.getByText('Queen 1 did amazing')).toBeInTheDocument();
    expect(screen.getByText('Queen 2 did average')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\b(32|18|25)\b/);

    // Crowning announcement
    await user.click(screen.getByRole('button', { name: /NEXT/i }));
    expect(
      screen.getByText('Queen 1, congratulations, you are the winner of this season!'),
    ).toBeInTheDocument();

    // Final Results Table
    await user.click(screen.getByRole('button', { name: /NEXT/i }));
    expect(screen.getByText('WINNER (32)')).toBeInTheDocument();
    expect(screen.getByText('RUNNER UP (18)')).toBeInTheDocument();
    const queen3Row = screen.getByText('Queen 3').closest('tr') as HTMLTableRowElement;
    const queen4Row = screen.getByText('Queen 4').closest('tr') as HTMLTableRowElement;
    expect(within(queen3Row).getByText('ELIM')).toBeInTheDocument();
    expect(within(queen4Row).getByText('ELIM')).toBeInTheDocument();
  });

  it('supports canceling CascadeConfirmModal and shows dismissible min-2-survivors alert banner', async () => {
    const user = userEvent.setup();
    const save = make4ActiveSave('results');
    const deps = makeDeps({
      rng: createSequenceRng([34, 28, 12, 8, 25, 10]),
      readSaveFile: vi.fn().mockResolvedValue({ ok: true, save }),
    });

    render(<App deps={deps} />);

    fireEvent.change(screen.getByLabelText(/Load simulation save file/i), {
      target: { files: [new File(['{}'], 'top4.json', { type: 'application/json' })] },
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'EPISODE 1 RESULTS' }),
    ).toBeVisible();

    await user.click(screen.getByRole('button', { name: /NEXT.*EPISODE/i }));
    await user.click(screen.getByRole('button', { name: 'One More Episode (Top 3)' }));
    // Performance -> Critiques (SAFE skipped) -> Lip Sync -> Results
    for (let step = 0; step < 3; step += 1) {
      await user.click(screen.getByRole('button', { name: /NEXT/i }));
    }
    expect(screen.getByRole('heading', { level: 1, name: 'EPISODE 2 RESULTS' })).toBeVisible();

    // Cancel cascade edit in Episode 1
    await user.click(screen.getByRole('button', { name: 'ELIM (5 / 4)' }));
    const ep1Menu = screen.getByRole('menu', { name: 'Edit placement for Queen 5, Episode 1' });
    await user.click(within(ep1Menu).getByRole('menuitemradio', { name: 'SAFE' }));
    expect(screen.getByRole('dialog', { name: 'Re-simulate later episodes?' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'CANCEL' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ELIM (5 / 4)' })).toBeInTheDocument();

    // Episode 2: Queen 3 (BTM 2) -> ELIM leaves 2 survivors (valid)
    await user.click(screen.getByRole('button', { name: 'BTM 2 (12 / 25)' }));
    const q3Menu = screen.getByRole('menu', { name: 'Edit placement for Queen 3, Episode 2' });
    await user.click(within(q3Menu).getByRole('menuitemradio', { name: 'ELIM' }));
    expect(screen.getByRole('button', { name: 'ELIM (12 / 25)' })).toBeInTheDocument();

    // Episode 2: Queen 2 (HIGH) -> ELIM would leave 1 survivor (rejected with dismissible alert)
    await user.click(screen.getByRole('button', { name: 'HIGH (28)' }));
    const q2Menu = screen.getByRole('menu', { name: 'Edit placement for Queen 2, Episode 2' });
    await user.click(within(q2Menu).getByRole('menuitemradio', { name: 'ELIM' }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'At least 2 contestants must remain active after an episode.',
    );
    expect(screen.getByRole('button', { name: 'HIGH (28)' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Dismiss edit error' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('supports end-to-end keyboard navigation across Home modal, placement popover, and column sort', async () => {
    const user = userEvent.setup();
    const save = makeStandardEp1Save();
    const deps = makeDeps({
      readSaveFile: vi.fn().mockResolvedValue({ ok: true, save }),
    });

    render(<App deps={deps} />);

    fireEvent.change(screen.getByLabelText(/Load simulation save file/i), {
      target: { files: [new File(['{}'], 'ep1.json', { type: 'application/json' })] },
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'EPISODE 1 RESULTS' }),
    ).toBeVisible();

    // Home button -> Enter opens modal with NO, GO BACK focused -> Escape restores focus
    const homeButton = screen.getByRole('button', { name: 'Home' });
    homeButton.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'NO, GO BACK' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(homeButton).toHaveFocus();

    // Placement cell -> Enter opens popover with WIN focused -> Escape restores focus
    const winButton = screen.getByRole('button', { name: 'WIN (36)' });
    winButton.focus();
    await user.keyboard('{Enter}');
    const menu = screen.getByRole('menu', { name: 'Edit placement for Queen 1, Episode 1' });
    expect(within(menu).getByRole('menuitemradio', { name: 'WIN' })).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(winButton).toHaveFocus();

    // Re-open -> ArrowDown to HIGH -> Enter updates cell and PPE
    await user.keyboard('{Enter}');
    await user.keyboard('{ArrowDown}{Enter}');
    expect(screen.getByRole('button', { name: 'HIGH (36)' })).toBeInTheDocument();
    const queen1Row = screen.getByText('Queen 1').closest('tr') as HTMLTableRowElement;
    expect(within(queen1Row).getByText('4.00')).toBeInTheDocument();

    // Sort by PPE header via keyboard
    const ppeSortButton = screen.getByRole('button', { name: 'Sort by PPE' });
    ppeSortButton.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('columnheader', { name: 'PPE' })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
  });

  it('persists Show challenge scores toggle OFF across edits and episode navigation without losing scores', async () => {
    const user = userEvent.setup();
    const save = makeStandardEp1Save();
    const deps = makeDeps({
      rng: createSequenceRng([35, 31, 26, 20, 16, 11, 7, 22, 9]),
      readSaveFile: vi.fn().mockResolvedValue({ ok: true, save }),
    });

    render(<App deps={deps} />);

    fireEvent.change(screen.getByLabelText(/Load simulation save file/i), {
      target: { files: [new File(['{}'], 'ep1.json', { type: 'application/json' })] },
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'EPISODE 1 RESULTS' }),
    ).toBeVisible();

    const toggle = screen.getByRole('switch', { name: 'Show challenge scores' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText('WIN (36)')).toBeInTheDocument();

    // Toggle OFF -> scores hidden, placements & PPE visible
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByText('WIN (36)')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'WIN' })).toBeInTheDocument();

    // Manual placement edit while OFF still updates placement and PPE
    await user.click(screen.getByRole('button', { name: 'WIN' }));
    const menu = screen.getByRole('menu', { name: 'Edit placement for Queen 1, Episode 1' });
    await user.click(within(menu).getByRole('menuitemradio', { name: 'HIGH' }));
    const queen1Row = screen.getByText('Queen 1').closest('tr') as HTMLTableRowElement;
    expect(within(queen1Row).getByText('4.00')).toBeInTheDocument();

    // Navigate to Episode 2 Results via NEXT EPISODE button
    await user.click(screen.getByRole('button', { name: 'NEXT EPISODE' }));
    for (let step = 0; step < 4; step += 1) {
      await user.click(screen.getByRole('button', { name: /NEXT/i }));
    }
    expect(screen.getByRole('heading', { level: 1, name: 'EPISODE 2 RESULTS' })).toBeVisible();

    // Switch stays OFF and hides both Episode 1 and Episode 2 scores
    const ep2Toggle = screen.getByRole('switch', { name: 'Show challenge scores' });
    expect(ep2Toggle).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByText('HIGH (36)')).not.toBeInTheDocument();
    expect(screen.queryByText('WIN (35)')).not.toBeInTheDocument();

    // Toggle back ON -> restores exact underlying scores for both episodes
    await user.click(ep2Toggle);
    expect(ep2Toggle).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText('HIGH (36)')).toBeInTheDocument();
    expect(screen.getByText('WIN (35)')).toBeInTheDocument();
  });
});
