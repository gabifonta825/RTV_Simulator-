import { useId, useRef } from 'react';
import { ModalDialog } from './ModalDialog';
import styles from './CascadeConfirmModal.module.css';

export interface CascadeConfirmModalProps {
  isOpen: boolean;
  episodeNumber: number;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Confirmation modal warning that changing an elimination triggers cascading re-simulation
 * across subsequent episodes and clears manual overrides after the edited episode (ADR-019).
 */
export function CascadeConfirmModal({
  isOpen,
  episodeNumber,
  onConfirm,
  onCancel,
}: CascadeConfirmModalProps) {
  const titleId = useId();
  const descriptionId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);

  return (
    <ModalDialog
      isOpen={isOpen}
      titleId={titleId}
      descriptionId={descriptionId}
      initialFocusRef={cancelRef}
      onClose={onCancel}
    >
      <h2 id={titleId} className={styles.heading}>
        Re-simulate later episodes?
      </h2>
      <p id={descriptionId} className={styles.description}>
        Changing this elimination in Episode {episodeNumber} will re-simulate later episodes and
        clear any manual overrides in episodes after Episode {episodeNumber}.
      </p>
      <div className={styles.actions}>
        <button type="button" className={styles.confirmButton} onClick={onConfirm}>
          YES, APPLY CHANGE
        </button>
        <button ref={cancelRef} type="button" className={styles.cancelButton} onClick={onCancel}>
          CANCEL
        </button>
      </div>
    </ModalDialog>
  );
}
