/**
 * Layout analysis for PDF text: visual rows, columns, tables and reading order.
 *
 * The extractors in this folder only know *where* a run is (`left/top/width/height`,
 * plus PDF.js's `--font-height`). Everything that turns those boxes into meaning
 * lives here, so whole-page extraction and selection extraction share one
 * implementation:
 *
 *   1. runs            → visual rows (`buildTextFragments`)
 *   2. rows            → horizontal fragments split on large gaps
 *   3. fragments       → table bands (only when the evidence is strong)
 *   4. fragments       → columns, using a whitespace gutter rather than `left`
 *   5. columns + tables→ reading order (`buildPdfFlow`)
 *
 * The ordering rule is deliberately conservative: when no gutter with support on
 * both sides exists, the page stays single-column and the original top-to-bottom
 * order is kept. A wrong column split reorders whole paragraphs, which is far
 * worse than leaving a two-column page in its original order.
 */
import { segmentTextItemsIntoBlocks, type SpatialFragmentEntry } from './pdfTextColumns'
import {
  boundsOf,
  itemFontSize,
  median,
  sortedRowEntries,
  verticalOverlapLength
} from './pdfTextGeometry'
import { type DetectedTable, detectTables } from './pdfTextTableDetection'
import type { PdfFlowBlock, PdfTextFragment, PdfTextItem, PdfTextLine } from './types'

/** Two runs belong to the same visual row when their tops are this close. */
const ROW_TOLERANCE_FACTOR = 0.55
/**
 * A raised/lowered run (superscript, subscript, footnote marker) can sit well
 * above or below the body line while its box still overlaps it. Comparing tops
 * alone would split `Na⁺` into two lines, so vertical overlap is accepted too.
 */
const ROW_OVERLAP_FACTOR = 0.3
/** A horizontal gap wider than this many font sizes starts a new fragment. */
const FRAGMENT_GAP_FACTOR = 0.8
/** A font-size jump this large with a visible gap always starts a new fragment. */
const FRAGMENT_FONT_JUMP_RATIO = 1.6
/** Two runs this different in size are different visual rows when separated. */
const ROW_FONT_COMPATIBILITY_RATIO = 1.5
/** Superscript and subscript characters from Unicode's dedicated blocks. */
const SUPER_SUBSCRIPT = /[\u00B2\u00B3\u00B9\u2070-\u209F]/u

interface BuildPdfFlowOptions {
  /** Turn reliable row/cell geometry into table blocks. Defaults to true. */
  detectTables?: boolean
  /**
   * Selection mode cannot see the rows above the selection, so a short first
   * row is not proof that the selection starts at a table header.
   */
  mode?: 'page' | 'selection'
}

function isWhitespaceOnly(text: string): boolean {
  return text.trim().length === 0
}

/**
 * Whether a gap between two runs is a word space rather than the inside of a
 * word. The punctuation guards are what keep `mg/dL`, `H₂O`, `120/80` and
 * `Na⁺` intact when PDF.js emits them as separate items: a slash, a minus or a
 * closing punctuation mark never receives a fabricated space.
 */
function shouldInsertSpace(
  previousText: string,
  nextText: string,
  gap = Number.POSITIVE_INFINITY,
  fontSize = 0
): boolean {
  if (!previousText || !nextText) return false
  const previous = previousText.at(-1) ?? ''
  const next = nextText[0] ?? ''

  if (/\s/.test(previous) || /\s/.test(next)) return false
  if (SUPER_SUBSCRIPT.test(next)) return false
  // A subscript/superscript that belongs to the word (`H₂O`) is followed by the
  // rest of that word with almost no gap. A real word space after `X⁺` is wider.
  if (SUPER_SUBSCRIPT.test(previous) && fontSize > 0 && gap <= fontSize * 0.2) return false
  if (/[,.;:!?%‰°′″)\]}>»”’…]/.test(next)) return false
  if (/[([{<«“‘]/.test(previous)) return false
  if (previous === '/' || next === '/' || previous === '-' || next === '‐') return false
  if (next === "'" || next === '’') return false
  return true
}

/** Join the runs of one fragment, inserting spaces only where PDF left a gap. */
function joinFragmentItems(items: PdfTextItem[]): string {
  let text = ''
  let previousRight = 0
  let previousFontSize = 0

  for (const item of items) {
    const run = item.text
    if (!run) continue
    if (!text) {
      text = run
      previousRight = item.left + item.width
      previousFontSize = itemFontSize(item)
      continue
    }

    const fontSize = Math.max(previousFontSize, itemFontSize(item))
    const gap = item.left - previousRight
    const shouldAddSpace =
      gap > Math.max(0.4, fontSize * 0.12) && shouldInsertSpace(text, run, gap, fontSize)
    text = shouldAddSpace ? `${text} ${run}` : `${text}${run}`
    previousRight = Math.max(previousRight, item.left + item.width)
    previousFontSize = fontSize
  }

  return text
}

function makeFragment(items: PdfTextItem[], row: number): PdfTextFragment {
  const left = Math.min(...items.map((item) => item.left))
  const right = Math.max(...items.map((item) => item.left + item.width))
  const top = Math.min(...items.map((item) => item.top))
  const bottom = Math.max(...items.map((item) => item.top + item.height))
  return {
    text: joinFragmentItems(items),
    left,
    right,
    top,
    bottom,
    fontSize: median(items.map(itemFontSize)),
    row
  }
}

function rowVerticalProfile(row: PdfTextItem[]) {
  const tops = row.map((item) => item.top)
  const heights = row.map((item) => Math.max(item.height, 1))
  return {
    top: median(tops),
    height: median(heights),
    centre: median(row.map((item) => item.top + Math.max(item.height, 1) / 2)),
    fontSize: median(row.map(itemFontSize))
  }
}

function horizontalGapToItems(item: PdfTextItem, row: readonly PdfTextItem[]): number {
  let rowLeft = Number.POSITIVE_INFINITY
  let rowRight = Number.NEGATIVE_INFINITY
  for (const member of row) {
    if (member.left < rowLeft) rowLeft = member.left
    const memberRight = member.left + member.width
    if (memberRight > rowRight) rowRight = memberRight
  }
  const itemRight = item.left + item.width
  if (item.left > rowRight) return item.left - rowRight
  if (itemRight < rowLeft) return rowLeft - itemRight
  return 0
}

/**
 * Superscript/subscript characters and tiny attached runs (a raised marker,
 * an equation index) may join a line with a different font size. Everything
 * else with a large size jump and a real horizontal gap belongs to a different
 * line/column, even when its box vertically overlaps the line's box.
 */
function isScriptOrAttachedRun(item: PdfTextItem, rowFontSize: number): boolean {
  if (SUPER_SUBSCRIPT.test(item.text)) return true
  const font = itemFontSize(item)
  return (
    item.height <= rowFontSize * 0.75 && item.width <= font * 1.25 && item.text.trim().length <= 3
  )
}

function belongsToSameRow(item: PdfTextItem, row: PdfTextItem[]): boolean {
  const profile = rowVerticalProfile(row)
  const itemFont = itemFontSize(item)
  const rowFont = profile.fontSize
  const minFont = Math.min(itemFont, rowFont)
  const maxFont = Math.max(itemFont, rowFont)
  const gap = horizontalGapToItems(item, row)
  const hasRealGap = gap > Math.max(1, minFont * 0.2)
  const fontRatio = maxFont / Math.max(minFont, 0.001)
  if (
    fontRatio > ROW_FONT_COMPATIBILITY_RATIO &&
    hasRealGap &&
    !isScriptOrAttachedRun(item, rowFont) &&
    !row.some((member) => SUPER_SUBSCRIPT.test(member.text))
  ) {
    return false
  }

  // Compare against the row's median band, never its accumulated min/max
  // envelope: the envelope grows every time an item joins and a tall display
  // line would otherwise swallow every smaller line below it.
  const itemHeight = Math.max(item.height, 1)
  const minHeight = Math.min(profile.height, itemHeight)
  const tolerance = Math.max(2, minHeight * ROW_TOLERANCE_FACTOR)
  const overlapTolerance = Math.max(2, minHeight * ROW_OVERLAP_FACTOR)
  const itemCentre = item.top + itemHeight / 2
  const verticalOverlap = verticalOverlapLength(
    profile.top,
    profile.top + profile.height,
    item.top,
    item.top + itemHeight
  )
  const centreTolerance = Math.max(tolerance, minHeight * 0.7)
  return (
    Math.abs(item.top - profile.top) <= tolerance ||
    (verticalOverlap >= overlapTolerance &&
      Math.abs(itemCentre - profile.centre) <= centreTolerance)
  )
}

/**
 * Groups positioned runs into visual rows, then splits each row on large gaps.
 *
 * Row membership is decided by top proximity and median vertical band, not by
 * DOM order or a growing union box: PDF.js emits runs in content-stream order,
 * which on a two-column page is top-left block then top-right block, and an
 * asymmetric slide mixes large display text with small body lines on overlapping
 * vertical coordinates.
 */
function buildTextFragmentEntries(items: PdfTextItem[]): SpatialFragmentEntry[] {
  const usable = items.filter(
    (item) =>
      item.text.length > 0 && item.width > 0 && item.height > 0 && item.text.trim().length > 0
  )
  if (usable.length === 0) return []

  const sorted = usable.sort((a, b) => a.top - b.top || a.left - b.left)
  const rows: PdfTextItem[][] = []

  for (const item of sorted) {
    const row = rows.at(-1)
    if (!row || !belongsToSameRow(item, row)) {
      rows.push([item])
    } else {
      row.push(item)
    }
  }

  const entries: SpatialFragmentEntry[] = []
  for (const [rowIndex, rowItems] of rows.entries()) {
    const rowSorted = rowItems.sort((a, b) => a.left - b.left)
    let bucket: PdfTextItem[] = []
    let bucketRight = -Infinity
    let bucketRow = rowIndex
    let subRowCount = 0

    const flush = () => {
      if (bucket.length === 0) return
      entries.push({ fragment: makeFragment(bucket, bucketRow), items: bucket })
      bucket = []
    }

    for (const item of rowSorted) {
      if (bucket.length === 0) {
        bucket = [item]
        bucketRight = item.left + item.width
        continue
      }

      const previous = bucket.at(-1) as PdfTextItem
      const itemFont = itemFontSize(item)
      const previousFont = itemFontSize(previous)
      const splitBaseFont = Math.min(itemFont, previousFont)
      const gapBreak = Math.max(8, splitBaseFont * FRAGMENT_GAP_FACTOR)
      const gap = item.left - bucketRight
      const isScriptRun = SUPER_SUBSCRIPT.test(item.text) || SUPER_SUBSCRIPT.test(previous.text)
      const fontJump =
        Math.max(itemFont, previousFont) / Math.max(Math.min(itemFont, previousFont), 0.001)
      const hasFontJump = fontJump >= FRAGMENT_FONT_JUMP_RATIO && !isScriptRun
      const noticeableGap = gap > Math.max(2, splitBaseFont * 0.25)
      const verticalTolerance = Math.max(2, Math.min(item.height, previous.height) * 0.5)
      const isBelowPrevious = item.top > previous.top + verticalTolerance
      const backwardTolerance = Math.max(1, Math.min(item.height, previous.height) * 0.25)
      const isBackwardOverlap = gap < -backwardTolerance
      const isNonWhitespace = !isWhitespaceOnly(item.text) && !isWhitespaceOnly(previous.text)

      const splitByGap = gap > gapBreak && isNonWhitespace
      const splitByFontJump = hasFontJump && noticeableGap && isNonWhitespace
      // A vertically lower item that starts behind the previous item's right
      // edge was folded into this row by a loose vertical test. Joining it
      // would concatenate two different lines without a separator; split and
      // give it its own row index so line reconstruction keeps the break too.
      const splitByBackwardOverlap = isBelowPrevious && isBackwardOverlap && isNonWhitespace

      if (splitByGap || splitByFontJump || splitByBackwardOverlap) {
        flush()
        if (splitByBackwardOverlap) {
          subRowCount += 1
          bucketRow = rowIndex + Math.min(subRowCount, 999) / 1000
        }
        bucket = [item]
        bucketRight = item.left + item.width
      } else {
        bucket.push(item)
        bucketRight = Math.max(bucketRight, item.left + item.width)
      }
    }
    flush()
  }

  return entries
}

function buildTextFragments(items: PdfTextItem[]): PdfTextFragment[] {
  return buildTextFragmentEntries(items).map((entry) => entry.fragment)
}

/** Rebuilds lines for one column: fragments on the same measured row are joined. */
function linesFromFragments(fragments: PdfTextFragment[]): PdfTextLine[] {
  if (fragments.length === 0) return []
  const lines: PdfTextLine[] = []

  for (const [, rowFragments] of sortedRowEntries(fragments)) {
    const ordered = rowFragments.sort((a, b) => a.left - b.left)
    const parts: string[] = []
    for (const fragment of ordered) {
      const part = fragment.text
      if (!part) continue
      if (parts.length > 0 && shouldInsertSpace(parts.at(-1)?.at(-1) ?? '', part)) {
        parts.push(' ')
      }
      parts.push(part)
    }
    const text = parts.join('').trim()

    if (!text) continue
    const lineBounds = boundsOf(ordered)
    lines.push({
      text,
      left: lineBounds.left,
      right: lineBounds.right,
      top: lineBounds.top,
      bottom: lineBounds.bottom,
      fontSize: median(ordered.map((fragment) => fragment.fontSize))
    })
  }

  return lines.sort((a, b) => a.top - b.top || a.left - b.left)
}

/**
 * Turns measured runs into an ordered flow of line blocks, spanners and tables.
 *
 * Runs are partitioned by `page` first. A selection can span pages, and two
 * pages have no shared coordinate system: page 2's first line often has the same
 * `top` as page 1's first line. Grouping them by measured rows would merge text
 * across the page boundary, so each page gets its own analysis and the resulting
 * flows are concatenated in page order.
 */
export function buildPdfFlow(
  items: PdfTextItem[],
  options: BuildPdfFlowOptions = {}
): PdfFlowBlock[] {
  const byPage = new Map<number, PdfTextItem[]>()
  for (const item of items) {
    const page = item.page ?? 0
    const pageItems = byPage.get(page)
    if (pageItems) pageItems.push(item)
    else byPage.set(page, [item])
  }

  if (byPage.size <= 1) return buildPdfFlowForItems(items, options)

  const pages = [...byPage.entries()].sort((a, b) => a[0] - b[0])
  return pages.flatMap(([, pageItems]) => buildPdfFlowForItems(pageItems, options))
}

function buildPdfFlowForItems(items: PdfTextItem[], options: BuildPdfFlowOptions): PdfFlowBlock[] {
  const entries = buildTextFragmentEntries(items)
  if (entries.length === 0) return []
  const fragments = entries.map((entry) => entry.fragment)

  // Tables are detected on the whole page before free text is cut into spatial
  // blocks. A table's rows can be far apart (banded rows, tall cells), and the
  // grid itself would otherwise look like a set of page columns. Detection has
  // to see the header and body together even across a wide separator gap.
  const tables =
    options.detectTables === false
      ? []
      : detectTables(fragments, { requireExplicitHeader: options.mode === 'selection' })
  const tableFragments = new Set(tables.flatMap((table) => table.fragments))
  const freeEntries = entries.filter((entry) => !tableFragments.has(entry.fragment))

  if (freeEntries.length === 0) {
    return tables.sort((a, b) => a.top - b.top).map((table) => table.block)
  }

  // Free text is partitioned into independent 2D blocks first: horizontal
  // whitespace bands, then vertical column gutters, with full-width spanners
  // kept between them. Segmentation runs on merged fragment boxes, so a line
  // emitted as several adjacent runs (e.g. Turkish `İ` + `ntraabdominal Ba`)
  // cannot be split between a gutter and a side column. Row grouping and line
  // reconstruction then run per block.
  const spatialBlocks = segmentTextItemsIntoBlocks(freeEntries)
  const freeBlocks: PdfFlowBlock[] = []
  for (const blockItems of spatialBlocks) {
    const lines = linesFromFragments(buildTextFragments(blockItems))
    if (lines.length > 0) freeBlocks.push({ kind: 'lines', lines })
  }
  return mergeTableAnchors(tables, freeBlocks)
}

/** The first visual line of a block, used to interleave tables with text. */
function flowBlockTop(block: PdfFlowBlock): number {
  if (block.kind === 'lines') {
    return block.lines.length > 0
      ? Math.min(...block.lines.map((line) => line.top))
      : Number.POSITIVE_INFINITY
  }
  if (block.kind === 'spanner') return block.line.top
  return Number.POSITIVE_INFINITY
}

/**
 * Puts detected tables back into the reading sequence.
 *
 * Free text around a table was analysed without the table's fragments, so it is
 * already grouped into blocks. Sorting those blocks by their first line against
 * the table tops keeps the table between the regions above and below it without
 * re-reading geometry.
 */
function mergeTableAnchors(tables: DetectedTable[], freeBlocks: PdfFlowBlock[]): PdfFlowBlock[] {
  if (tables.length === 0) return freeBlocks

  const positioned = [
    ...tables.map((table) => ({ top: table.top, block: table.block })),
    ...freeBlocks.map((block) => ({ top: flowBlockTop(block), block }))
  ]
  positioned.sort((a, b) => a.top - b.top)
  return positioned.map((entry) => entry.block)
}
