import { ChevronRight, Crown } from 'lucide-react';
import { buildFinaleNarrative, type Contestant, type FinaleResult } from '../../engine';
import { TierGroup } from '../common';
import { AppHeader } from '../layout';
import { resolveContestantsByIds } from './screenHelpers';
import styles from './FinaleScreen.module.css';

export type FinaleNarrativeScreenKind = 'finale_finalists' | 'finale_lipsync' | 'finale_crowning';

export interface FinaleScreenProps {
  screen: FinaleNarrativeScreenKind;
  contestants: readonly Contestant[];
  finale: FinaleResult;
  onHome: () => void;
  onNext: () => void;
}

/** Season Finale narrative screens (Finalists, optional Final Lip Sync with no scores, Crowning). */
export function FinaleScreen({ screen, contestants, finale, onHome, onNext }: FinaleScreenProps) {
  const narrative = buildFinaleNarrative(contestants, finale);
  const finalists = resolveContestantsByIds(contestants, finale.finalistIds);
  const lipSyncParticipants = resolveContestantsByIds(
    contestants,
    finale.finalLipSyncParticipantIds,
  );
  const winner = resolveContestantsByIds(contestants, [finale.winnerId]);

  return (
    <div className={styles.page}>
      <AppHeader variant="inner" title="SEASON FINALE" onHome={onHome} />
      <main className={styles.main}>
        {screen === 'finale_finalists' ? (
          <div className={styles.stack}>
            <h2 className={styles.bannerTitle}>{narrative.header}</h2>
            <TierGroup contestants={finalists} caption={narrative.finalistsLine} maxPerRow={4} />
          </div>
        ) : null}

        {screen === 'finale_lipsync' && narrative.finalLipSync ? (
          <div className={styles.stack}>
            <TierGroup
              contestants={lipSyncParticipants}
              caption={narrative.finalLipSync.callout}
              maxPerRow={4}
            />
            <TierGroup
              contestants={lipSyncParticipants}
              captions={narrative.finalLipSync.tierLines}
              maxPerRow={4}
            />
          </div>
        ) : null}

        {screen === 'finale_crowning' ? (
          <div className={styles.stack}>
            <span className={styles.crownWrap} aria-hidden="true">
              <Crown size={28} strokeWidth={2.2} aria-hidden="true" />
            </span>
            <TierGroup
              contestants={winner}
              caption={narrative.crowningLine}
              avatarSize="lg"
              maxPerRow={1}
            />
          </div>
        ) : null}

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
