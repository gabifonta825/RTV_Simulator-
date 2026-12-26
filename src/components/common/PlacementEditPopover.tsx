import { Check } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import type { Placement } from '../../engine';
import { EDITABLE_PLACEMENTS } from './placementOptions';
import styles from './PlacementEditPopover.module.css';

export interface PlacementEditPopoverProps {
  isOpen: boolean;
  contestantName: string;
  episodeNumber: number;
  currentPlacement: Placement;
  anchorRef?: RefObject<HTMLElement | null>;
  onSelect: (placement: Placement) => void;
  onClose: () => void;
}

interface PopoverCoords {
  top: number;
  left: number;
}

const VIEWPORT_MARGIN = 8;
const ANCHOR_OFFSET = 4;

/**
 * Keyboard-accessible inline placement editor rendered in a portal when anchored,
 * so it escapes horizontally scrolling Results table containers.
 */
export function PlacementEditPopover({
  isOpen,
  contestantName,
  episodeNumber,
  currentPlacement,
  anchorRef,
  onSelect,
  onClose,
}: PlacementEditPopoverProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [coords, setCoords] = useState<PopoverCoords>({
    top: VIEWPORT_MARGIN,
    left: VIEWPORT_MARGIN,
  });

  const closeAndRestoreFocus = useCallback(() => {
    onClose();
    anchorRef?.current?.focus();
  }, [anchorRef, onClose]);

  const updatePosition = useCallback(() => {
    const anchor = anchorRef?.current;
    const menu = menuRef.current;
    if (!anchor || !menu) return;

    const anchorRect = anchor.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();

    const maxLeft = Math.max(VIEWPORT_MARGIN, window.innerWidth - menuRect.width - VIEWPORT_MARGIN);
    const left = Math.min(Math.max(VIEWPORT_MARGIN, anchorRect.left), maxLeft);

    const spaceBelow = window.innerHeight - anchorRect.bottom - VIEWPORT_MARGIN;
    const placeAbove =
      spaceBelow < menuRect.height + ANCHOR_OFFSET &&
      anchorRect.top - VIEWPORT_MARGIN > menuRect.height + ANCHOR_OFFSET;

    const rawTop = placeAbove
      ? anchorRect.top - menuRect.height - ANCHOR_OFFSET
      : anchorRect.bottom + ANCHOR_OFFSET;
    const maxTop = Math.max(
      VIEWPORT_MARGIN,
      window.innerHeight - menuRect.height - VIEWPORT_MARGIN,
    );
    const top = Math.min(Math.max(VIEWPORT_MARGIN, rawTop), maxTop);

    setCoords({ top, left });
  }, [anchorRef]);

  useLayoutEffect(() => {
    if (!isOpen || !anchorRef) return;
    updatePosition();

    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isOpen, anchorRef, updatePosition]);

  useEffect(() => {
    if (!isOpen) return;
    const activeIndex = EDITABLE_PLACEMENTS.indexOf(currentPlacement);
    const targetIndex = activeIndex >= 0 ? activeIndex : 0;
    optionRefs.current[targetIndex]?.focus();
  }, [isOpen, currentPlacement]);

  useEffect(() => {
    if (!isOpen) return;
    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (menuRef.current?.contains(target)) return;
      if (anchorRef?.current?.contains(target)) return;
      onClose();
    };

    document.addEventListener('mousedown', handleMouseDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
    };
  }, [isOpen, anchorRef, onClose]);

  if (!isOpen) {
    return null;
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const count = EDITABLE_PLACEMENTS.length;
    const activeEl = document.activeElement;
    const currentIndex = optionRefs.current.findIndex((el) => el === activeEl);

    switch (event.key) {
      case 'ArrowDown': {
        event.preventDefault();
        const nextIndex = currentIndex >= 0 ? (currentIndex + 1) % count : 0;
        optionRefs.current[nextIndex]?.focus();
        break;
      }
      case 'ArrowUp': {
        event.preventDefault();
        const prevIndex = currentIndex >= 0 ? (currentIndex - 1 + count) % count : count - 1;
        optionRefs.current[prevIndex]?.focus();
        break;
      }
      case 'Home':
        event.preventDefault();
        optionRefs.current[0]?.focus();
        break;
      case 'End':
        event.preventDefault();
        optionRefs.current[count - 1]?.focus();
        break;
      case 'Escape':
        event.preventDefault();
        closeAndRestoreFocus();
        break;
      case 'Tab':
        onClose();
        break;
      default:
        break;
    }
  };

  const handleSelect = (placement: Placement) => {
    if (placement === currentPlacement) {
      closeAndRestoreFocus();
      return;
    }
    onSelect(placement);
    onClose();
  };

  const shouldPortal = anchorRef !== undefined && typeof document !== 'undefined';
  const menuClassName = shouldPortal ? `${styles.menu} ${styles.menuFixed}` : styles.menu;
  const menuStyle = shouldPortal ? { top: coords.top, left: coords.left } : undefined;

  const menu = (
    <div
      ref={menuRef}
      role="menu"
      aria-label={`Edit placement for ${contestantName}, Episode ${episodeNumber}`}
      className={menuClassName}
      style={menuStyle}
      onKeyDown={handleKeyDown}
    >
      {EDITABLE_PLACEMENTS.map((placement, index) => {
        const isCurrent = placement === currentPlacement;
        return (
          <button
            key={placement}
            ref={(el) => {
              optionRefs.current[index] = el;
            }}
            type="button"
            role="menuitemradio"
            aria-checked={isCurrent}
            tabIndex={isCurrent ? 0 : -1}
            className={styles.option}
            data-placement={placement}
            onClick={() => handleSelect(placement)}
          >
            <span>{placement}</span>
            {isCurrent ? (
              <Check size={14} strokeWidth={2.5} className={styles.checkIcon} aria-hidden="true" />
            ) : null}
          </button>
        );
      })}
    </div>
  );

  if (shouldPortal) {
    return createPortal(menu, document.body);
  }

  return menu;
}
