import { isValidPhotoDataUrl } from './schema';

/** Allowed raw image MIME types for contestant photo uploads (`SPEC.md` 7.3). */
export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

/** Allowed uploaded image MIME type union. */
export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

/** Maximum allowed raw uploaded image size in bytes (5 MB). */
export const MAX_IMAGE_UPLOAD_BYTES = 5 * 1024 * 1024;

/** Output square avatar width and height in pixels. */
export const AVATAR_TARGET_SIZE_PX = 160;

/** Compression quality used for WebP and JPEG fallback encoding. */
export const AVATAR_COMPRESSION_QUALITY = 0.8;

/** Machine-readable error codes returned by image validation and compression. */
export type ImageProcessingErrorCode =
  | 'svg_not_allowed'
  | 'unsupported_mime_type'
  | 'empty_file'
  | 'file_too_large'
  | 'image_decode_failed'
  | 'invalid_dimensions'
  | 'canvas_unavailable'
  | 'encoding_failed';

/** Typed, user-safe image processing error suitable for inline UI display. */
export interface ImageProcessingError {
  code: ImageProcessingErrorCode;
  message: string;
}

/** Result of validating raw uploaded image metadata before decoding. */
export type ImageValidationResult = { ok: true } | { ok: false; error: ImageProcessingError };

/** Result of validating, center-cropping, resizing, and encoding a contestant photo. */
export type ProcessPhotoResult =
  | { ok: true; dataUrl: string; mimeType: 'image/webp' | 'image/jpeg' }
  | { ok: false; error: ImageProcessingError };

/** Square source crop coordinates passed to `CanvasRenderingContext2D.drawImage`. */
export interface CenterCropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/** Minimal decoded image handle returned by an `ImageProcessingAdapter`. */
export interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}

/** Minimal 2D canvas context interface required for avatar compression. */
export interface ImageCanvasContext {
  drawImage(
    image: CanvasImageSource,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ): void;
}

/** Minimal canvas surface interface required for avatar compression. */
export interface ImageCanvas {
  width: number;
  height: number;
  getContext(contextId: '2d'): ImageCanvasContext | null;
  toDataURL(type?: string, quality?: number): string;
}

/** Injectable browser media adapter allowing deterministic unit tests without Canvas. */
export interface ImageProcessingAdapter {
  decodeImage(file: Blob): Promise<DecodedImage>;
  createCanvas(width: number, height: number): ImageCanvas;
}

const ALLOWED_MIME_SET = new Set<string>(ALLOWED_IMAGE_MIME_TYPES);

/**
 * Validate uploaded image MIME type and raw byte size without decoding.
 * Explicitly blocks `image/svg+xml` first to reduce XSS risk regardless of file size.
 */
export function validateImageFile(file: { type: string; size: number }): ImageValidationResult {
  const normalizedMime = file.type.trim().toLowerCase();

  if (normalizedMime === 'image/svg+xml') {
    return {
      ok: false,
      error: {
        code: 'svg_not_allowed',
        message: 'SVG images are not allowed. Please upload a JPEG, PNG, or WebP image.',
      },
    };
  }

  if (!ALLOWED_MIME_SET.has(normalizedMime)) {
    return {
      ok: false,
      error: {
        code: 'unsupported_mime_type',
        message: 'Unsupported image type. Please upload a JPEG, PNG, or WebP image.',
      },
    };
  }

  if (file.size <= 0) {
    return {
      ok: false,
      error: {
        code: 'empty_file',
        message: 'The selected image file is empty.',
      },
    };
  }

  if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
    return {
      ok: false,
      error: {
        code: 'file_too_large',
        message: 'Image exceeds the maximum allowed size of 5 MB.',
      },
    };
  }

  return { ok: true };
}

/** Compute the largest centered square crop rectangle inside an image of `width x height`. */
export function computeCenterCropRect(width: number, height: number): CenterCropRect {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new RangeError(
      `Image dimensions must be positive finite numbers (received ${width}x${height}).`,
    );
  }

  const side = Math.min(width, height);
  return {
    sx: (width - side) / 2,
    sy: (height - side) / 2,
    sw: side,
    sh: side,
  };
}

/** Create the default client-side browser adapter backed by `Image` and HTML5 `<canvas>`. */
export function createBrowserImageAdapter(): ImageProcessingAdapter {
  return {
    decodeImage(file: Blob): Promise<DecodedImage> {
      const objectUrl = URL.createObjectURL(file);
      const cleanup = () => {
        URL.revokeObjectURL(objectUrl);
      };

      return new Promise<DecodedImage>((resolve, reject) => {
        const image = new Image();
        image.onload = () => {
          resolve({
            source: image,
            width: image.naturalWidth,
            height: image.naturalHeight,
            cleanup,
          });
        };
        image.onerror = () => {
          cleanup();
          reject(new Error('Failed to decode image file.'));
        };
        image.src = objectUrl;
      });
    },
    createCanvas(width: number, height: number): ImageCanvas {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      return canvas;
    },
  };
}

/**
 * Validate, center-crop, resize to `160x160` px, and compress a contestant photo locally.
 * Encodes as WebP (quality `0.8`), falling back automatically to JPEG (quality `0.8`)
 * if the runtime does not return WebP output.
 */
export async function processContestantPhoto(
  file: File,
  adapter: ImageProcessingAdapter = createBrowserImageAdapter(),
): Promise<ProcessPhotoResult> {
  const validation = validateImageFile(file);
  if (!validation.ok) {
    return validation;
  }

  let decoded: DecodedImage;
  try {
    decoded = await adapter.decodeImage(file);
  } catch {
    return {
      ok: false,
      error: {
        code: 'image_decode_failed',
        message: 'Could not read the selected image file. Please try another photo.',
      },
    };
  }

  try {
    if (
      !Number.isFinite(decoded.width) ||
      !Number.isFinite(decoded.height) ||
      decoded.width <= 0 ||
      decoded.height <= 0
    ) {
      return {
        ok: false,
        error: {
          code: 'invalid_dimensions',
          message: 'The selected image has invalid dimensions.',
        },
      };
    }

    const canvas = adapter.createCanvas(AVATAR_TARGET_SIZE_PX, AVATAR_TARGET_SIZE_PX);
    canvas.width = AVATAR_TARGET_SIZE_PX;
    canvas.height = AVATAR_TARGET_SIZE_PX;

    const context = canvas.getContext('2d');
    if (!context) {
      return {
        ok: false,
        error: {
          code: 'canvas_unavailable',
          message: 'Browser canvas is unavailable for image processing.',
        },
      };
    }

    const crop = computeCenterCropRect(decoded.width, decoded.height);
    context.drawImage(
      decoded.source,
      crop.sx,
      crop.sy,
      crop.sw,
      crop.sh,
      0,
      0,
      AVATAR_TARGET_SIZE_PX,
      AVATAR_TARGET_SIZE_PX,
    );

    let dataUrl: string;
    let mimeType: 'image/webp' | 'image/jpeg';
    try {
      const webpUrl = canvas.toDataURL('image/webp', AVATAR_COMPRESSION_QUALITY);
      if (webpUrl.startsWith('data:image/webp;base64,')) {
        dataUrl = webpUrl;
        mimeType = 'image/webp';
      } else {
        dataUrl = canvas.toDataURL('image/jpeg', AVATAR_COMPRESSION_QUALITY);
        mimeType = 'image/jpeg';
      }
    } catch {
      return {
        ok: false,
        error: {
          code: 'encoding_failed',
          message: 'Could not compress the selected image.',
        },
      };
    }

    if (!isValidPhotoDataUrl(dataUrl) || !dataUrl.startsWith(`data:${mimeType};base64,`)) {
      return {
        ok: false,
        error: {
          code: 'encoding_failed',
          message: 'Could not encode the selected image in a supported format.',
        },
      };
    }

    return { ok: true, dataUrl, mimeType };
  } finally {
    decoded.cleanup();
  }
}
