import { ChevronRight } from 'lucide-react';
import { buildCritiquesSummary, type Contestant, type EpisodeRecord } from '../../engine';
import { TierGroup } from '../common';
import { AppHeader } from '../layout';
import { resolveContestantsByIds } from './screenHelpers';
import styles from './EpisodeNarrative.module.css';

export interface CritiquesScreenProps {
  contestants: readonly Contestant[];
  episode: EpisodeRecord;
  onHome: () => void;
  onNext: () => void;
}

/** Critiques, WIN & BTM 2 screen matching `design/5.jpeg` (omits empty blocks gracefully). */
export function CritiquesScreen({ contestants, episode, onHome, onNext }: CritiquesScreenProps) {
  const summary = buildCritiquesSummary(contestants, episode);
  const blocks = [summary.positive, summary.negative, summary.winners, summary.bottom].filter(
    (block) => block !== null,
  );

  return (
    <div className={styles.page}>
      <AppHeader variant="inner" title={`EPISODE ${episode.episodeNumber}`} onHome={onHome} />
      <main className={styles.main}>
        <div className={styles.stack}>
          {blocks.map((block, index) => (
            <TierGroup
              key={index}
              contestants={resolveContestantsByIds(contestants, block.contestantIds)}
              caption={block.caption}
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
