import { Check } from 'lucide-react';
import { useId, useRef } from 'react';
import { ModalDialog } from './ModalDialog';
import styles from './HomeConfirmModal.module.css';

export interface HomeConfirmModalProps {
  isOpen: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Confirmation modal shown before discarding active state to return to the Starting Page.
 * Copy matches `design/Home_button.jpeg` and `SPEC.md` 2.4 verbatim.
 */
export function HomeConfirmModal({ isOpen, onConfirm, onCancel }: HomeConfirmModalProps) {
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
        Are you sure you want to return to the starting page?
      </h2>
      <p id={descriptionId} className={styles.description}>
        (You can&apos;t load the same simulation again if you haven&apos;t saved it)
      </p>
      <div className={styles.actions}>
        <button type="button" className={styles.confirmButton} onClick={onConfirm}>
          <span>YES, RETURN</span>
          <Check size={16} strokeWidth={2.5} aria-hidden="true" />
        </button>
        <button ref={cancelRef} type="button" className={styles.cancelButton} onClick={onCancel}>
          NO, GO BACK
        </button>
      </div>
    </ModalDialog>
  );
}
