import { FileText, Upload } from 'lucide-react';
import { useRef, type ChangeEvent } from 'react';
import type { PersistenceError } from '../../persistence';
import { AlertBanner } from '../common';
import { AppHeader } from '../layout';
import styles from './StartingPage.module.css';

export interface StartingPageProps {
  loadError: PersistenceError | null;
  isLoadingSave: boolean;
  onLoadFile: (file: File) => void | Promise<unknown>;
  onClearLoadError: () => void;
  onStartNew: () => void;
}

/** Starting Page faithfully matching `design/1.jpeg` with disabled Home icon and load error banner. */
export function StartingPage({
  loadError,
  isLoadingSave,
  onLoadFile,
  onClearLoadError,
  onStartNew,
}: StartingPageProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleLoadClick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    void onLoadFile(file);
  };

  return (
    <div className={styles.page}>
      <AppHeader variant="start" />
      <main className={styles.main}>
        {loadError ? (
          <AlertBanner
            message={loadError.message}
            onDismiss={onClearLoadError}
            dismissLabel="Dismiss load error"
          />
        ) : null}

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          aria-label="Load simulation save file"
          className={styles.srOnly}
          tabIndex={-1}
          disabled={isLoadingSave}
          onChange={handleFileChange}
        />

        <div className={styles.cardGrid}>
          <button
            type="button"
            className={styles.card}
            disabled={isLoadingSave}
            onClick={handleLoadClick}
          >
            <Upload size={44} strokeWidth={2} className={styles.cardIcon} aria-hidden="true" />
            <span className={styles.cardLabel}>
              {isLoadingSave ? 'LOADING...' : 'LOAD A SIMULATION'}
            </span>
          </button>

          <button
            type="button"
            className={`${styles.card} ${styles.primaryCard}`}
            disabled={isLoadingSave}
            onClick={onStartNew}
          >
            <FileText size={44} strokeWidth={2} className={styles.cardIcon} aria-hidden="true" />
            <span className={styles.cardLabel}>START A NEW SIMULATION</span>
          </button>
        </div>
      </main>
    </div>
  );
}
