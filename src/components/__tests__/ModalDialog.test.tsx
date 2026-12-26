import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ModalDialog } from '../modals/ModalDialog';

function DialogHarness({
  initialOpen = false,
  onClose = vi.fn(),
  focusSecond = false,
}: {
  initialOpen?: boolean;
  onClose?: () => void;
  focusSecond?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(initialOpen);
  const secondRef = useRef<HTMLButtonElement>(null);

  return (
    <div>
      <button type="button" onClick={() => setIsOpen(true)}>
        Open Dialog
      </button>
      <ModalDialog
        isOpen={isOpen}
        titleId="test-dialog-title"
        descriptionId="test-dialog-desc"
        initialFocusRef={focusSecond ? secondRef : undefined}
        onClose={() => {
          onClose();
          setIsOpen(false);
        }}
      >
        <h2 id="test-dialog-title">Confirm Action</h2>
        <p id="test-dialog-desc">Please choose an option.</p>
        <button type="button">First Button</button>
        <button ref={secondRef} type="button">
          Second Button
        </button>
      </ModalDialog>
    </div>
  );
}

describe('ModalDialog', () => {
  it('renders nothing when isOpen is false', () => {
    render(<DialogHarness initialOpen={false} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('portals an aria-modal dialog into document.body with labelledby and describedby', () => {
    const { container } = render(<DialogHarness initialOpen={true} />);

    const dialog = screen.getByRole('dialog', { name: 'Confirm Action' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAttribute('aria-labelledby', 'test-dialog-title');
    expect(dialog).toHaveAttribute('aria-describedby', 'test-dialog-desc');
    expect(container.contains(dialog)).toBe(false);
    expect(document.body.contains(dialog)).toBe(true);
  });

  it('focuses initialFocusRef (or first focusable element), locks body scroll, and restores both on close', async () => {
    const user = userEvent.setup();
    render(<DialogHarness initialOpen={false} focusSecond={true} />);

    const opener = screen.getByRole('button', { name: 'Open Dialog' });
    await user.click(opener);

    expect(document.body.style.overflow).toBe('hidden');
    expect(screen.getByRole('button', { name: 'Second Button' })).toHaveFocus();

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');
    expect(opener).toHaveFocus();
  });

  it('traps Tab and Shift+Tab focus inside the dialog', async () => {
    const user = userEvent.setup();
    render(<DialogHarness initialOpen={true} />);

    const first = screen.getByRole('button', { name: 'First Button' });
    const second = screen.getByRole('button', { name: 'Second Button' });

    expect(first).toHaveFocus();

    await user.keyboard('{Tab}');
    expect(second).toHaveFocus();

    await user.keyboard('{Tab}');
    expect(first).toHaveFocus();

    await user.keyboard('{Shift>}{Tab}{/Shift}');
    expect(second).toHaveFocus();
  });

  it('calls onClose on Escape', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<DialogHarness initialOpen={true} onClose={onClose} />);

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does NOT call onClose when clicking the dimmed backdrop (ADR-019)', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<DialogHarness initialOpen={true} onClose={onClose} />);

    const backdrop = document.querySelector('[data-modal-backdrop="true"]');
    expect(backdrop).not.toBeNull();
    await user.click(backdrop as Element);

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
