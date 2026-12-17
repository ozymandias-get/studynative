import { AppIcon, getAiIcon } from '@ui/components/Icons'

import { Clock01Icon, File02Icon } from '@hugeicons/core-free-icons'
import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { isValidLastUsedAt, type RecentAiWorkEntry } from '../../lib/recentWork'
import type { AiSiteMap } from '../../model/home'
import { safeAiAccentColor } from '../../model/home'
import { getHomeCardGridClass } from './homeCardPrimitives'
import HomeCardShell from './HomeCardShell'
import { useHomeCardRemove } from './useHomeCardRemove'

interface AiHomeRecentWorkProps {
  aiSites: AiSiteMap
  entries: RecentAiWorkEntry[]
  onOpen: (modelId: string, url: string) => void
  onRemove: (id: string) => void
  /** False while the enclosing accordion section is collapsed. */
  isActive?: boolean
}

const relativeTimeFormatters = new Map<string, Intl.RelativeTimeFormat>()
function getRelativeTimeFormatter(language: string): Intl.RelativeTimeFormat {
  let formatter = relativeTimeFormatters.get(language)
  if (!formatter) {
    formatter = new Intl.RelativeTimeFormat(language, { numeric: 'auto' })
    relativeTimeFormatters.set(language, formatter)
  }
  return formatter
}

const shortDateFormatters = new Map<string, Intl.DateTimeFormat>()
function getShortDateFormatter(language: string): Intl.DateTimeFormat {
  let formatter = shortDateFormatters.get(language)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short' })
    shortDateFormatters.set(language, formatter)
  }
  return formatter
}

const absoluteDateTimeFormatters = new Map<string, Intl.DateTimeFormat>()
function getAbsoluteDateTimeFormatter(language: string): Intl.DateTimeFormat {
  let formatter = absoluteDateTimeFormatters.get(language)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' })
    absoluteDateTimeFormatters.set(language, formatter)
  }
  return formatter
}

/** "az önce", "5 dk önce", "3 sa önce", "2 gün önce" or a short date. */
export function formatLastUsed(
  timestamp: number,
  now: number,
  language: string,
  justNow: string,
  absoluteLabel: (value: number) => string
): { relative: string; absolute: string | null } {
  if (!isValidLastUsedAt(timestamp)) return { relative: justNow, absolute: null }

  // A future timestamp is a clock skew, not a scheduled chat: show it as recent
  // instead of "in 5 minutes".
  const diff = Math.min(0, timestamp - now)
  const absolute = Math.abs(diff)
  if (absolute < 60_000) return { relative: justNow, absolute: absoluteLabel(timestamp) }

  const relativeFormatter = getRelativeTimeFormatter(language)
  if (absolute < 3_600_000) {
    return {
      relative: relativeFormatter.format(Math.round(diff / 60_000), 'minute'),
      absolute: absoluteLabel(timestamp)
    }
  }
  if (absolute < 86_400_000) {
    return {
      relative: relativeFormatter.format(Math.round(diff / 3_600_000), 'hour'),
      absolute: absoluteLabel(timestamp)
    }
  }
  if (absolute < 7 * 86_400_000) {
    return {
      relative: relativeFormatter.format(Math.round(diff / 86_400_000), 'day'),
      absolute: absoluteLabel(timestamp)
    }
  }

  const shortDate = getShortDateFormatter(language).format(new Date(timestamp))
  return { relative: shortDate, absolute: absoluteLabel(timestamp) }
}

/** Keeps the relative labels honest while the section stays open. */
const CLOCK_TICK_MS = 60_000

const AiHomeRecentWork = memo(function AiHomeRecentWork({
  aiSites,
  entries,
  onOpen,
  onRemove,
  isActive = true
}: AiHomeRecentWorkProps) {
  const { t, i18n } = useTranslation()
  const language = i18n?.language ?? 'en'
  const gridRef = useRef<HTMLDivElement>(null)
  // HeroUI keeps this panel mounted while collapsed. Run the minute clock only
  // while the section is actually open, and refresh once on open so the labels
  // are already honest on the next paint.
  const [now, setNow] = useState(Date.now)
  const absoluteDateFormatter = getAbsoluteDateTimeFormatter(language)

  useEffect(() => {
    if (!isActive) return
    const syncClock = () => setNow(Date.now())
    syncClock()
    const interval = window.setInterval(syncClock, CLOCK_TICK_MS)
    // Background timers are throttled or frozen; refresh on return to the window.
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') syncClock()
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [isActive])

  const handleOpen = useCallback(
    (entry: RecentAiWorkEntry) => {
      onOpen(entry.modelId, entry.url)
    },
    [onOpen]
  )

  const handleRemove = useHomeCardRemove(gridRef, 'data-recent-open', onRemove)

  return (
    <div ref={gridRef} className={getHomeCardGridClass(entries.length)}>
      {entries.map((entry, index) => {
        const site = aiSites[entry.modelId]
        const accent = safeAiAccentColor(site?.color)
        const displayName = site?.displayName || site?.name || entry.modelId
        const documentName = entry.documentName || t('ai_home.recent_no_document')
        const lastUsed = formatLastUsed(
          entry.lastUsedAt,
          now,
          language,
          t('ai_home.recent_just_now'),
          (value) => absoluteDateFormatter.format(new Date(value))
        )
        const icon = getAiIcon(site?.icon || entry.modelId)
        const letterFallback = (
          <span
            aria-hidden
            className="border-accent/25 bg-accent/10 text-accent text-sn-13 flex size-full items-center justify-center rounded-[inherit] border font-bold uppercase"
          >
            {displayName.charAt(0)}
          </span>
        )

        return (
          <HomeCardShell
            key={entry.id}
            accent={accent}
            icon={icon}
            fallback={letterFallback}
            title={displayName}
            titleAccessory={
              <span
                title={lastUsed.absolute ?? undefined}
                className="text-sn-10 text-muted ms-auto flex shrink-0 items-center gap-0.5 tabular-nums"
              >
                <AppIcon icon={Clock01Icon} size={12} />
                {lastUsed.relative}
              </span>
            }
            metaIcon={<AppIcon icon={File02Icon} size={12} className="shrink-0" />}
            metaText={documentName}
            openLabel={t('ai_home.recent_open', {
              name: displayName,
              document: documentName
            })}
            removeLabel={t('ai_home.recent_remove', { document: documentName })}
            openAttribute="data-recent-open"
            index={index}
            onOpen={() => handleOpen(entry)}
            onRemove={(event, cardIndex) => handleRemove(event, entry.id, cardIndex)}
          />
        )
      })}
    </div>
  )
})

export default AiHomeRecentWork
