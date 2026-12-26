import { ChevronRight } from 'lucide-react';
import { buildSafeAnnouncement, type Contestant, type EpisodeRecord } from '../../engine';
import { TierGroup } from '../common';
import { AppHeader } from '../layout';
import { resolveContestantsByIds } from './screenHelpers';
import styles from './EpisodeNarrative.module.css';

export interface SafeScreenProps {
  contestants: readonly Contestant[];
  episode: EpisodeRecord;
  onHome: () => void;
  onNext: () => void;
}

/** SAFE Announcement screen matching `design/4.jpeg` (auto-skipped when 0 SAFE). */
export function SafeScreen({ contestants, episode, onHome, onNext }: SafeScreenProps) {
  const safeGroup = buildSafeAnnouncement(contestants, episode);

  return (
    <div className={styles.page}>
      <AppHeader variant="inner" title={`EPISODE ${episode.episodeNumber}`} onHome={onHome} />
      <main className={styles.main}>
        <div className={styles.stack}>
          {safeGroup ? (
            <TierGroup
              contestants={resolveContestantsByIds(contestants, safeGroup.contestantIds)}
              caption={safeGroup.caption}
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
