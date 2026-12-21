/**
 * Acquire an opaque 2D context without assuming every canvas implementation
 * supports the `alpha` hint. Non-standard or mocked environments return `null`
 * instead of throwing.
 */
export function getOpaque2dContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
  try {
    return canvas.getContext('2d', { alpha: false })
  } catch {
    // Non-standard canvas environments render without a context hint.
    return null
  }
}
