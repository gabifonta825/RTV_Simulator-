import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Contestant, EpisodeRecord, FinaleResult, ScoreBook } from '../../engine';
import { ResultsScreen } from '../screens/ResultsScreen';

const CAST: Contestant[] = [
  { id: 'c-1', order: 0, name: 'Alpha' },
  { id: 'c-2', order: 1, name: 'Beta' },
  { id: 'c-3', order: 2, name: 'Gamma' },
  { id: 'c-4', order: 3, name: 'Delta' },
];

const EPISODES: EpisodeRecord[] = [
  {
    episodeNumber: 1,
    activeContestantIds: ['c-1', 'c-2', 'c-3', 'c-4'],
    placements: { 'c-1': 'WIN', 'c-2': 'HIGH', 'c-3': 'BTM 2', 'c-4': 'ELIM' },
    lipSyncContestantIds: ['c-3', 'c-4'],
    eliminatedIds: ['c-4'],
    manualOverrideIds: [],
    outcomeType: 'single_elim',
  },
  {
    episodeNumber: 2,
    activeContestantIds: ['c-1', 'c-2', 'c-3'],
    placements: { 'c-1': 'WIN', 'c-2': 'BTM 2', 'c-3': 'HIGH' },
    lipSyncContestantIds: [],
    eliminatedIds: [],
    manualOverrideIds: ['c-2'],
    outcomeType: 'draw',
  },
];

const SCORE_BOOK: ScoreBook = {
  'c-1:1': { challengeScore: 35 },
  'c-2:1': { challengeScore: 30 },
  'c-3:1': { challengeScore: 12, lipSyncScore: 28 },
  'c-4:1': { challengeScore: 8, lipSyncScore: 10 },
  'c-1:2': { challengeScore: 33 },
  'c-2:2': { challengeScore: 14 },
  'c-3:2': { challengeScore: 26 },
};

const FINALE: FinaleResult = {
  finalistIds: ['c-1', 'c-2', 'c-3'],
  placements: { 'c-1': 'WINNER', 'c-2': 'ELIM', 'c-3': 'RUNNER UP' },
  winnerId: 'c-1',
  hadFinalLipSync: true,
  finalLipSyncParticipantIds: ['c-1', 'c-3'],
  finalLipSyncScores: { 'c-1': 32, 'c-3': 20 },
};

describe('ResultsScreen', () => {
  it('renders competitive results cells, 2-decimal PPE, blank post-elimination cells, legend, and aria-sort', async () => {
    const user = userEvent.setup();
    const onToggleSort = vi.fn();
    const onSave = vi.fn();
    const onNextEpisode = vi.fn();

    render(
      <ResultsScreen
        currentEpisode={2}
        contestants={CAST}
        episodes={EPISODES}
        scoreBook={SCORE_BOOK}
        finale={null}
        isFinaleResults={false}
        sort={{ column: { kind: 'episode', episodeNumber: 2 }, direction: 'desc' }}
        showChallengeScores={true}
        isModalOpen={false}
        isExportingPng={false}
        manualEditError={null}
        saveError={null}
        exportError={null}
        onHome={vi.fn()}
        onToggleSort={onToggleSort}
        onToggleShowChallengeScores={vi.fn()}
        onRequestManualEdit={vi.fn()}
        onClearManualEditError={vi.fn()}
        onSave={onSave}
        onClearSaveError={vi.fn()}
        onNextEpisode={onNextEpisode}
        onExportPng={vi.fn()}
        onClearExportError={vi.fn()}
      />,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'EPISODE 2 RESULTS' })).toBeVisible();
    expect(screen.getByText(/Challenge \/ Lip Sync/)).toBeInTheDocument();

    expect(screen.getByRole('columnheader', { name: /Episode 1/ })).toHaveAttribute(
      'aria-sort',
      'none',
    );
    expect(screen.getByRole('columnheader', { name: /Episode 2/ })).toHaveAttribute(
      'aria-sort',
      'descending',
    );
    expect(screen.getByRole('columnheader', { name: /PPE/ })).toHaveAttribute('aria-sort', 'none');

    // Lip sync cell with recorded lipSyncScore vs manual override without lipSyncScore.
    expect(screen.getByText('BTM 2 (12 / 28)')).toBeInTheDocument();
    expect(screen.getByText('BTM 2 (14)')).toBeInTheDocument();
    expect(screen.getByText('5.00')).toBeInTheDocument();
    expect(screen.getByText('0.00')).toBeInTheDocument();

    // Post-elimination cell is completely blank and has no button inside.
    const deltaRow = screen.getByText('Delta').closest('tr') as HTMLTableRowElement;
    const deltaCells = within(deltaRow).getAllByRole('cell');
    expect(deltaCells[1]?.textContent).toBe('');
    expect(within(deltaCells[1] as HTMLElement).queryByRole('button')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Sort by PPE/i }));
    expect(onToggleSort).toHaveBeenCalledWith({ kind: 'ppe' });

    await user.click(screen.getByRole('button', { name: /SAVE SIMULATION/i }));
    expect(onSave).toHaveBeenCalledTimes(1);

    const nextButton = screen.getByRole('button', { name: 'NEXT EPISODE' });
    expect(nextButton.children).toHaveLength(2);
    expect(nextButton.children[0]?.tagName).toBe('SPAN');
    expect(nextButton.children[0]?.textContent).toBe('NEXT EPISODE');
    expect(nextButton.children[1]?.tagName.toLowerCase()).toBe('svg');
    await user.click(nextButton);
    expect(onNextEpisode).toHaveBeenCalledTimes(1);
  });

  it('opens PlacementEditPopover for competitive cells and calls onRequestManualEdit', async () => {
    const user = userEvent.setup();
    const onRequestManualEdit = vi.fn();

    render(
      <ResultsScreen
        currentEpisode={2}
        contestants={CAST}
        episodes={EPISODES}
        scoreBook={SCORE_BOOK}
        finale={null}
        isFinaleResults={false}
        sort={{ column: { kind: 'episode', episodeNumber: 2 }, direction: 'desc' }}
        showChallengeScores={true}
        isModalOpen={false}
        isExportingPng={false}
        manualEditError={null}
        saveError={null}
        exportError={null}
        onHome={vi.fn()}
        onToggleSort={vi.fn()}
        onToggleShowChallengeScores={vi.fn()}
        onRequestManualEdit={onRequestManualEdit}
        onClearManualEditError={vi.fn()}
        onSave={vi.fn()}
        onClearSaveError={vi.fn()}
        onNextEpisode={vi.fn()}
        onExportPng={vi.fn()}
        onClearExportError={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'WIN (33)' }));
    const menu = screen.getByRole('menu', { name: 'Edit placement for Alpha, Episode 2' });
    await user.click(within(menu).getByRole('menuitemradio', { name: 'SAFE' }));

    expect(onRequestManualEdit).toHaveBeenCalledWith(2, 'c-1', 'SAFE');
  });

  it('renders Finale column, EXPORT AS PNG passing table container, and dismissible error banners', async () => {
    const user = userEvent.setup();
    const onExportPng = vi.fn();
    const onClearManualEditError = vi.fn();
    const onClearSaveError = vi.fn();
    const onClearExportError = vi.fn();

    render(
      <ResultsScreen
        currentEpisode={2}
        contestants={CAST}
        episodes={EPISODES}
        scoreBook={SCORE_BOOK}
        finale={FINALE}
        isFinaleResults={true}
        sort={{ column: { kind: 'finale' }, direction: 'desc' }}
        showChallengeScores={true}
        isModalOpen={false}
        isExportingPng={false}
        manualEditError="min_two_survivors_required"
        saveError="Save failed."
        exportError="Export failed."
        onHome={vi.fn()}
        onToggleSort={vi.fn()}
        onToggleShowChallengeScores={vi.fn()}
        onRequestManualEdit={vi.fn()}
        onClearManualEditError={onClearManualEditError}
        onSave={vi.fn()}
        onClearSaveError={onClearSaveError}
        onNextEpisode={vi.fn()}
        onExportPng={onExportPng}
        onClearExportError={onClearExportError}
      />,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'SEASON FINALE' })).toBeVisible();
    expect(screen.getByText('WINNER (32)')).toBeInTheDocument();
    expect(screen.getByText('RUNNER UP (20)')).toBeInTheDocument();
    expect(screen.getByText('ELIM')).toBeInTheDocument();

    const alerts = screen.getAllByRole('alert');
    expect(alerts).toHaveLength(3);
    expect(alerts[0]).toHaveTextContent(
      'At least 2 contestants must remain active after an episode.',
    );
    expect(alerts[1]).toHaveTextContent('Save failed.');
    expect(alerts[2]).toHaveTextContent('Export failed.');

    await user.click(screen.getByRole('button', { name: 'Dismiss edit error' }));
    await user.click(screen.getByRole('button', { name: 'Dismiss save error' }));
    await user.click(screen.getByRole('button', { name: 'Dismiss export error' }));
    expect(onClearManualEditError).toHaveBeenCalledTimes(1);
    expect(onClearSaveError).toHaveBeenCalledTimes(1);
    expect(onClearExportError).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /EXPORT AS PNG/i }));
    expect(onExportPng).toHaveBeenCalledTimes(1);
    const passedElement = onExportPng.mock.calls[0]?.[0];
    expect(passedElement).toBeInstanceOf(HTMLElement);
    expect(passedElement.querySelector('table')).not.toBeNull();
  });

  it('renders the Show challenge scores switch and hides only score values when toggled off', async () => {
    const user = userEvent.setup();
    const onToggleShowChallengeScores = vi.fn();
    const onRequestManualEdit = vi.fn();

    const { rerender } = render(
      <ResultsScreen
        currentEpisode={2}
        contestants={CAST}
        episodes={EPISODES}
        scoreBook={SCORE_BOOK}
        finale={FINALE}
        isFinaleResults={true}
        sort={{ column: { kind: 'finale' }, direction: 'desc' }}
        showChallengeScores={true}
        isModalOpen={false}
        isExportingPng={false}
        manualEditError={null}
        saveError={null}
        exportError={null}
        onHome={vi.fn()}
        onToggleSort={vi.fn()}
        onToggleShowChallengeScores={onToggleShowChallengeScores}
        onRequestManualEdit={onRequestManualEdit}
        onClearManualEditError={vi.fn()}
        onSave={vi.fn()}
        onClearSaveError={vi.fn()}
        onNextEpisode={vi.fn()}
        onExportPng={vi.fn()}
        onClearExportError={vi.fn()}
      />,
    );

    const toggle = screen.getByRole('switch', { name: 'Show challenge scores' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText('WIN (33)')).toBeInTheDocument();
    expect(screen.getByText('WINNER (32)')).toBeInTheDocument();

    await user.click(toggle);
    expect(onToggleShowChallengeScores).toHaveBeenCalledTimes(1);

    rerender(
      <ResultsScreen
        currentEpisode={2}
        contestants={CAST}
        episodes={EPISODES}
        scoreBook={SCORE_BOOK}
        finale={FINALE}
        isFinaleResults={true}
        sort={{ column: { kind: 'finale' }, direction: 'desc' }}
        showChallengeScores={false}
        isModalOpen={false}
        isExportingPng={false}
        manualEditError={null}
        saveError={null}
        exportError={null}
        onHome={vi.fn()}
        onToggleSort={vi.fn()}
        onToggleShowChallengeScores={onToggleShowChallengeScores}
        onRequestManualEdit={onRequestManualEdit}
        onClearManualEditError={vi.fn()}
        onSave={vi.fn()}
        onClearSaveError={vi.fn()}
        onNextEpisode={vi.fn()}
        onExportPng={vi.fn()}
        onClearExportError={vi.fn()}
      />,
    );

    expect(screen.getByRole('switch', { name: 'Show challenge scores' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
    expect(screen.queryByText(/Challenge \/ Lip Sync/)).not.toBeInTheDocument();
    expect(screen.queryByText('WIN (33)')).not.toBeInTheDocument();
    expect(screen.queryByText('BTM 2 (12 / 28)')).not.toBeInTheDocument();
    expect(screen.queryByText('WINNER (32)')).not.toBeInTheDocument();
    expect(screen.queryByText('RUNNER UP (20)')).not.toBeInTheDocument();

    // Placement labels, contestant names, blank cells, and PPE remain visible and aligned.
    expect(screen.getAllByText('WIN').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('HIGH').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('BTM 2').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('WINNER')).toBeInTheDocument();
    expect(screen.getByText('RUNNER UP')).toBeInTheDocument();
    expect(screen.getByText('Alpha')).toBeInTheDocument();
    expect(screen.getByText('Delta')).toBeInTheDocument();
    expect(screen.getByText('5.00')).toBeInTheDocument();
    expect(screen.getByText('0.00')).toBeInTheDocument();

    // Manual edit popover still works while scores are hidden.
    const alphaRow = screen.getByText('Alpha').closest('tr') as HTMLTableRowElement;
    const alphaButtons = within(alphaRow).getAllByRole('button');
    await user.click(alphaButtons[1] as HTMLElement);
    const menu = screen.getByRole('menu', { name: 'Edit placement for Alpha, Episode 2' });
    await user.click(within(menu).getByRole('menuitemradio', { name: 'SAFE' }));
    expect(onRequestManualEdit).toHaveBeenCalledWith(2, 'c-1', 'SAFE');
  });
});
