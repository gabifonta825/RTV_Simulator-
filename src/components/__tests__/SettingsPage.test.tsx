import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { SettingsDraftState } from '../../state';
import { SettingsPage } from '../screens/SettingsPage';

function makeSettings(overrides?: Partial<SettingsDraftState>): SettingsDraftState {
  const count = overrides?.contestantCount ?? 14;
  return {
    contestantCount: count,
    rows: overrides?.rows ?? Array.from({ length: count }, () => ({ name: '' })),
    validationErrors: overrides?.validationErrors ?? [],
  };
}

function makeValidSettings(count = 8): SettingsDraftState {
  return makeSettings({
    contestantCount: count,
    rows: Array.from({ length: count }, (_, idx) => ({ name: `Queen ${idx + 1}` })),
  });
}

describe('SettingsPage', () => {
  it('renders SETTINGS header, default 14 rows, and disables START SIMULATION while empty', () => {
    render(
      <SettingsPage
        settings={makeSettings()}
        photoErrors={{}}
        onHome={vi.fn()}
        onSetContestantCount={vi.fn()}
        onUpdateContestantName={vi.fn()}
        onUploadPhoto={vi.fn()}
        onRemovePhoto={vi.fn()}
        onClearPhotoError={vi.fn()}
        onStartSimulation={vi.fn()}
      />,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'SETTINGS' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Home' })).toBeEnabled();
    expect(screen.getAllByRole('textbox', { name: /^\d+ - Name$/ })).toHaveLength(14);
    expect(screen.getByRole('button', { name: 'START SIMULATION' })).toBeDisabled();
  });

  it('calls onSetContestantCount from the stepper buttons and respects 8..18 bounds', async () => {
    const user = userEvent.setup();
    const onSetContestantCount = vi.fn();

    const { rerender } = render(
      <SettingsPage
        settings={makeSettings({ contestantCount: 14 })}
        photoErrors={{}}
        onHome={vi.fn()}
        onSetContestantCount={onSetContestantCount}
        onUpdateContestantName={vi.fn()}
        onUploadPhoto={vi.fn()}
        onRemovePhoto={vi.fn()}
        onClearPhotoError={vi.fn()}
        onStartSimulation={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: /Increase number of contestants/i }));
    expect(onSetContestantCount).toHaveBeenCalledWith(15);

    await user.click(screen.getByRole('button', { name: /Decrease number of contestants/i }));
    expect(onSetContestantCount).toHaveBeenCalledWith(13);

    rerender(
      <SettingsPage
        settings={makeSettings({ contestantCount: 8 })}
        photoErrors={{}}
        onHome={vi.fn()}
        onSetContestantCount={onSetContestantCount}
        onUpdateContestantName={vi.fn()}
        onUploadPhoto={vi.fn()}
        onRemovePhoto={vi.fn()}
        onClearPhotoError={vi.fn()}
        onStartSimulation={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: /Decrease number of contestants/i })).toBeDisabled();

    rerender(
      <SettingsPage
        settings={makeSettings({ contestantCount: 18 })}
        photoErrors={{}}
        onHome={vi.fn()}
        onSetContestantCount={onSetContestantCount}
        onUpdateContestantName={vi.fn()}
        onUploadPhoto={vi.fn()}
        onRemovePhoto={vi.fn()}
        onClearPhotoError={vi.fn()}
        onStartSimulation={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: /Increase number of contestants/i })).toBeDisabled();
  });

  it('shows immediate errors for duplicates and >40 chars, and required error on blur', async () => {
    const user = userEvent.setup();
    const rows = [
      { name: 'Alaska' },
      { name: '  alaska ' },
      { name: 'A'.repeat(41) },
      { name: '' },
      { name: 'Queen 5' },
      { name: 'Queen 6' },
      { name: 'Queen 7' },
      { name: 'Queen 8' },
    ];

    render(
      <SettingsPage
        settings={makeSettings({ contestantCount: 8, rows })}
        photoErrors={{}}
        onHome={vi.fn()}
        onSetContestantCount={vi.fn()}
        onUpdateContestantName={vi.fn()}
        onUploadPhoto={vi.fn()}
        onRemovePhoto={vi.fn()}
        onClearPhotoError={vi.fn()}
        onStartSimulation={vi.fn()}
      />,
    );

    expect(screen.getAllByText('Contestant names must be unique.')).toHaveLength(2);
    expect(screen.getByText('Name must be at most 40 characters.')).toBeInTheDocument();
    expect(screen.queryByText('Name is required.')).not.toBeInTheDocument();

    const row4 = screen.getByRole('textbox', { name: '4 - Name' });
    await user.click(row4);
    await user.tab();
    expect(screen.getByText('Name is required.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'START SIMULATION' })).toBeDisabled();
  });

  it('enables START SIMULATION when valid and invokes onStartSimulation on click', async () => {
    const user = userEvent.setup();
    const onStartSimulation = vi.fn();

    render(
      <SettingsPage
        settings={makeValidSettings(8)}
        photoErrors={{}}
        onHome={vi.fn()}
        onSetContestantCount={vi.fn()}
        onUpdateContestantName={vi.fn()}
        onUploadPhoto={vi.fn()}
        onRemovePhoto={vi.fn()}
        onClearPhotoError={vi.fn()}
        onStartSimulation={onStartSimulation}
      />,
    );

    const startBtn = screen.getByRole('button', { name: 'START SIMULATION' });
    expect(startBtn).toBeEnabled();
    await user.click(startBtn);
    expect(onStartSimulation).toHaveBeenCalledTimes(1);
  });

  it('handles photo upload, preview thumbnail, remove button, and dismissible photoErrors', async () => {
    const user = userEvent.setup();
    const onUploadPhoto = vi.fn();
    const onRemovePhoto = vi.fn();
    const onClearPhotoError = vi.fn();

    const settings = makeValidSettings(8);
    settings.rows[0] = {
      name: 'Queen 1',
      photoDataUrl: 'data:image/webp;base64,UklGRh4AAABXRUJQ',
    };

    render(
      <SettingsPage
        settings={settings}
        photoErrors={{
          1: { code: 'svg_not_allowed', message: 'SVG images are not allowed.' },
        }}
        onHome={vi.fn()}
        onSetContestantCount={vi.fn()}
        onUpdateContestantName={vi.fn()}
        onUploadPhoto={onUploadPhoto}
        onRemovePhoto={onRemovePhoto}
        onClearPhotoError={onClearPhotoError}
        onStartSimulation={vi.fn()}
      />,
    );

    expect(
      document.querySelector('img[src="data:image/webp;base64,UklGRh4AAABXRUJQ"]'),
    ).not.toBeNull();

    await user.click(screen.getByRole('button', { name: /Remove photo for contestant 1/i }));
    expect(onRemovePhoto).toHaveBeenCalledWith(0);

    const file = new File(['abc'], 'photo.png', { type: 'image/png' });
    fireEvent.change(screen.getByLabelText(/Upload photo for contestant 2/i), {
      target: { files: [file] },
    });
    expect(onUploadPhoto).toHaveBeenCalledWith(1, file);

    expect(screen.getByRole('alert')).toHaveTextContent('SVG images are not allowed.');
    await user.click(screen.getByRole('button', { name: /Dismiss photo error for contestant 2/i }));
    expect(onClearPhotoError).toHaveBeenCalledWith(1);
  });
});
