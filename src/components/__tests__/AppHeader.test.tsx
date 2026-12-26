import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AppHeader } from '../layout/AppHeader';

describe('AppHeader', () => {
  it('renders the Starting Page header with disabled Home button and no RPDR SIMULATOR badge', () => {
    render(<AppHeader variant="start" />);

    expect(screen.getByRole('heading', { level: 1, name: 'DRAG RACE SIMULATOR' })).toBeVisible();
    expect(screen.getByText('STARTING PAGE')).toBeVisible();

    const homeButton = screen.getByRole('button', { name: 'Home' });
    expect(homeButton).toBeDisabled();
    expect(screen.queryByText(/RPDR SIMULATOR/i)).not.toBeInTheDocument();
  });

  it('renders inner header with title heading, enabled Home button, and RPDR SIMULATOR badge', async () => {
    const user = userEvent.setup();
    const onHome = vi.fn();

    render(<AppHeader variant="inner" title="EPISODE 1 RESULTS" onHome={onHome} />);

    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent('EPISODE 1 RESULTS');

    const homeButton = screen.getByRole('button', { name: 'Home' });
    expect(homeButton).toBeEnabled();
    await user.click(homeButton);
    expect(onHome).toHaveBeenCalledTimes(1);

    expect(screen.getByText(/RPDR\s+SIMULATOR/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /RPDR/i })).not.toBeInTheDocument();
  });

  it.each(['SETTINGS', 'EPISODE 1', 'EPISODE 1 RESULTS', 'SEASON FINALE'])(
    'supports inner screen title "%s"',
    (title) => {
      render(<AppHeader variant="inner" title={title} onHome={vi.fn()} />);
      expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument();
    },
  );

  it('renders a decorative gear icon when showSettingsIcon is true', () => {
    const { container } = render(
      <AppHeader variant="inner" title="SETTINGS" showSettingsIcon={true} onHome={vi.fn()} />,
    );

    const heading = screen.getByRole('heading', { level: 1, name: 'SETTINGS' });
    const icons = heading.querySelectorAll('svg');
    expect(icons).toHaveLength(1);
    expect(icons[0]).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelectorAll('h1')).toHaveLength(1);
  });
});
