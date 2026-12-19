/**
 * The single entry point both PDF text extractors use.
 *
 * Whole-page extraction and selection extraction differ only in whether heading
 * markers are inferred. Tables, columns, reading order, paragraph continuation
 * and spacing are shared, so the two paths cannot drift into producing different
 * text for the same geometry.
 */
import { buildPdfFlow } from './pdfTextLayout'
import { analyzePdfTextLayoutQuality, type PdfLayoutQualityReport } from './pdfTextLayoutQuality'
import { serializePdfFlow } from './pdfTextSerialization'
import type { PdfTextItem } from './types'

type PdfTextExtractionMode = 'page' | 'selection'

interface ExtractStructuredPdfTextOptions {
  /**
   * `page` may promote measurably larger lines to Markdown headings. `selection`
   * never does: the user selected that text, not a document position, and a
   * partial selection of a heading should not gain `##` it did not contain.
   */
  mode?: PdfTextExtractionMode
  /** 1-based current page number, used to strip a repeated header/footer number. */
  pageNumber?: number
}

function resolvePageNumber(
  items: readonly PdfTextItem[],
  explicit: number | undefined
): number | undefined {
  if (explicit !== undefined && Number.isFinite(explicit) && explicit >= 1) {
    return Math.floor(explicit)
  }
  const pages = new Set<number>()
  for (const item of items) {
    if (item.page !== undefined && Number.isFinite(item.page) && item.page >= 1) {
      pages.add(Math.floor(item.page))
    }
  }
  return pages.size === 1 ? [...pages][0] : undefined
}

/**
 * Converts measured PDF runs into structured text.
 *
 * Returns an empty string when nothing measurable was supplied. Callers decide
 * whether that is "no text on the page" or a fallback to the browser's own
 * selection string.
 */
export function extractStructuredPdfText(
  items: PdfTextItem[],
  options: ExtractStructuredPdfTextOptions = {}
): string {
  const mode = options.mode === 'selection' ? 'selection' : 'page'
  const blocks = buildPdfFlow(items, {
    detectTables: true,
    mode
  })
  return serializePdfFlow(blocks, {
    inferHeadings: mode !== 'selection',
    mode,
    pageNumber: resolvePageNumber(items, options.pageNumber)
  })
}

export interface StructuredPdfTextResult {
  text: string
  quality: PdfLayoutQualityReport
}

/**
 * Diagnostic counterpart of `extractStructuredPdfText`: returns the same text
 * plus a deterministic layout-quality report. Existing callers keep the plain
 * string return; a future UI can use the report to suggest visual capture.
 */
export function extractStructuredPdfTextWithDiagnostics(
  items: PdfTextItem[],
  options: ExtractStructuredPdfTextOptions = {}
): StructuredPdfTextResult {
  return {
    text: extractStructuredPdfText(items, options),
    quality: analyzePdfTextLayoutQuality(items)
  }
}
