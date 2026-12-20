import { getRelativeTimeFormat } from '@shared/lib/relativeTimeFormat'

import i18next from 'i18next'

const MAX_VALID_TIMESTAMP = 8_640_000_000_000_000

export function formatTimeAgo(timestamp: number, language = 'en'): string {
  // Use i18n-like buckets but delegate pluralization to Intl when possible;
  // we keep simple {count} interpolation for consistency with common.json keys.
  // For Turkish 'az önce' etc, caller passes language to pick correct string via Intl or manual.
  const normalizedLanguage = (language || 'en').trim().replaceAll('_', '-')
  const baseLanguage = normalizedLanguage.split('-')[0]?.toLowerCase() ?? 'en'
  const isTurkish = baseLanguage === 'tr'
  const locale =
    isTurkish && !normalizedLanguage.includes('-') ? 'tr-TR' : normalizedLanguage || 'en-US'
  const justNow = i18next.t('time_just_now', {
    lng: baseLanguage,
    defaultValue: isTurkish ? 'az önce' : 'just now'
  })
  if (!Number.isFinite(timestamp) || timestamp < 0 || timestamp > MAX_VALID_TIMESTAMP) {
    return justNow
  }
  const diff = Date.now() - timestamp
  if (!Number.isFinite(diff) || diff <= 0) return justNow
  const minutes = Math.floor(diff / 60000)
  try {
    const rtf = getRelativeTimeFormat(locale)
    if (minutes < 1) {
      // Keep short 'just now' / 'az önce' for <1m to avoid 'in 0 minutes'
      return justNow
    }
    if (minutes < 60) return rtf.format(-minutes, 'minute')
    const hours = Math.floor(minutes / 60)
    if (hours < 24) return rtf.format(-hours, 'hour')
    const days = Math.floor(hours / 24)
    return rtf.format(-days, 'day')
  } catch {
    if (minutes < 1) return justNow
    if (minutes < 60)
      return i18next.t('time_minutes_ago', {
        lng: baseLanguage,
        count: minutes,
        defaultValue: `${minutes}m ago`
      })
    const hours = Math.floor(minutes / 60)
    if (hours < 24)
      return i18next.t('time_hours_ago', {
        lng: baseLanguage,
        count: hours,
        defaultValue: `${hours}h ago`
      })
    const days = Math.floor(hours / 24)
    return i18next.t('time_days_ago', {
      lng: baseLanguage,
      count: days,
      defaultValue: `${days}d ago`
    })
  }
}
