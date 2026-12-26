import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Contestant, EpisodeRecord, FinaleResult, ScoreBook } from '../../engine';
import { CritiquesScreen } from '../screens/CritiquesScreen';
import { FinaleScreen } from '../screens/FinaleScreen';
import { LipSyncScreen } from '../screens/LipSyncScreen';
import { PerformanceScreen } from '../screens/PerformanceScreen';
import { SafeScreen } from '../screens/SafeScreen';

const CAST: Contestant[] = [
  { id: 'c-1', order: 0, name: 'Alpha' },
  { id: 'c-2', order: 1, name: 'Beta' },
  { id: 'c-3', order: 2, name: 'Gamma' },
  { id: 'c-4', order: 3, name: 'Delta' },
  { id: 'c-5', order: 4, name: 'Epsilon' },
  { id: 'c-6', order: 5, name: 'Zeta' },
  { id: 'c-7', order: 6, name: 'Eta' },
  { id: 'c-8', order: 7, name: 'Theta' },
];

const SCORE_BOOK: ScoreBook = {
  'c-1:1': { challengeScore: 31 },
  'c-2:1': { challengeScore: 36 },
  'c-3:1': { challengeScore: 33 },
  'c-4:1': { challengeScore: 22 },
  'c-5:1': { challengeScore: 21 },
  'c-6:1': { challengeScore: 14 },
  'c-7:1': { challengeScore: 10, lipSyncScore: 27 },
  'c-8:1': { challengeScore: 5, lipSyncScore: 8 },
};

const EPISODE: EpisodeRecord = {
  episodeNumber: 1,
  activeContestantIds: CAST.map((c) => c.id),
  placements: {
    'c-1': 'HIGH',
    'c-2': 'WIN',
    'c-3': 'HIGH',
    'c-4': 'SAFE',
    'c-5': 'SAFE',
    'c-6': 'LOW',
    'c-7': 'BTM 2',
    'c-8': 'ELIM',
  },
  lipSyncContestantIds: ['c-7', 'c-8'],
  eliminatedIds: ['c-8'],
  manualOverrideIds: [],
  outcomeType: 'single_elim',
};

describe('EpisodeNarrativeScreens and FinaleScreen', () => {
  it('PerformanceScreen renders non-empty tiers in cast order with zero numeric scores', async () => {
    const user = userEvent.setup();
    const onNext = vi.fn();

    const { container } = render(
      <PerformanceScreen
        contestants={CAST}
        episode={EPISODE}
        scoreBook={SCORE_BOOK}
        onHome={vi.fn()}
        onNext={onNext}
      />,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'EPISODE 1' })).toBeInTheDocument();
    expect(screen.getByText('Alpha, Beta and Gamma did amazing')).toBeInTheDocument();
    expect(screen.getByText('Delta and Epsilon did slightly above average')).toBeInTheDocument();
    expect(screen.getByText('Zeta did average')).toBeInTheDocument();
    expect(screen.getByText('Eta did below average')).toBeInTheDocument();
    expect(screen.getByText('Theta did very bad')).toBeInTheDocument();
    expect(screen.queryByText(/did good/)).not.toBeInTheDocument();

    // No exact challenge scores may appear on narrative screens.
    expect(container.textContent).not.toMatch(/\b(31|36|33|22|21|14|10|5)\b/);

    await user.click(screen.getByRole('button', { name: /NEXT/i }));
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('SafeScreen renders safe portraits in cast order and advances via NEXT >', async () => {
    const user = userEvent.setup();
    const onNext = vi.fn();

    const { container } = render(
      <SafeScreen contestants={CAST} episode={EPISODE} onHome={vi.fn()} onNext={onNext} />,
    );

    expect(screen.getByText('Delta and Epsilon, you are safe!')).toBeInTheDocument();
    expect(container.querySelector('[data-max-per-row="4"]')).not.toBeNull();
    expect(container.textContent).not.toMatch(/\b(22|21)\b/);

    await user.click(screen.getByRole('button', { name: /NEXT/i }));
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('CritiquesScreen renders all 4 blocks and omits null blocks cleanly', () => {
    const { rerender } = render(
      <CritiquesScreen contestants={CAST} episode={EPISODE} onHome={vi.fn()} onNext={vi.fn()} />,
    );

    expect(screen.getByText('Alpha, Beta and Gamma got positive critiques')).toBeInTheDocument();
    expect(screen.getByText('Zeta, Eta and Theta got negative critiques')).toBeInTheDocument();
    expect(
      screen.getByText("Beta, congratulations, you are the winner of this week's challenge"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Eta and Theta, I'm sorry my dears but you are both up for elimination"),
    ).toBeInTheDocument();

    const allTiedEpisode: EpisodeRecord = {
      episodeNumber: 2,
      activeContestantIds: ['c-1', 'c-2'],
      placements: { 'c-1': 'BTM 2', 'c-2': 'BTM 2' },
      lipSyncContestantIds: ['c-1', 'c-2'],
      eliminatedIds: [],
      manualOverrideIds: [],
      outcomeType: 'draw',
    };
    rerender(
      <CritiquesScreen
        contestants={CAST}
        episode={allTiedEpisode}
        onHome={vi.fn()}
        onNext={vi.fn()}
      />,
    );
    expect(screen.queryByText(/got positive critiques/)).not.toBeInTheDocument();
    expect(screen.queryByText(/winner of this week/)).not.toBeInTheDocument();
  });

  it('LipSyncScreen shows grouped/split tiers with no numeric scores and omits empty shantay/sashay blocks', () => {
    const { container, rerender } = render(
      <LipSyncScreen
        contestants={CAST}
        episode={EPISODE}
        scoreBook={SCORE_BOOK}
        onHome={vi.fn()}
        onNext={vi.fn()}
      />,
    );

    expect(
      screen.getByText('Eta and Theta, the time has come for you to lipsync FOR YOUR... LIFE!!!'),
    ).toBeInTheDocument();
    expect(screen.getByText('Eta did good')).toBeInTheDocument();
    expect(screen.getByText('Theta did below average')).toBeInTheDocument();
    expect(screen.getByText('Eta, shantay, you stay!')).toBeInTheDocument();
    expect(screen.getByText('Theta, sashay, away!')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\b(27|8)\b/);

    const doubleShantay: EpisodeRecord = {
      ...EPISODE,
      placements: { ...EPISODE.placements, 'c-8': 'BTM 2' },
      eliminatedIds: [],
      outcomeType: 'multi_shantay',
    };
    rerender(
      <LipSyncScreen
        contestants={CAST}
        episode={doubleShantay}
        scoreBook={{
          'c-7:1': { challengeScore: 10, lipSyncScore: 34 },
          'c-8:1': { challengeScore: 5, lipSyncScore: 32 },
        }}
        onHome={vi.fn()}
        onNext={vi.fn()}
      />,
    );
    expect(screen.getByText('Eta and Theta both did amazing')).toBeInTheDocument();
    expect(screen.getByText('Eta and Theta, shantay, you both stay!')).toBeInTheDocument();
    expect(screen.queryByText(/sashay/i)).not.toBeInTheDocument();

    const doubleSashay: EpisodeRecord = {
      ...EPISODE,
      placements: { ...EPISODE.placements, 'c-7': 'ELIM', 'c-8': 'ELIM' },
      eliminatedIds: ['c-7', 'c-8'],
      outcomeType: 'multi_sashay',
    };
    rerender(
      <LipSyncScreen
        contestants={CAST}
        episode={doubleSashay}
        scoreBook={{
          'c-7:1': { challengeScore: 10, lipSyncScore: 4 },
          'c-8:1': { challengeScore: 5, lipSyncScore: 2 },
        }}
        onHome={vi.fn()}
        onNext={vi.fn()}
      />,
    );
    expect(screen.queryByText(/shantay/i)).not.toBeInTheDocument();
    expect(
      screen.getByText("Eta and Theta, I'm sorry my dears, you must both sashay away!"),
    ).toBeInTheDocument();
  });

  it('FinaleScreen renders finalists, final lip sync (no scores), and crowning states', async () => {
    const user = userEvent.setup();
    const onNext = vi.fn();
    const finale: FinaleResult = {
      finalistIds: ['c-1', 'c-2', 'c-3'],
      placements: { 'c-1': 'RUNNER UP', 'c-2': 'WINNER', 'c-3': 'ELIM' },
      winnerId: 'c-2',
      hadFinalLipSync: true,
      finalLipSyncParticipantIds: ['c-1', 'c-2'],
      finalLipSyncScores: { 'c-1': 22, 'c-2': 33 },
    };

    const { container, rerender } = render(
      <FinaleScreen
        screen="finale_finalists"
        contestants={CAST}
        finale={finale}
        onHome={vi.fn()}
        onNext={onNext}
      />,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'SEASON FINALE' })).toBeInTheDocument();
    expect(screen.getByText("It's time for our Grand Finale!")).toBeInTheDocument();
    expect(screen.getByText('Finalists: Alpha, Beta and Gamma')).toBeInTheDocument();

    rerender(
      <FinaleScreen
        screen="finale_lipsync"
        contestants={CAST}
        finale={finale}
        onHome={vi.fn()}
        onNext={onNext}
      />,
    );
    expect(screen.getByText(/lipsync FOR THE CROWN!!!/)).toBeInTheDocument();
    expect(screen.getByText('Beta did amazing')).toBeInTheDocument();
    expect(screen.getByText('Alpha did slightly above average')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\b(22|33)\b/);

    rerender(
      <FinaleScreen
        screen="finale_crowning"
        contestants={CAST}
        finale={finale}
        onHome={vi.fn()}
        onNext={onNext}
      />,
    );
    expect(
      screen.getByText('Beta, congratulations, you are the winner of this season!'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /NEXT/i }));
    expect(onNext).toHaveBeenCalledTimes(1);
  });
});
