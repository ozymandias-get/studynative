import type { PdfTextFragment } from './types'

/** The one geometry tolerance (px) shared by column, layout and table rules. */
export const EPSILON = 0.5

/** Two runs belong to the same visual row when their tops are this close. */
export const ROW_TOLERANCE_FACTOR = 0.55
/** Vertical overlap accepted for raised/lowered runs on the same line. */
export const ROW_OVERLAP_FACTOR = 0.3
/** Centre-distance tolerance for vertically overlapping runs on one line. */
export const ROW_CENTRE_TOLERANCE_FACTOR = 0.7
/** Two runs this different in size are different visual rows when separated. */
export const ROW_FONT_COMPATIBILITY_RATIO = 1.5
/** Superscript and subscript characters from Unicode's dedicated blocks. */
export const SUPER_SUBSCRIPT = /[\u00B2\u00B3\u00B9\u2070-\u209F]/u

/**
 * A run's effective font size: PDF.js's measured `--font-height` when present,
 * otherwise its measured box height. A missing size is never replaced with a
 * fabricated default; height is the only geometry already measured for the run.
 */
export function itemFontSize(item: { fontSize?: number; height: number }): number {
  if (item.fontSize !== undefined && Number.isFinite(item.fontSize) && item.fontSize > 0) {
    return item.fontSize
  }
  return Math.max(item.height, 1)
}

/** The axis-aligned box a set of positioned runs/fragment/lines occupies. */
export interface PdfTextBounds {
  left: number
  right: number
  top: number
  bottom: number
}

export function median(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle]
}

/** Fragments that share the row index measured in `buildTextFragments`. */
function groupByRow(fragments: PdfTextFragment[]): Map<number, PdfTextFragment[]> {
  const rows = new Map<number, PdfTextFragment[]>()
  for (const fragment of fragments) {
    const row = rows.get(fragment.row)
    if (row) row.push(fragment)
    else rows.set(fragment.row, [fragment])
  }
  return rows
}

/** `groupByRow` entries in reading (row-index) order — the order every consumer wants. */
export function sortedRowEntries(fragments: PdfTextFragment[]): [number, PdfTextFragment[]][] {
  return [...groupByRow(fragments).entries()].sort((a, b) => a[0] - b[0])
}

/** The union box of positioned boxes. Callers only pass non-empty sets. */
export function boundsOf(
  boxes: readonly Pick<PdfTextBounds, 'left' | 'right' | 'top' | 'bottom'>[]
): PdfTextBounds {
  return {
    left: Math.min(...boxes.map((box) => box.left)),
    right: Math.max(...boxes.map((box) => box.right)),
    top: Math.min(...boxes.map((box) => box.top)),
    bottom: Math.max(...boxes.map((box) => box.bottom))
  }
}

/** How much two vertical spans overlap; negative when they are disjoint. */
export function verticalOverlapLength(
  firstTop: number,
  firstBottom: number,
  secondTop: number,
  secondBottom: number
): number {
  return Math.min(firstBottom, secondBottom) - Math.max(firstTop, secondTop)
}

/** Horizontal gap from a box to the nearest edge of a set of boxes; 0 when overlapping. */
export function horizontalGapToBoxes(
  box: Pick<PdfTextBounds, 'left' | 'right'>,
  boxes: readonly Pick<PdfTextBounds, 'left' | 'right'>[]
): number {
  let boxesLeft = Number.POSITIVE_INFINITY
  let boxesRight = Number.NEGATIVE_INFINITY
  for (const member of boxes) {
    if (member.left < boxesLeft) boxesLeft = member.left
    if (member.right > boxesRight) boxesRight = member.right
  }
  if (box.left > boxesRight) return box.left - boxesRight
  if (box.right < boxesLeft) return boxesLeft - box.right
  return 0
}

export interface RowBand {
  top: number
  bottom: number
  height: number
  centre: number
}

/** Shared top/overlap/centre test that decides whether two row bands are one visual line. */
export function verticalBandsShareRow(first: RowBand, second: RowBand): boolean {
  const minHeight = Math.min(first.height, second.height)
  const tolerance = Math.max(2, minHeight * ROW_TOLERANCE_FACTOR)
  const overlapTolerance = Math.max(2, minHeight * ROW_OVERLAP_FACTOR)
  const overlap = verticalOverlapLength(first.top, first.bottom, second.top, second.bottom)
  const centreTolerance = Math.max(tolerance, minHeight * ROW_CENTRE_TOLERANCE_FACTOR)
  return (
    Math.abs(first.top - second.top) <= tolerance ||
    (overlap >= overlapTolerance && Math.abs(first.centre - second.centre) <= centreTolerance)
  )
}
