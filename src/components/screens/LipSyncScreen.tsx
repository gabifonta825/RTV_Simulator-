import { ChevronRight } from 'lucide-react';
import {
  buildLipSyncNarrative,
  type Contestant,
  type EpisodeRecord,
  type ScoreBook,
} from '../../engine';
import { TierGroup } from '../common';
import { AppHeader } from '../layout';
import { resolveContestantsByIds } from './screenHelpers';
import styles from './EpisodeNarrative.module.css';

export interface LipSyncScreenProps {
  contestants: readonly Contestant[];
  episode: EpisodeRecord;
  scoreBook: ScoreBook;
  onHome: () => void;
  onNext: () => void;
}

/**
 * Lip Sync screen matching `design/6.jpeg`.
 * Displays callout, grouped/split performance tier lines (no numeric scores), and shantay/sashay blocks.
 */
export function LipSyncScreen({
  contestants,
  episode,
  scoreBook,
  onHome,
  onNext,
}: LipSyncScreenProps) {
  const narrative = buildLipSyncNarrative(contestants, episode, scoreBook);
  const participants = resolveContestantsByIds(contestants, episode.lipSyncContestantIds);

  return (
    <div className={styles.page}>
      <AppHeader variant="inner" title={`EPISODE ${episode.episodeNumber}`} onHome={onHome} />
      <main className={styles.main}>
        <div className={styles.stack}>
          <TierGroup contestants={participants} caption={narrative.callout} maxPerRow={4} />
          <TierGroup contestants={participants} captions={narrative.tierLines} maxPerRow={4} />
          {narrative.shantay ? (
            <TierGroup
              contestants={resolveContestantsByIds(contestants, narrative.shantay.contestantIds)}
              caption={narrative.shantay.caption}
              maxPerRow={4}
            />
          ) : null}
          {narrative.sashay ? (
            <TierGroup
              contestants={resolveContestantsByIds(contestants, narrative.sashay.contestantIds)}
              caption={narrative.sashay.caption}
              maxPerRow={4}
            />
          ) : null}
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
