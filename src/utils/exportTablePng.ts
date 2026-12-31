import type { Options } from 'html-to-image';

/** High-DPI export multiplier used for crisp full-table PNG captures (`SPEC.md` 7.4). */
export const EXPORT_PIXEL_RATIO = 2;

/** Fallback filename when the caller provides a blank export name. */
export const DEFAULT_EXPORT_PNG_FILENAME = 'drag-race-simulator-final-results.png';

/** Default background color matching `--color-surface` in `src/styles/tokens.css`. */
export const DEFAULT_EXPORT_BACKGROUND_COLOR = '#fde4ee';

function resolveExportBackgroundColor(): string {
  const tokenValue = window
    .getComputedStyle(document.documentElement)
    .getPropertyValue('--color-surface')
    .trim();
  return tokenValue.length > 0 ? tokenValue : DEFAULT_EXPORT_BACKGROUND_COLOR;
}

/** Optional injectable dependencies for deterministic unit testing. */
export interface ExportTablePngDeps {
  renderToPng?: (node: HTMLElement, options?: Options) => Promise<string>;
  triggerDownload?: (dataUrl: string, filename: string) => void;
}

function normalizePngFilename(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return DEFAULT_EXPORT_PNG_FILENAME;
  }
  return trimmed.toLowerCase().endsWith('.png') ? trimmed : `${trimmed}.png`;
}

function defaultTriggerDownload(dataUrl: string, filename: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
  }
}

function measureFullDimensions(element: HTMLElement): { width: number; height: number } {
  const table = element.querySelector('table');
  const rect = element.getBoundingClientRect();
  const tableRect = table?.getBoundingClientRect();

  const width = Math.max(
    element.scrollWidth,
    element.offsetWidth,
    table?.scrollWidth ?? 0,
    table?.offsetWidth ?? 0,
    Math.ceil(rect.width),
    Math.ceil(tableRect?.width ?? 0),
  );
  const height = Math.max(
    element.scrollHeight,
    element.offsetHeight,
    table?.scrollHeight ?? 0,
    table?.offsetHeight ?? 0,
    Math.ceil(rect.height),
    Math.ceil(tableRect?.height ?? 0),
  );

  return { width, height };
}

/**
 * Isolated PNG export adapter capturing the entire rendered Results table without
 * horizontal clipping by cloning it off-screen with `overflow: visible` and explicit
 * full `scrollWidth` at `pixelRatio: 2` (`SPEC.md` 7.4, ADR-013).
 */
export async function exportTablePng(
  element: HTMLElement,
  filename: string,
  deps?: ExportTablePngDeps,
): Promise<void> {
  const renderToPng = deps?.renderToPng ?? (await import('html-to-image')).toPng;
  const triggerDownload = deps?.triggerDownload ?? defaultTriggerDownload;
  const { width: fullWidth, height: fullHeight } = measureFullDimensions(element);
  const backgroundColor = resolveExportBackgroundColor();

  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.setAttribute('data-export-offscreen', 'true');
  host.style.position = 'fixed';
  host.style.top = '0';
  host.style.left = '-100000px';
  host.style.overflow = 'visible';
  host.style.pointerEvents = 'none';
  host.style.zIndex = '-1';
  host.style.backgroundColor = backgroundColor;
  if (fullWidth > 0) {
    host.style.width = `${fullWidth}px`;
  }

  const clone = element.cloneNode(true) as HTMLElement;
  clone.style.overflow = 'visible';
  clone.style.maxWidth = 'none';
  clone.style.margin = '0';
  if (fullWidth > 0) {
    clone.style.width = `${fullWidth}px`;
  }

  // Disable sticky positioning inside the off-screen clone so column 0 renders cleanly.
  const clonedHeaders = clone.querySelectorAll<HTMLElement>('th');
  for (const header of clonedHeaders) {
    header.style.position = 'static';
  }

  host.appendChild(clone);
  document.body.appendChild(host);

  try {
    const options: Options = {
      pixelRatio: EXPORT_PIXEL_RATIO,
      backgroundColor,
      cacheBust: false,
      ...(fullWidth > 0 ? { width: fullWidth } : {}),
      ...(fullHeight > 0 ? { height: fullHeight } : {}),
      style: {
        overflow: 'visible',
        ...(fullWidth > 0 ? { width: `${fullWidth}px` } : {}),
      },
    };

    const dataUrl = await renderToPng(clone, options);
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/png')) {
      throw new Error('Could not generate the PNG image.');
    }

    triggerDownload(dataUrl, normalizePngFilename(filename));
  } finally {
    host.remove();
  }
}
