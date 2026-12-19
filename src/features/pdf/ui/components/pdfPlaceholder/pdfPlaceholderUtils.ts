import { getRelativeTimeFormat } from '@shared/lib/relativeTimeFormat'

import type { RecentItemGroup, RecentItemView, SortMode } from './types'

const MINUTE_IN_MS = 60 * 1000
const HOUR_IN_MS = 60 * MINUTE_IN_MS
const DAY_IN_MS = 24 * HOUR_IN_MS
const WEEK_IN_MS = 7 * DAY_IN_MS

const shortDateFormatters = new Map<string, Intl.DateTimeFormat>()
const justNowLabels: Record<string, string> = {
  'en-US': 'just now',
  'tr-TR': 'az önce'
}

function getShortDateFormatter(locale: string): Intl.DateTimeFormat {
  let formatter = shortDateFormatters.get(locale)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' })
    shortDateFormatters.set(locale, formatter)
  }
  return formatter
}

function resolveLocale(language: string): string {
  if (!language) return 'en-US'
  if (language === 'en') return 'en-US'
  if (language === 'tr') return 'tr-TR'
  return language
}

export function formatRelativeTime(
  timestamp: number,
  language: string,
  now: number = Date.now()
): string {
  const locale = resolveLocale(language)
  const diffMs = Math.min(0, timestamp - now)
  const absMs = Math.abs(diffMs)
  const rtf = getRelativeTimeFormat(locale)

  if (absMs < MINUTE_IN_MS) return justNowLabels[locale] ?? rtf.format(0, 'second')
  if (absMs < HOUR_IN_MS) return rtf.format(Math.round(diffMs / MINUTE_IN_MS), 'minute')
  if (absMs < DAY_IN_MS) return rtf.format(Math.round(diffMs / HOUR_IN_MS), 'hour')
  if (absMs < WEEK_IN_MS) return rtf.format(Math.round(diffMs / DAY_IN_MS), 'day')
  return getShortDateFormatter(locale).format(new Date(timestamp))
}

export function getProgressRatio(page: number, totalPages: number): number {
  if (!Number.isFinite(totalPages) || totalPages <= 0) return 0
  const ratio = page / totalPages
  if (!Number.isFinite(ratio)) return 0
  return Math.max(0, Math.min(ratio, 1))
}

export function processRecentItems(
  recentItems: RecentItemView[],
  searchQuery: string,
  sortMode: SortMode,
  language: string
) {
  // Locale-aware case folding: plain toLowerCase() maps 'I'→'i', which
  // breaks Turkish filename search (DİYABETİK → dıyabetik). Both sides use
  // the UI language's locale so TR users get 'I'→'ı' / 'İ'→'i' rules.
  const locale = resolveLocale(language)
  const query = searchQuery.trim().toLocaleLowerCase(locale)
  const filtered =
    query.length > 0
      ? recentItems.filter((item) => item.name.toLocaleLowerCase(locale).includes(query))
      : recentItems

  // Copy before sorting: when the query is empty `filtered` aliases the
  // memoized prop array, and sorting it in place would mutate the caller's list.
  return [...filtered].sort((a, b) => {
    if (sortMode === 'name') {
      return a.name.localeCompare(b.name, locale)
    }

    const aTs = a.lastOpenedAt || 0
    const bTs = b.lastOpenedAt || 0
    if (aTs === bTs) return a.originalIndex - b.originalIndex
    return bTs - aTs
  })
}

export function groupRecentItems(
  processedItems: RecentItemView[],
  sortMode: SortMode = 'recent'
): RecentItemGroup[] {
  if (sortMode === 'name') {
    return [{ id: 'all', labelKey: null, items: processedItems }]
  }

  const hasTimestamp = processedItems.some(
    (item) => typeof item.lastOpenedAt === 'number' && item.lastOpenedAt > 0
  )
  if (!hasTimestamp) {
    return [{ id: 'all', labelKey: null, items: processedItems }]
  }

  const todayStart = new Date()
  todayStart.setHours(0, 0, 0, 0)
  const todayStartMs = todayStart.getTime()
  const weekStartMs = todayStartMs - WEEK_IN_MS
  const today: RecentItemView[] = []
  const week: RecentItemView[] = []
  const older: RecentItemView[] = []

  for (const item of processedItems) {
    const ts = item.lastOpenedAt || 0
    if (ts >= todayStartMs) {
      today.push(item)
    } else if (ts >= weekStartMs) {
      week.push(item)
    } else {
      older.push(item)
    }
  }

  return [
    { id: 'today', labelKey: 'recent_group_today', items: today },
    { id: 'week', labelKey: 'recent_group_week', items: week },
    { id: 'older', labelKey: 'recent_group_older', items: older }
  ].filter((group) => group.items.length > 0)
}
