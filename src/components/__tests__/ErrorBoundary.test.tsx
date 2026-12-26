import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from '../layout/ErrorBoundary';

function ProblemChild({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) {
    throw new Error('SECRET_INTERNAL_STACK_DETAIL');
  }
  return <p>Healthy content</p>;
}

describe('ErrorBoundary', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders children normally when no error is thrown', () => {
    render(
      <ErrorBoundary>
        <ProblemChild shouldThrow={false} />
      </ErrorBoundary>,
    );

    expect(screen.getByText('Healthy content')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('catches render errors and displays an accessible fallback without leaking error details', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    render(
      <ErrorBoundary>
        <ProblemChild shouldThrow={true} />
      </ErrorBoundary>,
    );

    const alert = screen.getByRole('alert');
    expect(alert).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Something went wrong' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Return to Starting Page' })).toBeInTheDocument();
    expect(alert.textContent).not.toContain('SECRET_INTERNAL_STACK_DETAIL');
  });

  it('resets error state, remounts children, and calls onReset when clicking Return to Starting Page', async () => {
    const user = userEvent.setup();
    vi.spyOn(console, 'error').mockImplementation(() => {});

    let shouldThrow = true;
    function RecoverableChild() {
      if (shouldThrow) {
        throw new Error('Boom');
      }
      return <p>Recovered home screen</p>;
    }

    const onReset = vi.fn(() => {
      shouldThrow = false;
    });

    render(
      <ErrorBoundary onReset={onReset}>
        <RecoverableChild />
      </ErrorBoundary>,
    );

    expect(screen.getByRole('alert')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Return to Starting Page' }));

    expect(onReset).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('Recovered home screen')).toBeInTheDocument();
  });
});
