import type { PdfFile } from '@shared-core/types'

import { revokeObjectUrl } from '@platform/electron/browserApiUtils'

import type { PdfTab } from '../hooks/types'
import { isSamePdfPath } from '../lib/pdfPathIdentity'

let fallbackViewerSessionCounter = 0

function createFallbackViewerSessionKey(): string {
  fallbackViewerSessionCounter = (fallbackViewerSessionCounter + 1) % Number.MAX_SAFE_INTEGER
  const monotonic =
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? Math.floor(performance.now() * 1000)
      : 0
  return `vs_${Date.now()}_${monotonic}_${fallbackViewerSessionCounter.toString(36)}`
}

export function createViewerSessionKey(): string {
  if (typeof crypto !== 'undefined') {
    if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
    if (typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(16)
      crypto.getRandomValues(bytes)
      bytes[6] = (bytes[6] & 0x0f) | 0x40
      bytes[8] = (bytes[8] & 0x3f) | 0x80
      const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
    }
  }
  return createFallbackViewerSessionKey()
}

export function toPdfFile(file: PdfFile): PdfFile {
  return {
    name: file.name,
    path: file.path,
    streamUrl: file.streamUrl,
    size: file.size
  }
}

/**
 * Whether two registrations describe the same document.
 *
 * A re-registration of the same file gets a new stream URL; that is not a new
 * document and must not reset its viewer session (page, scroll, search).
 */
export function isSamePdfDocument(prev: PdfFile | null | undefined, next: PdfFile): boolean {
  if (!prev) return false
  return isSamePdfPath(prev.path, next.path) && (prev.size ?? null) === (next.size ?? null)
}

/**
 * Revoke a tab's blob stream URL once no remaining tab streams it.
 *
 * Replacement and closing share the rule: a `blob:` URL still referenced by
 * another tab (optionally excluding the tab being replaced) stays alive for
 * that tab; anything else is released immediately.
 */
export function revokePdfBlobUrlIfUnreferenced(
  streamUrl: string | null | undefined,
  tabs: readonly PdfTab[],
  exceptTabId?: string
): void {
  if (!streamUrl?.startsWith('blob:')) return
  const isStillReferenced = tabs.some(
    (tab) => tab.id !== exceptTabId && tab.file?.streamUrl === streamUrl
  )
  if (!isStillReferenced) revokeObjectUrl(streamUrl)
}

export function isSamePdfFull(a: PdfFile | null | undefined, b: PdfFile): boolean {
  if (!a) return false
  return (
    (a.path ?? '') === (b.path ?? '') &&
    (a.streamUrl ?? '') === (b.streamUrl ?? '') &&
    (a.name ?? '') === (b.name ?? '') &&
    (a.size ?? null) === (b.size ?? null)
  )
}

interface PdfTabState {
  pdfTabs: PdfTab[]
  activePdfTabId: string
}

interface PdfTabActions {
  openPdfInTab: (file: PdfFile) => PdfTab
  setActivePdfTab: (tabId: string) => void
  closePdfTab: (tabId: string) => void
  addEmptyPdfTab: () => void
  goToPdfHome: () => void
  openGoogleDriveTab: () => void
  movePdfTab: (tabId: string, targetId: string, placeAfter: boolean) => void
}

export type PdfTabStore = PdfTabState & PdfTabActions
