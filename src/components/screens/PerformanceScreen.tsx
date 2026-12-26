import { ChevronRight } from 'lucide-react';
import {
  buildPerformanceSummaryGroups,
  type Contestant,
  type EpisodeRecord,
  type ScoreBook,
} from '../../engine';
import { TierGroup } from '../common';
import { AppHeader } from '../layout';
import { resolveContestantsByIds } from './screenHelpers';
import styles from './EpisodeNarrative.module.css';

export interface PerformanceScreenProps {
  contestants: readonly Contestant[];
  episode: EpisodeRecord;
  scoreBook: ScoreBook;
  onHome: () => void;
  onNext: () => void;
}

/**
 * Performance Summary screen matching `design/3.jpeg`.
 * Renders only non-empty tiers in cast order with zero numeric scores.
 */
export function PerformanceScreen({
  contestants,
  episode,
  scoreBook,
  onHome,
  onNext,
}: PerformanceScreenProps) {
  const groups = buildPerformanceSummaryGroups(contestants, episode, scoreBook);

  return (
    <div className={styles.page}>
      <AppHeader variant="inner" title={`EPISODE ${episode.episodeNumber}`} onHome={onHome} />
      <main className={styles.main}>
        <div className={styles.stack}>
          {groups.map((group) => (
            <TierGroup
              key={group.tier}
              contestants={resolveContestantsByIds(contestants, group.contestantIds)}
              caption={group.caption}
              maxPerRow={4}
            />
          ))}
        </div>

        <footer className={styles.footer}>
          <button type="button" className={styles.nextButton} onClick={onNext}>
            <span>NEXT</span>
            <ChevronRight size={20} strokeWidth={2.5} aria-hidden="true" />
          </button>
        </footer>
      </main>
    </div>
  );
}
