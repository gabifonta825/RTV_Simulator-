import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { HomeConfirmModal } from '../modals/HomeConfirmModal';

describe('HomeConfirmModal', () => {
  it('renders nothing when isOpen is false', () => {
    render(<HomeConfirmModal isOpen={false} onConfirm={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('renders the exact wireframe copy and focuses NO, GO BACK initially', () => {
    render(<HomeConfirmModal isOpen={true} onConfirm={vi.fn()} onCancel={vi.fn()} />);

    const dialog = screen.getByRole('dialog', {
      name: 'Are you sure you want to return to the starting page?',
    });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(
      screen.getByText("(You can't load the same simulation again if you haven't saved it)"),
    ).toBeInTheDocument();

    const confirmBtn = screen.getByRole('button', { name: 'YES, RETURN' });
    const cancelBtn = screen.getByRole('button', { name: 'NO, GO BACK' });
    expect(confirmBtn).toBeInTheDocument();
    expect(cancelBtn).toHaveFocus();
  });

  it('calls onConfirm on YES, RETURN and onCancel on NO, GO BACK or Escape', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    render(<HomeConfirmModal isOpen={true} onConfirm={onConfirm} onCancel={onCancel} />);

    await user.click(screen.getByRole('button', { name: 'YES, RETURN' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'NO, GO BACK' }));
    expect(onCancel).toHaveBeenCalledTimes(1);

    await user.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it('does NOT close when clicking the dimmed backdrop (ADR-019)', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    render(<HomeConfirmModal isOpen={true} onConfirm={onConfirm} onCancel={onCancel} />);

    const backdrop = document.querySelector('[data-modal-backdrop="true"]');
    expect(backdrop).not.toBeNull();
    await user.click(backdrop as Element);

    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('traps Tab and Shift+Tab between YES, RETURN and NO, GO BACK', async () => {
    const user = userEvent.setup();
    render(<HomeConfirmModal isOpen={true} onConfirm={vi.fn()} onCancel={vi.fn()} />);

    const confirmBtn = screen.getByRole('button', { name: 'YES, RETURN' });
    const cancelBtn = screen.getByRole('button', { name: 'NO, GO BACK' });

    expect(cancelBtn).toHaveFocus();
    await user.keyboard('{Tab}');
    expect(confirmBtn).toHaveFocus();
    await user.keyboard('{Shift>}{Tab}{/Shift}');
    expect(cancelBtn).toHaveFocus();
  });
});
