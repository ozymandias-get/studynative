/**
 * Captures a canvas element as a Blob with automatic format selection
 * and memory-safe ObjectURL lifecycle management.
 */
import type { CaptureOptions, CaptureResult } from './types'

/** Above this raster area a capture encodes as JPEG instead of PNG. */
export const DEFAULT_MAX_CANVAS_AREA = 12_000_000

/** Single `canvas.toBlob` wrapper shared by every capture path. */
export function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType?: string,
  quality?: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality)
  })
}

export async function captureCanvasAsBlob(
  canvas: HTMLCanvasElement,
  options?: CaptureOptions
): Promise<CaptureResult> {
  if (
    !canvas ||
    !Number.isFinite(canvas.width) ||
    !Number.isFinite(canvas.height) ||
    canvas.width <= 0 ||
    canvas.height <= 0
  ) {
    throw new Error('Invalid canvas dimensions')
  }

  const maxCanvasArea = options?.maxCanvasArea ?? DEFAULT_MAX_CANVAS_AREA
  const canvasArea = canvas.width * canvas.height
  const shouldUseJpeg = canvasArea > maxCanvasArea
  const mimeType = options?.mimeType ?? (shouldUseJpeg ? 'image/jpeg' : 'image/png')
  const rawQuality = options?.quality ?? (shouldUseJpeg ? 0.95 : undefined)
  if (
    rawQuality !== undefined &&
    (typeof rawQuality !== 'number' ||
      !Number.isFinite(rawQuality) ||
      rawQuality < 0 ||
      rawQuality > 1)
  ) {
    throw new Error('Invalid canvas quality')
  }

  const blob = await canvasToBlob(canvas, mimeType, rawQuality)
  if (!blob) {
    throw new Error('Canvas toBlob failed')
  }

  return {
    blob,
    blobUrl: URL.createObjectURL(blob)
  }
}
