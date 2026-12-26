import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { TOP4_PROMPT_COPY } from '../../engine';
import { Top4DecisionModal } from '../modals/Top4DecisionModal';

describe('Top4DecisionModal', () => {
  it('renders nothing when isOpen is false', () => {
    render(<Top4DecisionModal isOpen={false} onChoose={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('renders the confirmed Top 4 prompt, both decision options, and explicit Cancel button', () => {
    render(<Top4DecisionModal isOpen={true} onChoose={vi.fn()} onCancel={vi.fn()} />);

    expect(screen.getByRole('dialog', { name: TOP4_PROMPT_COPY.prompt })).toHaveAttribute(
      'aria-modal',
      'true',
    );
    expect(screen.getByRole('button', { name: TOP4_PROMPT_COPY.top3Option })).toHaveFocus();
    expect(screen.getByRole('button', { name: TOP4_PROMPT_COPY.top4Option })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });

  it('calls onChoose with top3 or top4 when selecting an option', async () => {
    const user = userEvent.setup();
    const onChoose = vi.fn();
    const onCancel = vi.fn();

    render(<Top4DecisionModal isOpen={true} onChoose={onChoose} onCancel={onCancel} />);

    await user.click(screen.getByRole('button', { name: TOP4_PROMPT_COPY.top3Option }));
    expect(onChoose).toHaveBeenCalledWith('top3');

    await user.click(screen.getByRole('button', { name: TOP4_PROMPT_COPY.top4Option }));
    expect(onChoose).toHaveBeenCalledWith('top4');
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('calls onCancel without calling onChoose on Cancel click or Escape', async () => {
    const user = userEvent.setup();
    const onChoose = vi.fn();
    const onCancel = vi.fn();

    render(<Top4DecisionModal isOpen={true} onChoose={onChoose} onCancel={onCancel} />);

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);

    await user.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(onChoose).not.toHaveBeenCalled();
  });

  it('does NOT close when clicking the dimmed backdrop (ADR-019)', async () => {
    const user = userEvent.setup();
    const onChoose = vi.fn();
    const onCancel = vi.fn();

    render(<Top4DecisionModal isOpen={true} onChoose={onChoose} onCancel={onCancel} />);

    const backdrop = document.querySelector('[data-modal-backdrop="true"]');
    expect(backdrop).not.toBeNull();
    await user.click(backdrop as Element);

    expect(onChoose).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('traps focus across all three buttons', async () => {
    const user = userEvent.setup();
    render(<Top4DecisionModal isOpen={true} onChoose={vi.fn()} onCancel={vi.fn()} />);

    const top3Btn = screen.getByRole('button', { name: TOP4_PROMPT_COPY.top3Option });
    const top4Btn = screen.getByRole('button', { name: TOP4_PROMPT_COPY.top4Option });
    const cancelBtn = screen.getByRole('button', { name: 'Cancel' });

    expect(top3Btn).toHaveFocus();
    await user.keyboard('{Tab}');
    expect(top4Btn).toHaveFocus();
    await user.keyboard('{Tab}');
    expect(cancelBtn).toHaveFocus();
    await user.keyboard('{Tab}');
    expect(top3Btn).toHaveFocus();
  });
});
