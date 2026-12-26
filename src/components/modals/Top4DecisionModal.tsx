import { useId, useRef } from 'react';
import { TOP4_PROMPT_COPY, type Top4Decision } from '../../engine';
import { ModalDialog } from './ModalDialog';
import styles from './Top4DecisionModal.module.css';

export interface Top4DecisionModalProps {
  isOpen: boolean;
  onChoose: (decision: Top4Decision) => void;
  onCancel: () => void;
}

/**
 * Permanent Top 4 conclusion modal shown only when entering an episode with 4 active
 * contestants and `top4Decision` unset. Includes an explicit Cancel button (ADR-017, ADR-019).
 */
export function Top4DecisionModal({ isOpen, onChoose, onCancel }: Top4DecisionModalProps) {
  const titleId = useId();
  const descriptionId = useId();
  const top3Ref = useRef<HTMLButtonElement>(null);

  return (
    <ModalDialog
      isOpen={isOpen}
      titleId={titleId}
      descriptionId={descriptionId}
      initialFocusRef={top3Ref}
      onClose={onCancel}
    >
      <h2 id={titleId} className={styles.heading}>
        {TOP4_PROMPT_COPY.prompt}
      </h2>
      <p id={descriptionId} className={styles.description}>
        This choice is permanent for the rest of this season.
      </p>
      <div className={styles.options}>
        <button
          ref={top3Ref}
          type="button"
          className={styles.primaryOption}
          onClick={() => onChoose('top3')}
        >
          {TOP4_PROMPT_COPY.top3Option}
        </button>
        <button type="button" className={styles.secondaryOption} onClick={() => onChoose('top4')}>
          {TOP4_PROMPT_COPY.top4Option}
        </button>
        <button type="button" className={styles.cancelButton} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </ModalDialog>
  );
}
