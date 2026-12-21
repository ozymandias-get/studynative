import { STORAGE_KEYS } from '@shared/constants/storageKeys'
import { getStorageItem, removeStorageItem, setStorageItem } from '@shared/hooks/localStorageUtils'
import { Logger, reportSuppressedError } from '@shared/lib/logger'

import { isSamePdfPath } from '../lib/pdfPathIdentity'
import type { LastReadingInfo } from './types'

export const MAX_RECENT_PDFS = 24

function sanitizeInteger(value: unknown, fallback: number, minimum: number): number {
  if (!Number.isInteger(value)) return fallback
  const numeric = Number(value)
  return numeric >= minimum ? numeric : fallback
}

function sanitizeReadingInfo(info: unknown): LastReadingInfo | null {
  if (!info || typeof info !== 'object') return null
  const entry = info as Partial<LastReadingInfo>
  if (typeof entry.path !== 'string' || typeof entry.name !== 'string') return null
  if (!entry.path || !entry.name) return null

  const parsedLastOpenedAt =
    typeof entry.lastOpenedAt === 'number' && Number.isFinite(entry.lastOpenedAt)
      ? entry.lastOpenedAt
      : undefined

  // Page and total must be usable numbers: a NaN, a fraction or a negative
  // value would be passed to the viewer as a page that does not exist.
  const page = sanitizeInteger(entry.page, 1, 1)
  const totalPages = sanitizeInteger(entry.totalPages, 0, 0)

  return {
    name: entry.name,
    page,
    totalPages,
    path: entry.path,
    ...(parsedLastOpenedAt !== undefined ? { lastOpenedAt: parsedLastOpenedAt } : {})
  }
}

export function migrateReadingHistory(): void {
  try {
    const stored = getStorageItem(STORAGE_KEYS.LAST_PDF_READING)
    if (!stored) return

    const parsed = JSON.parse(stored)
    if (!Array.isArray(parsed)) return

    let hasMigrated = false
    const migratedItems = parsed.map((item) => {
      if (
        item &&
        typeof item === 'object' &&
        typeof item.path === 'string' &&
        item.path &&
        typeof item.name === 'string' &&
        item.name
      ) {
        if (item.mode !== undefined || item.libraryId !== undefined) {
          hasMigrated = true
        }
        const { mode, libraryId, ...clean } = item
        return clean
      }
      return item
    })

    if (hasMigrated) {
      setStorageItem(STORAGE_KEYS.LAST_PDF_READING, JSON.stringify(migratedItems))
      Logger.info('[ReadingHistory] Migrated old entries (stripped library fields)')
    }
  } catch (err) {
    reportSuppressedError('readingHistory.migrate', { cause: err })
  }
}

function parseReadingHistory(stored: string | null): LastReadingInfo[] {
  if (!stored) return []

  try {
    const parsed = JSON.parse(stored)
    if (Array.isArray(parsed)) {
      const history = parsed
        .map((item) => sanitizeReadingInfo(item))
        .filter((x): x is NonNullable<typeof x> => x != undefined)
      return history.slice(0, MAX_RECENT_PDFS)
    }

    // Compatibility target: legacy single-entry format is migrated on the next
    // write; keep the reader until v8+ upgrade window closes.
    const legacySingle = sanitizeReadingInfo(parsed)
    return legacySingle ? [legacySingle] : []
  } catch (err) {
    reportSuppressedError('readingHistory.parse', { cause: err })
    return []
  }
}

export function readReadingHistory(): LastReadingInfo[] {
  return parseReadingHistory(getStorageItem(STORAGE_KEYS.LAST_PDF_READING))
}

/** Writes the history and reports whether the store accepted it. */
export function writeReadingHistory(items: LastReadingInfo[]): boolean {
  try {
    if (items.length > 0) {
      return setStorageItem(STORAGE_KEYS.LAST_PDF_READING, JSON.stringify(items))
    }
    return removeStorageItem(STORAGE_KEYS.LAST_PDF_READING)
  } catch (err) {
    reportSuppressedError('readingHistory.write', { cause: err })
    return false
  }
}

export function upsertRecentHistory(
  history: LastReadingInfo[],
  info: LastReadingInfo
): LastReadingInfo[] {
  const filtered = history.filter((item) => !isSamePdfPath(item.path, info.path))
  return [info, ...filtered].slice(0, MAX_RECENT_PDFS)
}
