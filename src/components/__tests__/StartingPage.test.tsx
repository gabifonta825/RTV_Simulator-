import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { StartingPage } from '../screens/StartingPage';

describe('StartingPage', () => {
  it('renders the start header with disabled Home button and both action cards', async () => {
    const user = userEvent.setup();
    const onStartNew = vi.fn();

    render(
      <StartingPage
        loadError={null}
        isLoadingSave={false}
        onLoadFile={vi.fn()}
        onClearLoadError={vi.fn()}
        onStartNew={onStartNew}
      />,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'DRAG RACE SIMULATOR' })).toBeVisible();
    expect(screen.getByText('STARTING PAGE')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Home' })).toBeDisabled();

    expect(screen.getByRole('button', { name: /LOAD A SIMULATION/i })).toBeEnabled();
    const startBtn = screen.getByRole('button', { name: /START A NEW SIMULATION/i });
    await user.click(startBtn);
    expect(onStartNew).toHaveBeenCalledTimes(1);
  });

  it('calls onLoadFile when a .json save file is selected', () => {
    const onLoadFile = vi.fn();

    render(
      <StartingPage
        loadError={null}
        isLoadingSave={false}
        onLoadFile={onLoadFile}
        onClearLoadError={vi.fn()}
        onStartNew={vi.fn()}
      />,
    );

    const fileInput = screen.getByLabelText(/Load simulation save file/i);
    const saveFile = new File(['{}'], 'save.json', { type: 'application/json' });
    fireEvent.change(fileInput, { target: { files: [saveFile] } });

    expect(onLoadFile).toHaveBeenCalledTimes(1);
    expect(onLoadFile).toHaveBeenCalledWith(saveFile);
  });

  it('displays a dismissible inline alert banner for loadError', async () => {
    const user = userEvent.setup();
    const onClearLoadError = vi.fn();

    render(
      <StartingPage
        loadError={{ code: 'invalid_json', message: 'The selected file is not valid JSON.' }}
        isLoadingSave={false}
        onLoadFile={vi.fn()}
        onClearLoadError={onClearLoadError}
        onStartNew={vi.fn()}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('The selected file is not valid JSON.');
    await user.click(screen.getByRole('button', { name: /Dismiss/i }));
    expect(onClearLoadError).toHaveBeenCalledTimes(1);
  });

  it('disables both actions while isLoadingSave is true', () => {
    render(
      <StartingPage
        loadError={null}
        isLoadingSave={true}
        onLoadFile={vi.fn()}
        onClearLoadError={vi.fn()}
        onStartNew={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: /LOAD/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /START A NEW SIMULATION/i })).toBeDisabled();
  });
});
