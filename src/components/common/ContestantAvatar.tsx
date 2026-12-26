import { useState } from 'react';
import styles from './ContestantAvatar.module.css';

export type AvatarSize = 'sm' | 'md' | 'lg';

export interface ContestantAvatarProps {
  name: string;
  photoDataUrl?: string;
  size?: AvatarSize;
  decorative?: boolean;
  className?: string;
}

/**
 * Square double-bordered matte portrait frame matching `design/3.jpeg`–`7.jpeg` (ADR-018).
 * Falls back to a built-in geometric head-and-shoulders silhouette SVG when no photo is provided
 * or when image loading fails.
 */
export function ContestantAvatar({
  name,
  photoDataUrl,
  size = 'md',
  decorative = false,
  className,
}: ContestantAvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showPhoto = Boolean(photoDataUrl && failedSrc !== photoDataUrl);
  const frameClassName = className ? `${styles.frame} ${className}` : styles.frame;

  return (
    <span className={frameClassName} data-size={size}>
      <span className={styles.inner}>
        {showPhoto ? (
          <img
            src={photoDataUrl}
            alt={decorative ? '' : name}
            className={styles.photo}
            onError={() => setFailedSrc(photoDataUrl ?? null)}
          />
        ) : (
          <svg
            viewBox="0 0 64 64"
            className={styles.silhouette}
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            role={decorative ? undefined : 'img'}
            aria-label={decorative ? undefined : name}
            aria-hidden={decorative ? true : undefined}
          >
            <circle cx="32" cy="24" r="10.5" fill="var(--color-surface)" />
            <path d="M14 54c0-10.5 8-17 18-17s18 6.5 18 17" fill="var(--color-surface)" />
          </svg>
        )}
      </span>
    </span>
  );
}
