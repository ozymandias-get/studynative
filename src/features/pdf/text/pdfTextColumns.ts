/**
 * Spatial block and column segmentation for PDF text layout.
 *
 * Free text is partitioned before row grouping: full-width vertical whitespace
 * bands, persistent column-layout changes and vertical gutters are detected on
 * merged fragment boxes, with full-width spanners kept between the independent
 * blocks. A fragment is already the union of adjacent same-row runs (for example
 * Turkish `İ` + `ntraabdominal Ba` + `şınç Ölçümü`), so gutter analysis never
 * sees a single visual line split into left/middle/right runs.
 *
 * Tables are detected and removed by the caller before this pass, so a table
 * grid never looks like a page gutter.
 */
import { EPSILON, median, type PdfTextBounds, verticalOverlapLength } from './pdfTextGeometry'
import type { PdfTextFragment, PdfTextItem } from './types'

/** One merged visual fragment and the measured runs it contains. */
export interface SpatialFragmentEntry {
  fragment: PdfTextFragment
  items: PdfTextItem[]
}

const SPATIAL_DEPTH_LIMIT = 8
const SCRIPT_RUN = /[\u00B2\u00B3\u00B9\u2070-\u209F]/u
const SAME_ROW_FONT_RATIO = 1.5

function fragmentRight(entry: SpatialFragmentEntry): number {
  return entry.fragment.right
}

function fragmentHeight(entry: SpatialFragmentEntry): number {
  return Math.max(entry.fragment.bottom - entry.fragment.top, 1)
}

function entriesBounds(entries: readonly SpatialFragmentEntry[]): PdfTextBounds {
  let left = Number.POSITIVE_INFINITY
  let right = Number.NEGATIVE_INFINITY
  let top = Number.POSITIVE_INFINITY
  let bottom = Number.NEGATIVE_INFINITY
  for (const entry of entries) {
    const fragment = entry.fragment
    if (fragment.left < left) left = fragment.left
    if (fragment.right > right) right = fragment.right
    if (fragment.top < top) top = fragment.top
    if (fragment.bottom > bottom) bottom = fragment.bottom
  }
  return { left, right, top, bottom }
}

function horizontalGapToRow(
  entry: SpatialFragmentEntry,
  row: readonly SpatialFragmentEntry[]
): number {
  let rowLeft = Number.POSITIVE_INFINITY
  let rowRight = Number.NEGATIVE_INFINITY
  for (const member of row) {
    const fragment = member.fragment
    if (fragment.left < rowLeft) rowLeft = fragment.left
    if (fragment.right > rowRight) rowRight = fragment.right
  }
  const fragment = entry.fragment
  if (fragment.left > rowRight) return fragment.left - rowRight
  if (fragment.right < rowLeft) return rowLeft - fragment.right
  return 0
}

/** Whether two entries sit on the same visual line with compatible type size. */
function sharesVisualRow(first: SpatialFragmentEntry, second: SpatialFragmentEntry): boolean {
  const a = first.fragment
  const b = second.fragment
  const aHeight = fragmentHeight(first)
  const bHeight = fragmentHeight(second)
  const minHeight = Math.min(aHeight, bHeight)
  const maxFont = Math.max(a.fontSize, b.fontSize)
  const minFont = Math.min(a.fontSize, b.fontSize)
  if (maxFont / Math.max(minFont, 0.001) > SAME_ROW_FONT_RATIO) return false

  const tolerance = Math.max(2, minHeight * 0.55)
  const overlapTolerance = Math.max(2, minHeight * 0.3)
  const overlap = verticalOverlapLength(a.top, a.bottom, b.top, b.bottom)
  const aCentre = (a.top + a.bottom) / 2
  const bCentre = (b.top + b.bottom) / 2
  const centreTolerance = Math.max(tolerance, minHeight * 0.7)
  return (
    Math.abs(a.top - b.top) <= tolerance ||
    (overlap >= overlapTolerance && Math.abs(aCentre - bCentre) <= centreTolerance)
  )
}

/** Groups entries by shared visual line for layout-change detection only. */
function clusterSignatureRows(entries: readonly SpatialFragmentEntry[]): SpatialFragmentEntry[][] {
  const sorted = [...entries].sort(
    (a, b) => a.fragment.top - b.fragment.top || a.fragment.left - b.fragment.left
  )
  const rows: SpatialFragmentEntry[][] = []
  for (const entry of sorted) {
    const row = rows.at(-1)
    if (!row) {
      rows.push([entry])
      continue
    }
    const anchor = row[0].fragment
    const fragment = entry.fragment
    const tolerance = Math.max(2, Math.min(fragmentHeight(row[0]), fragmentHeight(entry)) * 0.55)
    const fontRatio =
      Math.max(anchor.fontSize, fragment.fontSize) /
      Math.max(Math.min(anchor.fontSize, fragment.fontSize), 0.001)
    const gap = horizontalGapToRow(entry, row)
    const scriptException =
      SCRIPT_RUN.test(fragment.text) || row.some((member) => SCRIPT_RUN.test(member.fragment.text))
    const incompatibleFont =
      fontRatio > SAME_ROW_FONT_RATIO &&
      gap > Math.max(1, Math.min(fragmentHeight(row[0]), fragmentHeight(entry)) * 0.2) &&
      !scriptException
    if (Math.abs(fragment.top - anchor.top) <= tolerance && !incompatibleFont) {
      row.push(entry)
    } else {
      rows.push([entry])
    }
  }
  return rows
}

function rowColumnSignature(
  row: readonly SpatialFragmentEntry[],
  overallWidth: number
): string | null {
  if (row.length < 2) return null
  const sorted = [...row].sort((a, b) => a.fragment.left - b.fragment.left)
  const clusters: { left: number; right: number }[] = []
  for (const entry of sorted) {
    const fragment = entry.fragment
    const gapBreak = Math.max(8, fragment.fontSize * 0.8)
    const last = clusters.at(-1)
    if (last && fragment.left - last.right <= gapBreak) {
      last.right = Math.max(last.right, fragment.right)
    } else {
      clusters.push({ left: fragment.left, right: fragment.right })
    }
  }
  const narrow = clusters.filter((cluster) => cluster.right - cluster.left < overallWidth * 0.7)
  if (narrow.length < 2) return null
  const tolerance = Math.max(4, median(row.map((entry) => entry.fragment.fontSize)) * 1.2)
  const starts: number[] = []
  for (const cluster of narrow) {
    const previous = starts.at(-1)
    if (previous !== undefined && Math.abs(cluster.left - previous) <= tolerance) continue
    starts.push(cluster.left)
  }
  if (starts.length < 2) return null
  return starts.map((left) => Math.round(left / tolerance)).join(',')
}

/**
 * Cuts a region where the number/positions of columns changes persistently,
 * even without a large vertical gap. Single-fragment rows never trigger a cut:
 * an asymmetric side-by-side layout has many of those and they must not split
 * a column into horizontal slices.
 */
function splitEntriesByLayoutSignature(
  entries: readonly SpatialFragmentEntry[]
): SpatialFragmentEntry[][] {
  if (entries.length < 2) return [[...entries]]
  const bounds = entriesBounds(entries)
  const overallWidth = Math.max(bounds.right - bounds.left, 1)
  const measured = clusterSignatureRows(entries).map((row) => {
    const rowBounds = entriesBounds(row)
    return {
      entries: row,
      top: rowBounds.top,
      signature: rowColumnSignature(row, overallWidth)
    }
  })
  if (measured.length < 3) return [[...entries]]

  const regions: SpatialFragmentEntry[][] = []
  let current: SpatialFragmentEntry[] = []
  const flush = () => {
    if (current.length > 0) regions.push(current)
    current = []
  }

  for (let index = 0; index < measured.length; index += 1) {
    const row = measured[index]
    if (current.length > 0 && index > 0) {
      const previous = measured[index - 1]
      const next = measured[index + 1]
      const isPersistentChange =
        row.signature !== null &&
        previous.signature !== null &&
        next !== undefined &&
        next.signature === row.signature &&
        row.signature !== previous.signature
      if (isPersistentChange) flush()
    }
    current.push(...row.entries)
  }
  flush()
  return regions.length > 1 ? regions : [[...entries]]
}

/**
 * Splits entries on vertical whitespace bands that run across the full width.
 * The gap threshold is based on the largest local font so wrapped lines of a
 * large display heading are not torn into separate regions; a real region
 * break (or a huge section gap) still splits.
 */
function splitEntriesByVerticalGaps(
  entries: readonly SpatialFragmentEntry[]
): SpatialFragmentEntry[][] {
  if (entries.length < 2) return [[...entries]]
  const maxFontSize = Math.max(...entries.map((entry) => entry.fragment.fontSize))
  const cutGap = Math.max(18, maxFontSize * 2.2)
  const sorted = [...entries].sort(
    (a, b) => a.fragment.top - b.fragment.top || a.fragment.left - b.fragment.left
  )
  const groups: SpatialFragmentEntry[][] = []
  let current: SpatialFragmentEntry[] = []
  let currentBottom = Number.NEGATIVE_INFINITY

  for (const entry of sorted) {
    const fragment = entry.fragment
    if (current.length > 0 && fragment.top - currentBottom > cutGap) {
      groups.push(current)
      current = [entry]
      currentBottom = fragment.bottom
    } else {
      current.push(entry)
      currentBottom = Math.max(currentBottom, fragment.bottom)
    }
  }
  if (current.length > 0) groups.push(current)
  return groups.length > 1 ? groups : [[...entries]]
}

interface GutterSample {
  x: number
  valid: boolean
  crossingHeight: number
}

/**
 * Finds a vertical gutter on merged fragment boxes while tolerating full-width
 * spanners (a heading crossing the gutter). Each candidate x is scored by how
 * much fragment height crosses it; the widest corridor with the least crossing
 * height wins, provided left/right content overlaps vertically.
 */
function findColumnGutter(entries: readonly SpatialFragmentEntry[]): number | null {
  if (entries.length < 2) return null
  const bounds = entriesBounds(entries)
  const width = bounds.right - bounds.left
  if (width <= 0) return null

  const medianFont = median(entries.map((entry) => entry.fragment.fontSize))
  const minGutterWidth = Math.max(10, Math.min(medianFont * 1.1, 32))
  const start = bounds.left + width * 0.1
  const end = bounds.right - width * 0.1
  if (end <= start) return null

  const step = Math.max(1, Math.min(4, width / 200))
  const samples: GutterSample[] = []
  const totalFragmentHeight = entries.reduce((sum, entry) => sum + fragmentHeight(entry), 0)
  const verticalSpan = Math.max(bounds.bottom - bounds.top, 1)
  // Full-width spanners (a heading crossing the gutter) are tolerated, but
  // most of the page crossing one x is a single-column page, not a spanner on
  // top of two columns. Without this cap an ordinary prose page can be sliced
  // into "spanning" prose and fake side fragments.
  const maxCrossingHeight = Math.min(totalFragmentHeight * 0.45, verticalSpan * 0.6)

  for (let x = start; x <= end; x += step) {
    let leftCount = 0
    let rightCount = 0
    let leftTop = Number.POSITIVE_INFINITY
    let leftBottom = Number.NEGATIVE_INFINITY
    let rightTop = Number.POSITIVE_INFINITY
    let rightBottom = Number.NEGATIVE_INFINITY
    let crossingHeight = 0

    for (const entry of entries) {
      const fragment = entry.fragment
      if (fragment.right <= x + EPSILON) {
        leftCount += 1
        if (fragment.top < leftTop) leftTop = fragment.top
        if (fragment.bottom > leftBottom) leftBottom = fragment.bottom
      } else if (fragment.left >= x - EPSILON) {
        rightCount += 1
        if (fragment.top < rightTop) rightTop = fragment.top
        if (fragment.bottom > rightBottom) rightBottom = fragment.bottom
      } else {
        crossingHeight += fragmentHeight(entry)
      }
    }

    let valid = false
    if (leftCount > 0 && rightCount > 0 && crossingHeight <= maxCrossingHeight) {
      const minHeight = Math.min(leftBottom - leftTop, rightBottom - rightTop)
      if (minHeight <= 0) {
        valid = true
      } else {
        const overlap = verticalOverlapLength(leftTop, leftBottom, rightTop, rightBottom)
        valid = overlap >= minHeight * 0.2
      }
    }
    samples.push({ x, valid, crossingHeight })
  }

  let minCrossing = Number.POSITIVE_INFINITY
  for (const sample of samples) {
    if (sample.valid && sample.crossingHeight < minCrossing) minCrossing = sample.crossingHeight
  }
  if (!Number.isFinite(minCrossing)) return null

  let best: { start: number; end: number } | null = null
  let runStart: number | null = null
  let runEnd = 0
  const closeRun = () => {
    if (runStart === null) return
    const runWidth = runEnd - runStart
    if (runWidth >= minGutterWidth && (!best || runWidth > best.end - best.start)) {
      best = { start: runStart, end: runEnd }
    }
    runStart = null
  }

  for (const sample of samples) {
    const isFree = sample.valid && sample.crossingHeight <= minCrossing + 0.5
    if (isFree) {
      if (runStart === null) runStart = sample.x
      runEnd = sample.x
    } else {
      closeRun()
    }
  }
  closeRun()
  if (!best) return null

  const gutter = best as { start: number; end: number }
  const centre = (gutter.start + gutter.end) / 2
  const left = entries.filter((entry) => fragmentRight(entry) <= centre + EPSILON)
  const right = entries.filter((entry) => entry.fragment.left >= centre - EPSILON)
  if (left.length === 0 || right.length === 0) return null

  const leftBounds = entriesBounds(left)
  const rightBounds = entriesBounds(right)
  const minHeight = Math.min(
    leftBounds.bottom - leftBounds.top,
    rightBounds.bottom - rightBounds.top
  )
  if (minHeight > 0) {
    const overlap = verticalOverlapLength(
      leftBounds.top,
      leftBounds.bottom,
      rightBounds.top,
      rightBounds.bottom
    )
    if (overlap < minHeight * 0.2) return null
  }
  return centre
}

function splitAroundSpanningEntries(
  entries: readonly SpatialFragmentEntry[],
  spanning: readonly SpatialFragmentEntry[],
  depth: number
): SpatialFragmentEntry[][] {
  const spanningSet = new Set(spanning)
  const sortedSpanning = [...spanning].sort(
    (a, b) => a.fragment.top - b.fragment.top || a.fragment.left - b.fragment.left
  )
  const groups: SpatialFragmentEntry[][] = []
  let group: SpatialFragmentEntry[] = []
  let groupBottom = Number.NEGATIVE_INFINITY

  for (const entry of sortedSpanning) {
    if (group.length === 0) {
      group = [entry]
      groupBottom = entry.fragment.bottom
      continue
    }
    const groupFont = median(group.map((member) => member.fragment.fontSize))
    const tolerance = Math.max(4, Math.max(entry.fragment.fontSize, groupFont) * 1.5)
    if (entry.fragment.top - groupBottom <= tolerance) {
      group.push(entry)
      groupBottom = Math.max(groupBottom, entry.fragment.bottom)
    } else {
      groups.push(group)
      group = [entry]
      groupBottom = entry.fragment.bottom
    }
  }
  if (group.length > 0) groups.push(group)

  let remaining = entries.filter((entry) => !spanningSet.has(entry))
  const blocks: SpatialFragmentEntry[][] = []

  for (let spanGroup of groups) {
    // Safety net: any other fragment on the same visual row as a spanner
    // belongs to that row, never to a side column. This keeps a heading split
    // into runs on one line from leaking individual pieces into columns.
    const absorbed = remaining.filter((entry) =>
      spanGroup.some((member) => sharesVisualRow(member, entry))
    )
    if (absorbed.length > 0) {
      const absorbedSet = new Set(absorbed)
      spanGroup = [...spanGroup, ...absorbed]
      remaining = remaining.filter((entry) => !absorbedSet.has(entry))
    }

    const groupTop = Math.min(...spanGroup.map((entry) => entry.fragment.top))
    const before = remaining.filter((entry) => entry.fragment.top < groupTop - EPSILON)
    remaining = remaining.filter((entry) => entry.fragment.top >= groupTop - EPSILON)
    if (before.length > 0) blocks.push(...segmentEntries(before, depth + 1))
    blocks.push(spanGroup)
  }

  if (remaining.length > 0) blocks.push(...segmentEntries(remaining, depth + 1))
  return blocks
}

function segmentEntries(
  entries: readonly SpatialFragmentEntry[],
  depth: number
): SpatialFragmentEntry[][] {
  if (entries.length <= 1 || depth >= SPATIAL_DEPTH_LIMIT) return [[...entries]]

  // 1. Full-width vertical whitespace bands (region boundaries).
  const bands = splitEntriesByVerticalGaps(entries)
  if (bands.length > 1) {
    return bands.flatMap((band) => segmentEntries(band, depth + 1))
  }

  // 2. Persistent column-layout changes without a large vertical gap.
  const regions = splitEntriesByLayoutSignature(entries)
  if (regions.length > 1) {
    return regions.flatMap((region) => segmentEntries(region, depth + 1))
  }

  // 3. Vertical gutter → independent columns, with full-width spanners as
  //    horizontal separators rather than column members.
  const gutter = findColumnGutter(entries)
  if (gutter !== null) {
    const left: SpatialFragmentEntry[] = []
    const right: SpatialFragmentEntry[] = []
    const spanning: SpatialFragmentEntry[] = []
    for (const entry of entries) {
      const fragment = entry.fragment
      if (fragment.left < gutter - EPSILON && fragment.right > gutter + EPSILON) {
        spanning.push(entry)
      } else if (fragment.left + (fragment.right - fragment.left) / 2 < gutter) {
        left.push(entry)
      } else {
        right.push(entry)
      }
    }

    if (spanning.length > 0 && (left.length > 0 || right.length > 0)) {
      return splitAroundSpanningEntries(entries, spanning, depth)
    }
    if (left.length > 0 && right.length > 0) {
      const leftBlocks = segmentEntries(left, depth + 1)
      const rightBlocks = segmentEntries(right, depth + 1)
      return [...leftBlocks, ...rightBlocks]
    }
  }

  return [[...entries]]
}

/**
 * Partitions merged free-text fragments into reading-order spatial blocks:
 * horizontal bands, then independent columns, with full-width spanners kept
 * between them. Returns each block's own items list; row grouping and line
 * building run separately inside each block.
 */
export function segmentTextItemsIntoBlocks(
  entries: readonly SpatialFragmentEntry[]
): PdfTextItem[][] {
  const usable = entries.filter(
    (entry) =>
      entry.fragment.text.trim().length > 0 &&
      entry.fragment.right - entry.fragment.left > 0 &&
      entry.fragment.bottom - entry.fragment.top > 0
  )
  if (usable.length === 0) return []
  return segmentEntries(usable, 0)
    .filter((block) => block.length > 0)
    .map((block) => block.flatMap((entry) => entry.items))
}
