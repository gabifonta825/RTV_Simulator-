import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight, Download, ImageDown } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import {
  calculateAllPpes,
  formatEpisodeCellText,
  formatFinaleCellText,
  formatPpe,
  makeScoreBookKey,
  sortResultsContestants,
  type Contestant,
  type EpisodeRecord,
  type FinaleResult,
  type ManualEditErrorReason,
  type Placement,
  type ResultsSortColumn,
  type ResultsSortState,
  type ScoreBook,
} from '../../engine';
import { AlertBanner, ContestantAvatar, PlacementEditPopover } from '../common';
import { AppHeader } from '../layout';
import { MANUAL_EDIT_ERROR_MESSAGES } from './screenHelpers';
import styles from './ResultsScreen.module.css';

export interface ResultsScreenProps {
  currentEpisode: number;
  contestants: readonly Contestant[];
  episodes: readonly EpisodeRecord[];
  scoreBook: ScoreBook;
  finale: FinaleResult | null;
  isFinaleResults: boolean;
  sort: ResultsSortState;
  showChallengeScores: boolean;
  isModalOpen: boolean;
  isExportingPng: boolean;
  manualEditError: ManualEditErrorReason | null;
  saveError: string | null;
  exportError: string | null;
  onHome: () => void;
  onToggleSort: (column: ResultsSortColumn) => void;
  onToggleShowChallengeScores: () => void;
  onRequestManualEdit: (
    episodeNumber: number,
    contestantId: string,
    newPlacement: Placement,
  ) => void;
  onClearManualEditError: () => void;
  onSave: () => void;
  onClearSaveError: () => void;
  onNextEpisode: () => void;
  onExportPng: (element: HTMLElement | null) => void | Promise<unknown>;
  onClearExportError: () => void;
}

interface EditingCellState {
  episodeNumber: number;
  contestantId: string;
  contestantName: string;
  currentPlacement: Placement;
}

function getAriaSort(
  sort: ResultsSortState,
  column: ResultsSortColumn,
): 'ascending' | 'descending' | 'none' {
  if (sort.column.kind !== column.kind) return 'none';
  if (
    sort.column.kind === 'episode' &&
    column.kind === 'episode' &&
    sort.column.episodeNumber !== column.episodeNumber
  ) {
    return 'none';
  }
  return sort.direction === 'asc' ? 'ascending' : 'descending';
}

function SortIcon({ ariaSort }: { ariaSort: 'ascending' | 'descending' | 'none' }) {
  if (ariaSort === 'descending') {
    return (
      <ArrowDown size={14} strokeWidth={2.5} className={styles.sortIconActive} aria-hidden="true" />
    );
  }
  if (ariaSort === 'ascending') {
    return (
      <ArrowUp size={14} strokeWidth={2.5} className={styles.sortIconActive} aria-hidden="true" />
    );
  }
  return (
    <ArrowUpDown size={14} strokeWidth={2} className={styles.sortIconIdle} aria-hidden="true" />
  );
}

/**
 * Cumulative Episode / Final Results table matching `design/7.jpeg` and `SPEC.md` Sections 4–5.
 * Delegates all sorting, PPE calculation, and cell formatting to pure `src/engine/` functions.
 */
export function ResultsScreen({
  currentEpisode,
  contestants,
  episodes,
  scoreBook,
  finale,
  isFinaleResults,
  sort,
  showChallengeScores,
  isModalOpen,
  isExportingPng,
  manualEditError,
  saveError,
  exportError,
  onHome,
  onToggleSort,
  onToggleShowChallengeScores,
  onRequestManualEdit,
  onClearManualEditError,
  onSave,
  onClearSaveError,
  onNextEpisode,
  onExportPng,
  onClearExportError,
}: ResultsScreenProps) {
  const exportContainerRef = useRef<HTMLDivElement>(null);
  const popoverAnchorRef = useRef<HTMLElement | null>(null);
  const [editingCell, setEditingCell] = useState<EditingCellState | null>(null);

  const sortedContestants = useMemo(
    () =>
      sortResultsContestants({
        contestants,
        episodes,
        scoreBook,
        finale,
        sort,
      }),
    [contestants, episodes, scoreBook, finale, sort],
  );

  const ppeById = useMemo(
    () =>
      calculateAllPpes(
        contestants.map((contestant) => contestant.id),
        episodes,
      ),
    [contestants, episodes],
  );

  const activeEditingEpisode = editingCell
    ? episodes.find((ep) => ep.episodeNumber === editingCell.episodeNumber)
    : undefined;
  const activeEditingPlacement =
    editingCell && activeEditingEpisode
      ? activeEditingEpisode.placements[editingCell.contestantId]
      : undefined;
  const isPopoverOpen =
    !isModalOpen && editingCell !== null && activeEditingPlacement !== undefined;

  const headerTitle = isFinaleResults ? 'SEASON FINALE' : `EPISODE ${currentEpisode} RESULTS`;
  const hasErrors = Boolean(manualEditError || saveError || exportError);

  return (
    <div className={styles.page}>
      <AppHeader variant="inner" title={headerTitle} onHome={onHome} />
      <main className={styles.main}>
        <div className={styles.tableToolbar}>
          <p className={styles.legend}>
            {showChallengeScores ? (
              <>
                Lip sync cells show <strong>Challenge / Lip Sync</strong> scores. Click any
                competitive episode cell to edit its placement.
              </>
            ) : (
              'Click any competitive episode cell to edit its placement.'
            )}
          </p>

          <button
            type="button"
            role="switch"
            aria-checked={showChallengeScores}
            className={styles.scoreToggle}
            onClick={onToggleShowChallengeScores}
          >
            <span className={styles.toggleLabel}>Show challenge scores</span>
            <span className={styles.toggleTrack} aria-hidden="true">
              <span className={styles.toggleThumb} />
            </span>
          </button>
        </div>

        <div className={styles.scrollContainer}>
          <div ref={exportContainerRef} className={styles.exportContainer}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col" className={`${styles.headerCell} ${styles.stickyCol}`}>
                    Contestants
                  </th>
                  {episodes.map((episode) => {
                    const col: ResultsSortColumn = {
                      kind: 'episode',
                      episodeNumber: episode.episodeNumber,
                    };
                    const ariaSort = getAriaSort(sort, col);
                    return (
                      <th
                        key={episode.episodeNumber}
                        scope="col"
                        className={styles.headerCell}
                        aria-sort={ariaSort}
                      >
                        <button
                          type="button"
                          className={styles.sortButton}
                          aria-label={`Sort by Episode ${episode.episodeNumber}`}
                          onClick={() => onToggleSort(col)}
                        >
                          <span>Episode {episode.episodeNumber}</span>
                          <SortIcon ariaSort={ariaSort} />
                        </button>
                      </th>
                    );
                  })}
                  {isFinaleResults && finale ? (
                    <th
                      scope="col"
                      className={styles.headerCell}
                      aria-sort={getAriaSort(sort, { kind: 'finale' })}
                    >
                      <button
                        type="button"
                        className={styles.sortButton}
                        aria-label="Sort by Finale"
                        onClick={() => onToggleSort({ kind: 'finale' })}
                      >
                        <span>Finale</span>
                        <SortIcon ariaSort={getAriaSort(sort, { kind: 'finale' })} />
                      </button>
                    </th>
                  ) : null}
                  <th
                    scope="col"
                    className={styles.headerCell}
                    aria-sort={getAriaSort(sort, { kind: 'ppe' })}
                  >
                    <button
                      type="button"
                      className={styles.sortButton}
                      aria-label="Sort by PPE"
                      onClick={() => onToggleSort({ kind: 'ppe' })}
                    >
                      <span>PPE</span>
                      <SortIcon ariaSort={getAriaSort(sort, { kind: 'ppe' })} />
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody>
                {sortedContestants.map((contestant) => (
                  <tr key={contestant.id}>
                    <th scope="row" className={styles.stickyCol}>
                      <div className={styles.contestantCell}>
                        <ContestantAvatar
                          name={contestant.name}
                          photoDataUrl={contestant.photoDataUrl}
                          size="sm"
                          decorative={true}
                        />
                        <span className={styles.contestantName} title={contestant.name}>
                          {contestant.name}
                        </span>
                      </div>
                    </th>

                    {episodes.map((episode) => {
                      const placement = episode.placements[contestant.id];
                      if (placement === undefined) {
                        return (
                          <td
                            key={episode.episodeNumber}
                            className={styles.blankCell}
                            aria-label="Eliminated"
                          />
                        );
                      }

                      const scoreEntry =
                        scoreBook[makeScoreBookKey(contestant.id, episode.episodeNumber)];
                      const cellText = formatEpisodeCellText(
                        placement,
                        scoreEntry,
                        showChallengeScores,
                      );

                      return (
                        <td
                          key={episode.episodeNumber}
                          className={styles.placementCell}
                          data-placement={placement}
                        >
                          <button
                            type="button"
                            className={styles.placementButton}
                            onClick={(event) => {
                              popoverAnchorRef.current = event.currentTarget;
                              setEditingCell({
                                episodeNumber: episode.episodeNumber,
                                contestantId: contestant.id,
                                contestantName: contestant.name,
                                currentPlacement: placement,
                              });
                            }}
                          >
                            {cellText}
                          </button>
                        </td>
                      );
                    })}

                    {isFinaleResults && finale
                      ? (() => {
                          const finalePlacement = finale.placements[contestant.id];
                          if (finalePlacement === undefined) {
                            return <td className={styles.blankCell} aria-label="Eliminated" />;
                          }
                          const finaleText = formatFinaleCellText(
                            finalePlacement,
                            finale.hadFinalLipSync,
                            finale.finalLipSyncScores[contestant.id],
                            showChallengeScores,
                          );
                          return (
                            <td className={styles.finaleCell} data-finale={finalePlacement}>
                              {finaleText}
                            </td>
                          );
                        })()
                      : null}

                    <td className={styles.ppeCell}>{formatPpe(ppeById[contestant.id] ?? null)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <PlacementEditPopover
          isOpen={isPopoverOpen}
          contestantName={editingCell?.contestantName ?? ''}
          episodeNumber={editingCell?.episodeNumber ?? 0}
          currentPlacement={activeEditingPlacement ?? editingCell?.currentPlacement ?? 'SAFE'}
          anchorRef={popoverAnchorRef}
          onSelect={(newPlacement) => {
            if (!editingCell) return;
            onRequestManualEdit(editingCell.episodeNumber, editingCell.contestantId, newPlacement);
          }}
          onClose={() => setEditingCell(null)}
        />

        {hasErrors ? (
          <div className={styles.errors}>
            {manualEditError ? (
              <AlertBanner
                message={MANUAL_EDIT_ERROR_MESSAGES[manualEditError]}
                onDismiss={onClearManualEditError}
                dismissLabel="Dismiss edit error"
              />
            ) : null}
            {saveError ? (
              <AlertBanner
                message={saveError}
                onDismiss={onClearSaveError}
                dismissLabel="Dismiss save error"
              />
            ) : null}
            {exportError ? (
              <AlertBanner
                message={exportError}
                onDismiss={onClearExportError}
                dismissLabel="Dismiss export error"
              />
            ) : null}
          </div>
        ) : null}

        <footer className={styles.footer}>
          <button type="button" className={styles.saveButton} onClick={onSave}>
            <Download size={18} strokeWidth={2.2} aria-hidden="true" />
            <span>SAVE SIMULATION</span>
          </button>

          {isFinaleResults ? (
            <button
              type="button"
              className={styles.primaryButton}
              disabled={isExportingPng}
              onClick={() => void onExportPng(exportContainerRef.current)}
            >
              <ImageDown
                size={18}
                strokeWidth={2.2}
                className={styles.buttonIcon}
                aria-hidden="true"
              />
              <span>{isExportingPng ? 'EXPORTING...' : 'EXPORT AS PNG'}</span>
            </button>
          ) : (
            <button type="button" className={styles.primaryButton} onClick={onNextEpisode}>
              <span>NEXT EPISODE</span>
              <ChevronRight
                size={18}
                strokeWidth={2.5}
                className={styles.buttonIcon}
                aria-hidden="true"
              />
            </button>
          )}
        </footer>
      </main>
    </div>
  );
}
