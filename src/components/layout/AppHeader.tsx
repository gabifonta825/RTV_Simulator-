import { Home, Settings } from 'lucide-react';
import styles from './AppHeader.module.css';

export type AppHeaderProps =
  | { variant: 'start' }
  | {
      variant: 'inner';
      title: string;
      showSettingsIcon?: boolean;
      onHome: () => void;
    };

/**
 * Shared header matching `design/1.jpeg` (Starting Page) and `design/2.jpeg`–`7.jpeg` (inner screens).
 * Inner layout stays single-row down to 360px with compact 2-line `RPDR / SIMULATOR` branding (ADR-018).
 */
export function AppHeader(props: AppHeaderProps) {
  if (props.variant === 'start') {
    return (
      <header className={styles.startHeader}>
        <h1 className={styles.startTitle}>DRAG RACE SIMULATOR</h1>
        <div className={styles.startSubheader}>
          <button type="button" className={styles.homeButton} disabled aria-label="Home">
            <Home size={20} strokeWidth={2} aria-hidden="true" />
          </button>
          <span className={styles.startSubtitle}>STARTING PAGE</span>
        </div>
      </header>
    );
  }

  return (
    <header className={styles.innerHeader}>
      <button type="button" className={styles.homeButton} onClick={props.onHome} aria-label="Home">
        <Home size={20} strokeWidth={2} aria-hidden="true" />
      </button>
      <h1 className={styles.innerTitle}>
        <span>{props.title}</span>
        {props.showSettingsIcon ? (
          <Settings size={20} strokeWidth={2} className={styles.settingsIcon} aria-hidden="true" />
        ) : null}
      </h1>
      <div className={styles.brandBadge}>
        RPDR <br />
        SIMULATOR
      </div>
    </header>
  );
}
