import { ChevronDown, ChevronUp, Upload, X } from 'lucide-react';
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { MAX_CONTESTANTS, MIN_CONTESTANTS, type ImageProcessingError } from '../../persistence';
import { validateSettingsDraft, type SettingsDraftState, type SettingsRowError } from '../../state';
import { AlertBanner, ContestantAvatar } from '../common';
import { AppHeader } from '../layout';
import styles from './SettingsPage.module.css';

export interface SettingsPageProps {
  settings: SettingsDraftState;
  photoErrors: Record<number, ImageProcessingError>;
  onHome: () => void;
  onSetContestantCount: (count: number) => void;
  onUpdateContestantName: (index: number, name: string) => void;
  onUploadPhoto: (index: number, file: File) => void | Promise<unknown>;
  onRemovePhoto: (index: number) => void;
  onClearPhotoError: (index: number) => void;
  onStartSimulation: () => void;
}

/**
 * Settings screen matching `design/2.jpeg` with dynamic 8..18 rows, inline validation,
 * client-side photo upload/preview/remove, and START SIMULATION disabled while invalid (ADR-020).
 */
export function SettingsPage({
  settings,
  photoErrors,
  onHome,
  onSetContestantCount,
  onUpdateContestantName,
  onUploadPhoto,
  onRemovePhoto,
  onClearPhotoError,
  onStartSimulation,
}: SettingsPageProps) {
  const [touchedRows, setTouchedRows] = useState<Record<number, boolean>>({});
  const [countInputText, setCountInputText] = useState<string | null>(null);
  const fileInputRefs = useRef<Array<HTMLInputElement | null>>([]);

  const liveErrors = validateSettingsDraft(settings);
  const isValid = liveErrors.length === 0;
  const visibleRows = settings.rows.slice(0, settings.contestantCount);

  const errorsByIndex = new Map<number, SettingsRowError[]>();
  for (const error of liveErrors) {
    const showImmediately = error.code !== 'required' || touchedRows[error.index] === true;
    if (!showImmediately) continue;
    const list = errorsByIndex.get(error.index);
    if (list) {
      list.push(error);
    } else {
      errorsByIndex.set(error.index, [error]);
    }
  }

  const handleCountBlur = () => {
    if (countInputText === null) return;
    const parsed = Number.parseInt(countInputText, 10);
    setCountInputText(null);
    if (Number.isFinite(parsed)) {
      onSetContestantCount(parsed);
    }
  };

  const handleCountChange = (event: ChangeEvent<HTMLInputElement>) => {
    const raw = event.target.value;
    setCountInputText(raw);
    const parsed = Number.parseInt(raw, 10);
    if (Number.isFinite(parsed) && parsed >= MIN_CONTESTANTS && parsed <= MAX_CONTESTANTS) {
      onSetContestantCount(parsed);
    }
  };

  const handleStepCount = (delta: number) => {
    setCountInputText(null);
    onSetContestantCount(settings.contestantCount + delta);
  };

  const handleFileChange = (index: number, event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    void onUploadPhoto(index, file);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isValid) return;
    onStartSimulation();
  };

  return (
    <div className={styles.page}>
      <AppHeader variant="inner" title="SETTINGS" showSettingsIcon={true} onHome={onHome} />
      <main className={styles.main}>
        <form className={styles.form} onSubmit={handleSubmit} noValidate>
          <div className={styles.countBar}>
            <label htmlFor="contestant-count" className={styles.countLabel}>
              <span className={styles.requiredMark} aria-hidden="true">
                *
              </span>
              Number of contestants:
            </label>
            <div className={styles.stepper}>
              <input
                id="contestant-count"
                type="text"
                inputMode="numeric"
                className={styles.countInput}
                value={countInputText ?? String(settings.contestantCount)}
                onChange={handleCountChange}
                onBlur={handleCountBlur}
                aria-label="Number of contestants"
              />
              <div className={styles.stepperButtons}>
                <button
                  type="button"
                  className={styles.stepperButton}
                  aria-label="Increase number of contestants"
                  disabled={settings.contestantCount >= MAX_CONTESTANTS}
                  onClick={() => handleStepCount(1)}
                >
                  <ChevronUp size={14} strokeWidth={2.5} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={styles.stepperButton}
                  aria-label="Decrease number of contestants"
                  disabled={settings.contestantCount <= MIN_CONTESTANTS}
                  onClick={() => handleStepCount(-1)}
                >
                  <ChevronDown size={14} strokeWidth={2.5} aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          <ul className={styles.rows}>
            {visibleRows.map((row, index) => {
              const rowNumber = index + 1;
              const inputId = `contestant-name-${rowNumber}`;
              const errorId = `contestant-error-${rowNumber}`;
              const rowErrors = errorsByIndex.get(index) ?? [];
              const photoError = photoErrors[index];
              const displayName = row.name.trim() || `Contestant ${rowNumber}`;

              return (
                <li key={rowNumber} className={styles.row}>
                  <div className={styles.rowMain}>
                    <div className={styles.nameGroup}>
                      <label htmlFor={inputId} className={styles.rowLabel}>
                        {rowNumber} - Name
                      </label>
                      <input
                        id={inputId}
                        type="text"
                        className={styles.nameInput}
                        value={row.name}
                        aria-invalid={rowErrors.length > 0}
                        aria-describedby={rowErrors.length > 0 ? errorId : undefined}
                        onChange={(event) => onUpdateContestantName(index, event.target.value)}
                        onBlur={() =>
                          setTouchedRows((current) =>
                            current[index] ? current : { ...current, [index]: true },
                          )
                        }
                      />
                    </div>

                    <div className={styles.photoGroup}>
                      <span className={styles.photoText}>Photo</span>
                      <ContestantAvatar
                        name={displayName}
                        photoDataUrl={row.photoDataUrl}
                        size="sm"
                        decorative={true}
                      />
                      <input
                        ref={(el) => {
                          fileInputRefs.current[index] = el;
                        }}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        aria-label={`Upload photo for contestant ${rowNumber}`}
                        className={styles.srOnly}
                        tabIndex={-1}
                        onChange={(event) => handleFileChange(index, event)}
                      />
                      <button
                        type="button"
                        className={styles.uploadButton}
                        aria-label={`Choose photo for contestant ${rowNumber}`}
                        onClick={() => fileInputRefs.current[index]?.click()}
                      >
                        <Upload size={16} strokeWidth={2} aria-hidden="true" />
                      </button>
                      {row.photoDataUrl ? (
                        <button
                          type="button"
                          className={styles.removePhotoButton}
                          aria-label={`Remove photo for contestant ${rowNumber}`}
                          onClick={() => onRemovePhoto(index)}
                        >
                          <X size={14} strokeWidth={2.5} aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {rowErrors.length > 0 ? (
                    <div id={errorId}>
                      {rowErrors.map((error) => (
                        <p key={`${error.code}-${error.index}`} className={styles.rowError}>
                          {error.message}
                        </p>
                      ))}
                    </div>
                  ) : null}

                  {photoError ? (
                    <AlertBanner
                      message={photoError.message}
                      onDismiss={() => onClearPhotoError(index)}
                      dismissLabel={`Dismiss photo error for contestant ${rowNumber}`}
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>

          <div className={styles.footer}>
            {!isValid ? (
              <p className={styles.helperText}>
                Enter a unique name (1–40 characters) for all {settings.contestantCount} contestants
                to start.
              </p>
            ) : null}
            <button type="submit" className={styles.startButton} disabled={!isValid}>
              START SIMULATION
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}
