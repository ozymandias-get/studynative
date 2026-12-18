import type { PdfSelection } from '@shared-core/types'

const objectUrls = new Set<string>()
let isBeforeUnloadListenerRegistered = false

interface NavigatorWithUserAgentData extends Navigator {
  userAgentData?: {
    platform?: string
  }
}

function mapPlatformName(raw: string): string | null {
  const platform = raw.toLowerCase()
  if (platform.includes('mac')) return 'darwin'
  if (platform.includes('win')) return 'win32'
  if (platform.includes('linux')) return 'linux'
  return null
}

export const getPlatform = (): string => {
  if (typeof navigator === 'undefined') return 'web'
  const modernPlatform = (navigator as NavigatorWithUserAgentData).userAgentData?.platform
  if (typeof modernPlatform === 'string' && modernPlatform) {
    return mapPlatformName(modernPlatform) ?? 'web'
  }
  const legacyPlatform = typeof navigator.platform === 'string' ? navigator.platform : ''
  if (legacyPlatform) {
    return mapPlatformName(legacyPlatform) ?? 'web'
  }
  const userAgent = typeof navigator.userAgent === 'string' ? navigator.userAgent : ''
  return mapPlatformName(userAgent) ?? 'web'
}

export const toMapRecord = <T>(map: Map<string, T>): Record<string, T> => {
  const record: Record<string, T> = {}
  for (const [key, value] of map.entries()) {
    // Assignment to `__proto__` would mutate the prototype and drop the own
    // entry; the other two names shadow Object.prototype helpers. Skip them so
    // untrusted map keys cannot pollute or corrupt the record.
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue
    Object.defineProperty(record, key, {
      value,
      enumerable: true,
      configurable: true,
      writable: true
    })
  }
  return record
}

const trackObjectUrl = (objectUrl: string): string => {
  objectUrls.add(objectUrl)
  return objectUrl
}

const revokeTrackedObjectUrls = (): void => {
  for (const objectUrl of objectUrls) {
    URL.revokeObjectURL(objectUrl)
  }
  objectUrls.clear()
}

/**
 * Revoke a single tracked object URL.  Call this when a PDF tab is closed
 * or a new document is loaded to prevent Object URL accumulation in SPA
 * mode (where beforeunload may not fire for hours).
 */
export const revokeObjectUrl = (objectUrl: string): void => {
  if (objectUrls.has(objectUrl)) {
    URL.revokeObjectURL(objectUrl)
    objectUrls.delete(objectUrl)
  }
}

export const registerBeforeUnloadCleanup = (): void => {
  if (typeof window !== 'undefined' && !isBeforeUnloadListenerRegistered) {
    window.addEventListener('beforeunload', revokeTrackedObjectUrls, { once: true })
    isBeforeUnloadListenerRegistered = true
  }
}

export const selectPdfInBrowser = (): Promise<PdfSelection | null> => {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.pdf,application/pdf'
    const cleanup = () => {
      input.onchange = null
      input.oncancel = null
    }
    input.oncancel = () => {
      cleanup()
      resolve(null)
    }
    input.onchange = () => {
      const file = input.files?.[0]
      if (!file) {
        cleanup()
        resolve(null)
        return
      }

      const hasPdfMime = file.type === 'application/pdf'
      const hasPdfExtension = /\.pdf$/i.test(file.name)
      const hasRejectedMime =
        file.type !== '' &&
        file.type !== 'application/pdf' &&
        file.type !== 'application/octet-stream'
      if (!hasPdfMime && !(hasPdfExtension && !hasRejectedMime)) {
        cleanup()
        resolve(null)
        return
      }

      const streamUrl = trackObjectUrl(URL.createObjectURL(file))
      cleanup()
      resolve({
        path: '',
        name: file.name,
        size: file.size,
        streamUrl
      })
    }
    input.click()
  })
}
