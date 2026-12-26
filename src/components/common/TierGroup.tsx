import type { CSSProperties } from 'react';
import type { Contestant } from '../../engine';
import { ContestantAvatar, type AvatarSize } from './ContestantAvatar';
import styles from './TierGroup.module.css';

export interface TierGroupProps {
  contestants: readonly Contestant[];
  caption?: string;
  captions?: readonly string[];
  maxPerRow?: number;
  avatarSize?: AvatarSize;
  showNames?: boolean;
  className?: string;
}

/**
 * Centered portrait row/grid paired with one or more narrative captions beneath.
 * Preserves the caller's exact contestant ordering (no sorting) so non-spoiler rules hold.
 * Displays subtle centered names under each portrait frame by default (ADR-018).
 */
export function TierGroup({
  contestants,
  caption,
  captions,
  maxPerRow = 4,
  avatarSize = 'md',
  showNames = true,
  className,
}: TierGroupProps) {
  const captionLines = captions ?? (caption ? [caption] : []);
  if (contestants.length === 0 && captionLines.length === 0) {
    return null;
  }

  const groupClassName = className ? `${styles.group} ${className}` : styles.group;
  const gridStyle = { '--max-per-row': String(maxPerRow) } as CSSProperties;

  return (
    <div className={groupClassName}>
      {contestants.length > 0 ? (
        <div
          className={styles.portraits}
          style={gridStyle}
          data-max-per-row={maxPerRow}
          data-avatar-size={avatarSize}
        >
          {contestants.map((contestant) => (
            <figure key={contestant.id} className={styles.item}>
              <ContestantAvatar
                name={contestant.name}
                photoDataUrl={contestant.photoDataUrl}
                size={avatarSize}
                decorative={showNames}
              />
              {showNames ? (
                <figcaption className={styles.name} title={contestant.name}>
                  {contestant.name}
                </figcaption>
              ) : null}
            </figure>
          ))}
        </div>
      ) : null}

      {captionLines.length > 0 ? (
        <div className={styles.captions}>
          {captionLines.map((line, index) => (
            <p key={index} className={styles.caption}>
              {line}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}
