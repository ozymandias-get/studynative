import { readBlobAsDataUrl } from '@shared/lib/readBlobAsDataUrl'

function buildPendingSuffix(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return Math.random().toString(36).slice(2, 10)
}

export function buildPendingId(prefix: 'text' | 'image'): string {
  return `${prefix}_${Date.now()}_${buildPendingSuffix()}`
}

export function clearBrowserTextSelection(): void {
  if (typeof window === 'undefined' || typeof window.getSelection !== 'function') {
    return
  }

  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) {
    return
  }

  selection.removeAllRanges()
}

/**
 * Converts a blob: URL to a data: URL by fetching and re-reading the blob.
 * Used by the draft-queue send path to normalize image sources.
 */
export async function blobUrlToDataUrl(blobUrl: string): Promise<string> {
  let parsed: URL
  try {
    parsed = new URL(blobUrl)
  } catch {
    throw new Error('blobUrlToDataUrl requires a valid blob: URL')
  }
  if (parsed.protocol !== 'blob:') {
    throw new Error('blobUrlToDataUrl requires a blob: URL')
  }
  const response = await fetch(parsed.href)
  if (!response.ok) {
    throw new Error(`Failed to fetch blob URL: HTTP ${response.status}`)
  }
  const blob = await response.blob()
  const dataUrl = await readBlobAsDataUrl(blob)
  if (dataUrl === null) {
    throw new Error('Failed to read blob URL as a data URL')
  }
  return dataUrl
}
