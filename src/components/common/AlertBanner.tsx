import { AlertCircle, X } from 'lucide-react';
import styles from './AlertBanner.module.css';

export interface AlertBannerProps {
  message: string;
  onDismiss: () => void;
  dismissLabel?: string;
  className?: string;
}

/** Dismissible inline error alert banner styled with danger tokens (ADR-020). */
export function AlertBanner({
  message,
  onDismiss,
  dismissLabel = 'Dismiss error',
  className,
}: AlertBannerProps) {
  const bannerClassName = className ? `${styles.banner} ${className}` : styles.banner;

  return (
    <div role="alert" className={bannerClassName}>
      <div className={styles.content}>
        <AlertCircle size={18} strokeWidth={2} className={styles.icon} aria-hidden="true" />
        <p className={styles.message}>{message}</p>
      </div>
      <button
        type="button"
        className={styles.dismiss}
        onClick={onDismiss}
        aria-label={dismissLabel}
      >
        <X size={16} strokeWidth={2.5} aria-hidden="true" />
      </button>
    </div>
  );
}
