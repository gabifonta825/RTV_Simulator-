import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  AVATAR_COMPRESSION_QUALITY,
  AVATAR_TARGET_SIZE_PX,
  MAX_IMAGE_UPLOAD_BYTES,
  computeCenterCropRect,
  createBrowserImageAdapter,
  processContestantPhoto,
  validateImageFile,
  type ImageProcessingAdapter,
} from '../imageProcessor';

const VALID_WEBP_OUTPUT = 'data:image/webp;base64,UklGRh4AAABXRUJQ';
const VALID_JPEG_OUTPUT = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
const PNG_FALLBACK_OUTPUT = 'data:image/png;base64,iVBORw0KGgo=';

function makeMockAdapter(options?: {
  width?: number;
  height?: number;
  toDataURL?: (type: string, quality: number) => string;
  nullContext?: boolean;
  decodeError?: Error;
}): {
  adapter: ImageProcessingAdapter;
  drawImage: ReturnType<typeof vi.fn>;
  toDataURL: ReturnType<typeof vi.fn>;
  cleanup: ReturnType<typeof vi.fn>;
  decodeImage: ReturnType<typeof vi.fn>;
  createCanvas: ReturnType<typeof vi.fn>;
} {
  const cleanup = vi.fn();
  const drawImage = vi.fn();
  const toDataURL = vi.fn(
    options?.toDataURL ??
      ((type: string) => (type === 'image/webp' ? VALID_WEBP_OUTPUT : VALID_JPEG_OUTPUT)),
  );
  const source = { mock: true };
  const decodeImage = options?.decodeError
    ? vi.fn().mockRejectedValue(options.decodeError)
    : vi.fn().mockResolvedValue({
        source,
        width: options?.width ?? 320,
        height: options?.height ?? 160,
        cleanup,
      });
  const createCanvas = vi.fn().mockReturnValue({
    width: 0,
    height: 0,
    getContext: () => (options?.nullContext ? null : { drawImage }),
    toDataURL,
  });

  return {
    adapter: { decodeImage, createCanvas },
    drawImage,
    toDataURL,
    cleanup,
    decodeImage,
    createCanvas,
  };
}

describe('imageProcessor constants and pure helpers', () => {
  it('exports expected image validation and compression constants', () => {
    expect(ALLOWED_IMAGE_MIME_TYPES).toEqual(['image/jpeg', 'image/png', 'image/webp']);
    expect(MAX_IMAGE_UPLOAD_BYTES).toBe(5 * 1024 * 1024);
    expect(AVATAR_TARGET_SIZE_PX).toBe(160);
    expect(AVATAR_COMPRESSION_QUALITY).toBe(0.8);
  });

  it('accepts jpeg, png, and webp files up to 5 MB (including uppercase/padded MIME types)', () => {
    expect(validateImageFile({ type: 'image/jpeg', size: 1024 })).toEqual({ ok: true });
    expect(validateImageFile({ type: 'image/png', size: MAX_IMAGE_UPLOAD_BYTES })).toEqual({
      ok: true,
    });
    expect(validateImageFile({ type: ' IMAGE/WEBP ', size: 1 })).toEqual({ ok: true });
  });

  it('explicitly rejects image/svg+xml with svg_not_allowed regardless of file size', () => {
    for (const size of [0, 100, MAX_IMAGE_UPLOAD_BYTES + 1]) {
      const result = validateImageFile({ type: 'image/svg+xml', size });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('svg_not_allowed');
      }
    }

    const paddedSvg = validateImageFile({ type: ' IMAGE/SVG+XML ', size: 50 });
    expect(paddedSvg.ok).toBe(false);
    if (!paddedSvg.ok) expect(paddedSvg.error.code).toBe('svg_not_allowed');
  });

  it('rejects unsupported MIME types, empty files, and files over 5 MB', () => {
    for (const type of ['image/gif', 'text/plain', 'application/json', '']) {
      const result = validateImageFile({ type, size: 100 });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.code).toBe('unsupported_mime_type');
    }

    const empty = validateImageFile({ type: 'image/png', size: 0 });
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.error.code).toBe('empty_file');

    const oversized = validateImageFile({ type: 'image/jpeg', size: MAX_IMAGE_UPLOAD_BYTES + 1 });
    expect(oversized.ok).toBe(false);
    if (!oversized.ok) expect(oversized.error.code).toBe('file_too_large');
  });

  it('computes square center-crop rects for landscape, portrait, and square images', () => {
    expect(computeCenterCropRect(400, 200)).toEqual({ sx: 100, sy: 0, sw: 200, sh: 200 });
    expect(computeCenterCropRect(200, 500)).toEqual({ sx: 0, sy: 150, sw: 200, sh: 200 });
    expect(computeCenterCropRect(300, 300)).toEqual({ sx: 0, sy: 0, sw: 300, sh: 300 });
  });

  it('throws RangeError for invalid image dimensions', () => {
    expect(() => computeCenterCropRect(0, 100)).toThrow(RangeError);
    expect(() => computeCenterCropRect(100, -5)).toThrow(RangeError);
    expect(() => computeCenterCropRect(Number.NaN, 100)).toThrow(RangeError);
  });
});

describe('processContestantPhoto', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('center-crops and encodes a valid image to 160x160 WebP at quality 0.8', async () => {
    const file = new File(['bytes'], 'queen.png', { type: 'image/png' });
    const mock = makeMockAdapter({ width: 400, height: 200 });

    const result = await processContestantPhoto(file, mock.adapter);

    expect(result).toEqual({
      ok: true,
      dataUrl: VALID_WEBP_OUTPUT,
      mimeType: 'image/webp',
    });
    expect(mock.createCanvas).toHaveBeenCalledWith(160, 160);
    expect(mock.drawImage).toHaveBeenCalledWith(
      expect.anything(),
      100,
      0,
      200,
      200,
      0,
      0,
      160,
      160,
    );
    expect(mock.toDataURL).toHaveBeenCalledTimes(1);
    expect(mock.toDataURL).toHaveBeenCalledWith('image/webp', 0.8);
    expect(mock.cleanup).toHaveBeenCalledTimes(1);
  });

  it('falls back to image/jpeg at quality 0.8 when WebP encoding is unsupported', async () => {
    const file = new File(['bytes'], 'queen.jpg', { type: 'image/jpeg' });
    const mock = makeMockAdapter({
      width: 200,
      height: 500,
      toDataURL: (type) => (type === 'image/webp' ? PNG_FALLBACK_OUTPUT : VALID_JPEG_OUTPUT),
    });

    const result = await processContestantPhoto(file, mock.adapter);

    expect(result).toEqual({
      ok: true,
      dataUrl: VALID_JPEG_OUTPUT,
      mimeType: 'image/jpeg',
    });
    expect(mock.toDataURL).toHaveBeenNthCalledWith(1, 'image/webp', 0.8);
    expect(mock.toDataURL).toHaveBeenNthCalledWith(2, 'image/jpeg', 0.8);
    expect(mock.cleanup).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid files before invoking adapter.decodeImage', async () => {
    const svg = new File(['<svg/>'], 'xss.svg', { type: 'image/svg+xml' });
    const mock = makeMockAdapter();

    const result = await processContestantPhoto(svg, mock.adapter);

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('svg_not_allowed');
    expect(mock.decodeImage).not.toHaveBeenCalled();
  });

  it('handles decode failure, invalid dimensions, missing 2D context, and invalid output while cleaning up', async () => {
    const file = new File(['bytes'], 'queen.webp', { type: 'image/webp' });

    // Decode failure
    const decodeFailMock = makeMockAdapter({ decodeError: new Error('corrupt') });
    const decodeFail = await processContestantPhoto(file, decodeFailMock.adapter);
    expect(decodeFail.ok).toBe(false);
    if (!decodeFail.ok) expect(decodeFail.error.code).toBe('image_decode_failed');

    // Invalid decoded dimensions
    const badDimsMock = makeMockAdapter({ width: 0, height: 100 });
    const badDims = await processContestantPhoto(file, badDimsMock.adapter);
    expect(badDims.ok).toBe(false);
    if (!badDims.ok) expect(badDims.error.code).toBe('invalid_dimensions');
    expect(badDimsMock.cleanup).toHaveBeenCalledTimes(1);

    // Missing 2D context
    const noCtxMock = makeMockAdapter({ nullContext: true });
    const noCtx = await processContestantPhoto(file, noCtxMock.adapter);
    expect(noCtx.ok).toBe(false);
    if (!noCtx.ok) expect(noCtx.error.code).toBe('canvas_unavailable');
    expect(noCtxMock.cleanup).toHaveBeenCalledTimes(1);

    // Invalid encoded output
    const badEncMock = makeMockAdapter({ toDataURL: () => 'data:image/png;base64,' });
    const badEnc = await processContestantPhoto(file, badEncMock.adapter);
    expect(badEnc.ok).toBe(false);
    if (!badEnc.ok) expect(badEnc.error.code).toBe('encoding_failed');
    expect(badEncMock.cleanup).toHaveBeenCalledTimes(1);

    // Encoding throws
    const throwEncMock = makeMockAdapter({
      toDataURL: () => {
        throw new Error('tainted canvas');
      },
    });
    const throwEnc = await processContestantPhoto(file, throwEncMock.adapter);
    expect(throwEnc.ok).toBe(false);
    if (!throwEnc.ok) expect(throwEnc.error.code).toBe('encoding_failed');
    expect(throwEncMock.cleanup).toHaveBeenCalledTimes(1);
  });

  it('createBrowserImageAdapter revokes object URLs on cleanup and on decode error', async () => {
    const createObjectUrlSpy = vi.fn().mockReturnValue('blob:mock-image-url');
    const revokeObjectUrlSpy = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: createObjectUrlSpy,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: revokeObjectUrlSpy,
    });

    class MockImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 240;
      naturalHeight = 240;
      set src(_value: string) {
        queueMicrotask(() => {
          if (shouldFail) {
            this.onerror?.();
          } else {
            this.onload?.();
          }
        });
      }
    }

    let shouldFail = false;
    const originalImage = globalThis.Image;
    globalThis.Image = MockImage as unknown as typeof Image;

    try {
      const adapter = createBrowserImageAdapter();
      const file = new File(['img'], 'avatar.png', { type: 'image/png' });

      const decoded = await adapter.decodeImage(file);
      expect(decoded.width).toBe(240);
      expect(decoded.height).toBe(240);
      expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
      expect(revokeObjectUrlSpy).not.toHaveBeenCalled();

      decoded.cleanup();
      expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:mock-image-url');

      shouldFail = true;
      await expect(adapter.decodeImage(file)).rejects.toThrow(/decode/i);
      expect(revokeObjectUrlSpy).toHaveBeenCalledTimes(2);
    } finally {
      globalThis.Image = originalImage;
    }
  });
});
