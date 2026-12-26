import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CascadeConfirmModal } from '../modals/CascadeConfirmModal';

describe('CascadeConfirmModal', () => {
  it('renders nothing when isOpen is false', () => {
    render(
      <CascadeConfirmModal
        isOpen={false}
        episodeNumber={4}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('renders the confirmed episode-specific copy and focuses CANCEL initially', () => {
    render(
      <CascadeConfirmModal
        isOpen={true}
        episodeNumber={4}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    const dialog = screen.getByRole('dialog', { name: 'Re-simulate later episodes?' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(
      screen.getByText(
        'Changing this elimination in Episode 4 will re-simulate later episodes and clear any manual overrides in episodes after Episode 4.',
      ),
    ).toBeInTheDocument();

    expect(screen.getByRole('button', { name: 'YES, APPLY CHANGE' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'CANCEL' })).toHaveFocus();
  });

  it('calls onConfirm on YES, APPLY CHANGE and onCancel on CANCEL or Escape', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    render(
      <CascadeConfirmModal
        isOpen={true}
        episodeNumber={2}
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'YES, APPLY CHANGE' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'CANCEL' }));
    expect(onCancel).toHaveBeenCalledTimes(1);

    await user.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it('does NOT close when clicking the dimmed backdrop (ADR-019)', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    render(
      <CascadeConfirmModal
        isOpen={true}
        episodeNumber={3}
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    const backdrop = document.querySelector('[data-modal-backdrop="true"]');
    expect(backdrop).not.toBeNull();
    await user.click(backdrop as Element);

    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('traps Tab and Shift+Tab between YES, APPLY CHANGE and CANCEL', async () => {
    const user = userEvent.setup();
    render(
      <CascadeConfirmModal
        isOpen={true}
        episodeNumber={4}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    const confirmBtn = screen.getByRole('button', { name: 'YES, APPLY CHANGE' });
    const cancelBtn = screen.getByRole('button', { name: 'CANCEL' });

    expect(cancelBtn).toHaveFocus();
    await user.keyboard('{Tab}');
    expect(confirmBtn).toHaveFocus();
    await user.keyboard('{Shift>}{Tab}{/Shift}');
    expect(cancelBtn).toHaveFocus();
  });
});
