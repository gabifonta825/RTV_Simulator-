import { useMemo } from 'react';
import { CascadeConfirmModal, HomeConfirmModal, Top4DecisionModal } from './components/modals';
import {
  CritiquesScreen,
  FinaleScreen,
  LipSyncScreen,
  PerformanceScreen,
  ResultsScreen,
  SafeScreen,
  SettingsPage,
  StartingPage,
} from './components/screens';
import { useSeasonSimulator, type UseSeasonSimulatorDeps } from './state';
import { exportTablePng } from './utils/exportTablePng';

export interface AppProps {
  deps?: UseSeasonSimulatorDeps;
}

/**
 * Thin root UI wiring `useSeasonSimulator` to the active screen and modal components.
 * Zero simulation math, tie-breaking, or sorting lives here.
 */
export function App({ deps }: AppProps = {}) {
  const resolvedDeps = useMemo<UseSeasonSimulatorDeps>(() => ({ exportTablePng, ...deps }), [deps]);
  const sim = useSeasonSimulator(resolvedDeps);
  const { state, activeModal } = { state: sim.state, activeModal: sim.state.activeModal };
  const latestEpisode = state.episodes[state.episodes.length - 1];
  const isModalOpen = activeModal.kind !== 'none';

  return (
    <>
      {state.screen === 'start' ? (
        <StartingPage
          loadError={state.loadError}
          isLoadingSave={sim.isLoadingSave}
          onLoadFile={sim.loadSimulationFile}
          onClearLoadError={sim.clearLoadError}
          onStartNew={sim.goToSettings}
        />
      ) : null}

      {state.screen === 'settings' ? (
        <SettingsPage
          settings={state.settings}
          photoErrors={sim.photoErrors}
          onHome={sim.requestHome}
          onSetContestantCount={sim.setContestantCount}
          onUpdateContestantName={sim.updateContestantName}
          onUploadPhoto={sim.uploadContestantPhoto}
          onRemovePhoto={sim.removeContestantPhoto}
          onClearPhotoError={sim.clearPhotoError}
          onStartSimulation={sim.startSimulation}
        />
      ) : null}

      {state.screen === 'performance' && latestEpisode ? (
        <PerformanceScreen
          contestants={state.contestants}
          episode={latestEpisode}
          scoreBook={state.scoreBook}
          onHome={sim.requestHome}
          onNext={sim.advanceScreen}
        />
      ) : null}

      {state.screen === 'safe' && latestEpisode ? (
        <SafeScreen
          contestants={state.contestants}
          episode={latestEpisode}
          onHome={sim.requestHome}
          onNext={sim.advanceScreen}
        />
      ) : null}

      {state.screen === 'critiques' && latestEpisode ? (
        <CritiquesScreen
          contestants={state.contestants}
          episode={latestEpisode}
          onHome={sim.requestHome}
          onNext={sim.advanceScreen}
        />
      ) : null}

      {state.screen === 'lipsync' && latestEpisode ? (
        <LipSyncScreen
          contestants={state.contestants}
          episode={latestEpisode}
          scoreBook={state.scoreBook}
          onHome={sim.requestHome}
          onNext={sim.advanceScreen}
        />
      ) : null}

      {(state.screen === 'finale_finalists' ||
        state.screen === 'finale_lipsync' ||
        state.screen === 'finale_crowning') &&
      state.finale ? (
        <FinaleScreen
          screen={state.screen}
          contestants={state.contestants}
          finale={state.finale}
          onHome={sim.requestHome}
          onNext={sim.advanceScreen}
        />
      ) : null}

      {state.screen === 'results' || state.screen === 'finale_results' ? (
        <ResultsScreen
          currentEpisode={state.currentEpisode}
          contestants={state.contestants}
          episodes={state.episodes}
          scoreBook={state.scoreBook}
          finale={state.finale}
          isFinaleResults={state.screen === 'finale_results'}
          sort={state.resultsSort}
          showChallengeScores={state.showChallengeScores}
          isModalOpen={isModalOpen}
          isExportingPng={sim.isExportingPng}
          manualEditError={state.manualEditError}
          saveError={sim.saveError}
          exportError={sim.exportError}
          onHome={sim.requestHome}
          onToggleSort={sim.toggleResultsSort}
          onToggleShowChallengeScores={sim.toggleShowChallengeScores}
          onRequestManualEdit={sim.requestManualEdit}
          onClearManualEditError={sim.clearManualEditError}
          onSave={sim.saveSimulation}
          onClearSaveError={sim.clearSaveError}
          onNextEpisode={sim.nextEpisode}
          onExportPng={sim.exportResultsPng}
          onClearExportError={sim.clearExportError}
        />
      ) : null}

      <HomeConfirmModal
        isOpen={activeModal.kind === 'home_confirm'}
        onConfirm={sim.confirmHomeReset}
        onCancel={sim.cancelHomeReset}
      />

      <Top4DecisionModal
        isOpen={activeModal.kind === 'top4_decision'}
        onChoose={sim.chooseTop4Decision}
        onCancel={sim.cancelTop4Decision}
      />

      <CascadeConfirmModal
        isOpen={activeModal.kind === 'cascade_confirm'}
        episodeNumber={activeModal.kind === 'cascade_confirm' ? activeModal.episodeNumber : 1}
        onConfirm={sim.confirmCascadeEdit}
        onCancel={sim.cancelCascadeEdit}
      />
    </>
  );
}
