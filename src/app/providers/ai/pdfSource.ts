/**
 * PDF kaynak metadata'sı — her taslak öğesinin hangi belgeden, hangi
 * sayfadan (veya sayfa aralığından) geldiğini ve belgenin toplam sayfa
 * sayısını taşır. Gönderim anındaki aktif sayfa değil, seçim/yakalama
 * anındaki gerçek sayfa kaydedilir.
 */
import { pdfDocumentId } from '@shared/lib/pdfDocumentIdentity'

import i18next from 'i18next'

type PdfCaptureKind = 'text-selection' | 'full-page-text' | 'full-page-image' | 'area-image'

export interface PdfSourceMeta {
  /** Kararlı belge kimliği: path + streamUrl + name + size birleşimi. */
  docId: string
  /** Kullanıcıya gösterilecek kısa belge adı (varsa). */
  docName?: string
  /** 1-based kaynak sayfa. */
  page: number
  /** Çok sayfalı seçimlerde bitiş sayfası (tek sayfada yok). */
  pageEnd?: number
  /** Biliniyorsa toplam sayfa sayısı. Bilinmiyorsa uydurma sayı yazılmaz. */
  totalPages?: number
  captureKind: PdfCaptureKind
  createdAt: number
}

interface PdfFileIdentity {
  path?: string | null
  streamUrl?: string | null
  name?: string | null
  size?: number | null
}

export function buildPdfSourceMeta(input: {
  file?: PdfFileIdentity | null
  page: number
  pageEnd?: number
  totalPages?: number
  captureKind: PdfCaptureKind
  createdAt?: number
}): PdfSourceMeta {
  const page = Number.isFinite(input.page) && input.page >= 1 ? Math.floor(input.page) : 1
  let pageEnd: number | undefined
  if (input.pageEnd !== undefined && Number.isFinite(input.pageEnd)) {
    const end = Math.floor(input.pageEnd)
    if (end > page) pageEnd = end
  }
  let totalPages: number | undefined
  if (
    input.totalPages !== undefined &&
    Number.isFinite(input.totalPages) &&
    input.totalPages >= 1
  ) {
    totalPages = Math.floor(input.totalPages)
  }
  return {
    docId: pdfDocumentId(input.file, 'unknown-doc'),
    docName: input.file?.name ?? undefined,
    page,
    pageEnd,
    totalPages,
    captureKind: input.captureKind,
    createdAt: input.createdAt ?? Date.now()
  }
}

/**
 * "13/59", "11–13/59" veya toplam bilinmiyorsa "13" döner.
 * Uydurma toplam yazılmaz.
 */
export function formatSourcePages(source: PdfSourceMeta | null | undefined): string | null {
  if (!source || !Number.isFinite(source.page)) return null
  const start = Math.floor(source.page)
  if (start < 1) return null
  const end = source.pageEnd && source.pageEnd > start ? Math.floor(source.pageEnd) : null
  const range = end ? `${start}–${end}` : `${start}`
  if (source.totalPages && source.totalPages >= 1) {
    return `${range}/${Math.floor(source.totalPages)}`
  }
  return range
}

function buildSourceHeader(
  source: PdfSourceMeta | null | undefined,
  kind: 'text' | 'image'
): string | null {
  if (!source || !Number.isFinite(source.page)) return null
  const start = Math.floor(source.page)
  if (start < 1) return null
  const end = source.pageEnd && source.pageEnd > start ? Math.floor(source.pageEnd) : null
  const pageWord = i18next.t('page')
  const pageLabel = end ? `${pageWord} ${start}–${end}` : `${pageWord} ${start}`
  return kind === 'text' ? `📄 ${pageLabel}` : `🖼️ ${pageLabel}`
}

/** "📄 Sayfa 13" — AI'ye giden kaynak başlığı. */
export function buildTextSourceHeader(source: PdfSourceMeta | null | undefined): string | null {
  return buildSourceHeader(source, 'text')
}

/** "🖼️ Sayfa 13" */
export function buildImageSourceHeader(source: PdfSourceMeta | null | undefined): string | null {
  return buildSourceHeader(source, 'image')
}

/**
 * Metni kaynak başlığıyla süsle. Kaynak yoksa metni olduğu gibi döndür.
 * Kullanıcının prompt/notundan ayrı bir meta satırı olarak başa eklenir.
 * Zaten aynı başlıkla başlayan metni ikinci kez süslemeyiz; böylece taslağı
 * tekrar gönderime hazırlarken `📄 Sayfa X` satırı iki kez oluşmaz.
 */
export function decorateTextWithSource(
  text: string,
  source: PdfSourceMeta | null | undefined,
  kind: 'text' | 'image'
): string {
  const header = buildSourceHeader(source, kind)
  if (!header) return text
  if (!text) return header
  if (text === header || text.startsWith(`${header}\n`) || text.startsWith(`${header}\r\n`)) {
    return text
  }
  return `${header}\n${text}`
}
