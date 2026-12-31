import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_EXPORT_BACKGROUND_COLOR,
  DEFAULT_EXPORT_PNG_FILENAME,
  EXPORT_PIXEL_RATIO,
  exportTablePng,
} from '../exportTablePng';

const VALID_PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgo=';

function makeWideTableContainer(width: number, height: number): HTMLDivElement {
  const container = document.createElement('div');
  const table = document.createElement('table');
  const thead = document.createElement('thead');
  const row = document.createElement('tr');
  const th = document.createElement('th');
  th.textContent = 'Contestants';
  th.style.position = 'sticky';
  row.appendChild(th);
  thead.appendChild(row);
  table.appendChild(thead);
  container.appendChild(table);

  Object.defineProperty(container, 'scrollWidth', { value: width, configurable: true });
  Object.defineProperty(container, 'scrollHeight', { value: height, configurable: true });
  Object.defineProperty(table, 'scrollWidth', { value: width, configurable: true });
  Object.defineProperty(table, 'scrollHeight', { value: height, configurable: true });
  return container;
}

describe('exportTablePng', () => {
  it('clones the table off-screen with overflow visible, full scrollWidth, pixelRatio 2, resets sticky th, downloads, and cleans up', async () => {
    const container = makeWideTableContainer(1800, 640);
    document.body.appendChild(container);
    const originalTh = container.querySelector('th') as HTMLTableCellElement;

    const triggerDownload = vi.fn();
    let capturedClone: HTMLElement | null = null;
    let capturedHost: HTMLElement | null = null;

    const renderToPng = vi.fn(async (node: HTMLElement) => {
      capturedClone = node;
      capturedHost = node.parentElement;
      expect(capturedHost).not.toBeNull();
      expect(capturedHost?.getAttribute('aria-hidden')).toBe('true');
      expect(capturedHost?.getAttribute('data-export-offscreen')).toBe('true');
      expect(capturedHost?.style.overflow).toBe('visible');
      expect(capturedHost?.style.width).toBe('1800px');
      expect(node.style.overflow).toBe('visible');
      expect(node.style.width).toBe('1800px');
      expect(node.querySelector('th')?.style.position).toBe('static');
      expect(originalTh.style.position).toBe('sticky');
      return VALID_PNG_DATA_URL;
    });

    try {
      await exportTablePng(container, 'season-results.png', { renderToPng, triggerDownload });

      expect(renderToPng).toHaveBeenCalledTimes(1);
      expect(renderToPng).toHaveBeenCalledWith(
        capturedClone,
        expect.objectContaining({
          pixelRatio: EXPORT_PIXEL_RATIO,
          backgroundColor: DEFAULT_EXPORT_BACKGROUND_COLOR,
          width: 1800,
          height: 640,
          cacheBust: false,
          style: expect.objectContaining({
            overflow: 'visible',
            width: '1800px',
          }),
        }),
      );
      expect(EXPORT_PIXEL_RATIO).toBe(2);
      expect(triggerDownload).toHaveBeenCalledWith(VALID_PNG_DATA_URL, 'season-results.png');
      expect(document.querySelector('[data-export-offscreen="true"]')).toBeNull();
      expect(originalTh.style.position).toBe('sticky');
    } finally {
      container.remove();
    }
  });

  it('removes the off-screen clone in finally when rendering rejects', async () => {
    const container = makeWideTableContainer(1200, 400);
    const triggerDownload = vi.fn();
    const renderToPng = vi.fn().mockRejectedValue(new Error('Canvas failed'));

    await expect(
      exportTablePng(container, 'season.png', { renderToPng, triggerDownload }),
    ).rejects.toThrow('Canvas failed');

    expect(triggerDownload).not.toHaveBeenCalled();
    expect(document.querySelector('[data-export-offscreen="true"]')).toBeNull();
  });

  it('normalizes filenames missing .png and falls back cleanly for blank filenames', async () => {
    const container = makeWideTableContainer(900, 300);
    const renderToPng = vi.fn().mockResolvedValue(VALID_PNG_DATA_URL);
    const triggerDownload = vi.fn();

    await exportTablePng(container, '  finale-export  ', { renderToPng, triggerDownload });
    expect(triggerDownload).toHaveBeenLastCalledWith(VALID_PNG_DATA_URL, 'finale-export.png');

    await exportTablePng(container, '   ', { renderToPng, triggerDownload });
    expect(triggerDownload).toHaveBeenLastCalledWith(
      VALID_PNG_DATA_URL,
      DEFAULT_EXPORT_PNG_FILENAME,
    );
  });

  it('throws a clear English error when renderToPng returns an empty or non-PNG data URL', async () => {
    const container = makeWideTableContainer(900, 300);
    const triggerDownload = vi.fn();

    await expect(
      exportTablePng(container, 'season.png', {
        renderToPng: vi.fn().mockResolvedValue(''),
        triggerDownload,
      }),
    ).rejects.toThrow('Could not generate the PNG image.');

    await expect(
      exportTablePng(container, 'season.png', {
        renderToPng: vi.fn().mockResolvedValue('data:image/jpeg;base64,abc'),
        triggerDownload,
      }),
    ).rejects.toThrow('Could not generate the PNG image.');

    expect(triggerDownload).not.toHaveBeenCalled();
    expect(document.querySelector('[data-export-offscreen="true"]')).toBeNull();
  });

  it('uses the --color-surface CSS custom property on documentElement when defined', async () => {
    const container = makeWideTableContainer(900, 300);
    const renderToPng = vi.fn().mockResolvedValue(VALID_PNG_DATA_URL);
    const triggerDownload = vi.fn();
    document.documentElement.style.setProperty('--color-surface', '#f9c6dc');

    try {
      await exportTablePng(container, 'themed.png', { renderToPng, triggerDownload });
      expect(renderToPng).toHaveBeenCalledWith(
        expect.any(HTMLElement),
        expect.objectContaining({
          backgroundColor: '#f9c6dc',
        }),
      );
    } finally {
      document.documentElement.style.removeProperty('--color-surface');
    }
  });
});
