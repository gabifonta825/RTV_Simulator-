import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { Placement } from '../../engine';
import { PlacementEditPopover } from '../common/PlacementEditPopover';

function PopoverHarness({
  initialOpen = true,
  currentPlacement = 'SAFE',
  onSelect = vi.fn(),
  onClose = vi.fn(),
}: {
  initialOpen?: boolean;
  currentPlacement?: Placement;
  onSelect?: (placement: Placement) => void;
  onClose?: () => void;
}) {
  const [isOpen, setIsOpen] = useState(initialOpen);
  const anchorRef = useRef<HTMLButtonElement>(null);

  return (
    <div>
      <button ref={anchorRef} type="button" onClick={() => setIsOpen(true)}>
        Trigger Cell
      </button>
      <button type="button">Outside Button</button>
      <PlacementEditPopover
        isOpen={isOpen}
        contestantName="Jinkx"
        episodeNumber={3}
        currentPlacement={currentPlacement}
        anchorRef={anchorRef}
        onSelect={(placement) => {
          onSelect(placement);
        }}
        onClose={() => {
          onClose();
          setIsOpen(false);
        }}
      />
    </div>
  );
}

describe('PlacementEditPopover', () => {
  it('renders nothing when isOpen is false', () => {
    render(<PopoverHarness initialOpen={false} />);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('portals a labeled menu with all 6 placements, checks current, and focuses it on open', () => {
    const { container } = render(<PopoverHarness currentPlacement="LOW" />);

    const menu = screen.getByRole('menu', { name: 'Edit placement for Jinkx, Episode 3' });
    expect(menu.parentElement).toBe(document.body);
    expect(container.contains(menu)).toBe(false);

    const items = within(menu).getAllByRole('menuitemradio');
    expect(items.map((el) => el.textContent?.trim())).toEqual([
      'WIN',
      'HIGH',
      'SAFE',
      'LOW',
      'BTM 2',
      'ELIM',
    ]);

    expect(items[3]).toHaveAttribute('aria-checked', 'true');
    expect(items[3]).toHaveFocus();
    items.forEach((item, idx) => {
      if (idx !== 3) {
        expect(item).toHaveAttribute('aria-checked', 'false');
      }
    });
  });

  it('calls onSelect and onClose when selecting a different placement', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const onClose = vi.fn();

    render(<PopoverHarness currentPlacement="SAFE" onSelect={onSelect} onClose={onClose} />);

    await user.click(screen.getByRole('menuitemradio', { name: 'WIN' }));

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith('WIN');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes without calling onSelect when selecting the already-current placement', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const onClose = vi.fn();

    render(<PopoverHarness currentPlacement="HIGH" onSelect={onSelect} onClose={onClose} />);

    await user.click(screen.getByRole('menuitemradio', { name: 'HIGH' }));

    expect(onSelect).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Trigger Cell' })).toHaveFocus();
  });

  it('supports ArrowDown, ArrowUp wrapping, Home, End, and Enter keyboard navigation', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const onClose = vi.fn();

    render(<PopoverHarness currentPlacement="WIN" onSelect={onSelect} onClose={onClose} />);

    const win = screen.getByRole('menuitemradio', { name: 'WIN' });
    const high = screen.getByRole('menuitemradio', { name: 'HIGH' });
    const elim = screen.getByRole('menuitemradio', { name: 'ELIM' });

    expect(win).toHaveFocus();

    await user.keyboard('{ArrowUp}');
    expect(elim).toHaveFocus();

    await user.keyboard('{ArrowDown}');
    expect(win).toHaveFocus();

    await user.keyboard('{End}');
    expect(elim).toHaveFocus();

    await user.keyboard('{Home}');
    expect(win).toHaveFocus();

    await user.keyboard('{ArrowDown}');
    expect(high).toHaveFocus();

    await user.keyboard('{Enter}');
    expect(onSelect).toHaveBeenCalledWith('HIGH');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes and restores focus to the anchor button on Escape', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(<PopoverHarness currentPlacement="SAFE" onClose={onClose} />);

    const trigger = screen.getByRole('button', { name: 'Trigger Cell' });
    await user.keyboard('{Escape}');

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(trigger).toHaveFocus();
  });

  it('closes when pressing Tab', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(<PopoverHarness currentPlacement="SAFE" onClose={onClose} />);

    await user.keyboard('{Tab}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes on outside mousedown but ignores mousedown inside popover or anchor', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(<PopoverHarness currentPlacement="SAFE" onClose={onClose} />);

    const trigger = screen.getByRole('button', { name: 'Trigger Cell' });
    const outside = screen.getByRole('button', { name: 'Outside Button' });

    await user.pointer({ target: trigger, keys: '[MouseLeft>]' });
    await user.pointer({ target: trigger, keys: '[/MouseLeft]' });
    expect(onClose).not.toHaveBeenCalled();

    const menu = screen.getByRole('menu', { name: 'Edit placement for Jinkx, Episode 3' });
    await user.pointer({ target: menu, keys: '[MouseLeft>]' });
    await user.pointer({ target: menu, keys: '[/MouseLeft]' });
    expect(onClose).not.toHaveBeenCalled();

    await user.click(outside);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
