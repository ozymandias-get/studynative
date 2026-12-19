/**
 * Deterministic layout-quality metrics for PDF text extraction.
 *
 * The extractor never drops or rewrites content because of this report: it is
 * a small, dependency-free signal a caller (for example the PDF selection menu)
 * can use later to suggest "send as image" when the measured text layer is
 * visually too complex to reconstruct reliably (huge display/body font spread,
 * clipped boxes, overlapping runs). Keeping it separate from the layout pass
 * means the report can evolve without changing extraction's return type.
 */
import { itemFontSize, median, verticalOverlapLength } from './pdfTextGeometry'
import type { PdfTextItem } from './types'

export type PdfLayoutQualityWarning =
  'extreme-font-variance' | 'clipped-items' | 'overlapping-items'

export interface PdfLayoutQualityMetrics {
  itemCount: number
  usableItemCount: number
  minFontSize: number
  medianFontSize: number
  maxFontSize: number
  fontSizeRatio: number
  extremeFontItemCount: number
  clippedItemCount: number
  overlappingItemCount: number
}

export interface PdfLayoutQualityReport {
  /** 0..1; 1 is clean geometry, lower values are harder to reconstruct. */
  score: number
  /** Whether a visual capture is worth suggesting as a fallback. */
  suggestVisualSend: boolean
  warnings: PdfLayoutQualityWarning[]
  metrics: PdfLayoutQualityMetrics
}

const EXTREME_FONT_RATIO = 2.2
const EXTREME_FONT_FACTOR = 1.6
const CLIP_EPSILON = 0.01
const MAX_ACTIVE_WINDOW = 128

function isFiniteBox(item: PdfTextItem): boolean {
  return (
    Number.isFinite(item.left) &&
    Number.isFinite(item.top) &&
    Number.isFinite(item.width) &&
    Number.isFinite(item.height)
  )
}

function countOverlappingPairs(items: readonly PdfTextItem[]): number {
  const sorted = [...items].sort((a, b) => a.top - b.top || a.left - b.left)
  const active: PdfTextItem[] = []
  let pairs = 0

  for (const item of sorted) {
    // Drop items whose bottom is above this one; active is small in practice
    // (one visual line's runs), and the window cap bounds pathological pages.
    for (let index = active.length - 1; index >= 0; index -= 1) {
      const other = active[index]
      if (other.top + other.height <= item.top + CLIP_EPSILON) active.splice(index, 1)
    }

    const itemRight = item.left + item.width
    const itemBottom = item.top + item.height
    for (const other of active) {
      const otherRight = other.left + other.width
      const otherBottom = other.top + other.height
      const overlapX = Math.min(itemRight, otherRight) - Math.max(item.left, other.left)
      const overlapY = verticalOverlapLength(item.top, itemBottom, other.top, otherBottom)
      if (
        overlapX > Math.min(item.width, other.width) * 0.3 &&
        overlapY > Math.min(item.height, other.height) * 0.3
      ) {
        pairs += 1
        break
      }
    }

    active.push(item)
    if (active.length > MAX_ACTIVE_WINDOW) active.shift()
  }
  return pairs
}

export function analyzePdfTextLayoutQuality(items: readonly PdfTextItem[]): PdfLayoutQualityReport {
  const usable = items.filter(
    (item) => item.text.trim().length > 0 && item.width > 0 && item.height > 0
  )
  const fonts = usable.map(itemFontSize).filter((size) => Number.isFinite(size) && size > 0)
  const minFontSize = fonts.length > 0 ? Math.min(...fonts) : 0
  const maxFontSize = fonts.length > 0 ? Math.max(...fonts) : 0
  const medianFontSize = median(fonts)
  const fontSizeRatio = minFontSize > 0 ? maxFontSize / minFontSize : 0

  const extremeFontItemCount =
    medianFontSize > 0
      ? fonts.filter(
          (size) =>
            size > medianFontSize * EXTREME_FONT_FACTOR ||
            size < medianFontSize / EXTREME_FONT_FACTOR
        ).length
      : 0
  const clippedItemCount = items.filter(
    (item) =>
      !isFiniteBox(item) ||
      item.width <= CLIP_EPSILON ||
      item.height <= CLIP_EPSILON ||
      item.left < 0 ||
      item.top < 0
  ).length
  const overlappingItemCount = countOverlappingPairs(usable)

  const warnings: PdfLayoutQualityWarning[] = []
  if (fontSizeRatio >= EXTREME_FONT_RATIO) warnings.push('extreme-font-variance')
  if (clippedItemCount > 0) warnings.push('clipped-items')
  if (overlappingItemCount > 0) warnings.push('overlapping-items')

  let penalty = 0
  if (fontSizeRatio > EXTREME_FONT_RATIO) {
    penalty += Math.min(0.4, (fontSizeRatio - EXTREME_FONT_RATIO) * 0.1)
  }
  penalty += Math.min(0.4, clippedItemCount * 0.1)
  penalty += Math.min(0.4, overlappingItemCount * 0.05)
  const score = Math.max(0, Math.min(1, Math.round((1 - penalty) * 1000) / 1000))

  return {
    score,
    suggestVisualSend: warnings.length > 0 && score < 0.85,
    warnings,
    metrics: {
      itemCount: items.length,
      usableItemCount: usable.length,
      minFontSize,
      medianFontSize,
      maxFontSize,
      fontSizeRatio,
      extremeFontItemCount,
      clippedItemCount,
      overlappingItemCount
    }
  }
}
