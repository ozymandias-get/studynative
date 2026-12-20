import {
  hasEnabledSiteSession,
  hasSiteSessionNeedingAttention,
  useSiteSessionListQuery
} from '@platform/electron/api/useSiteSessionApi'

import { cn } from '@shared/lib/uiUtils'
import { Button, WithTooltip } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { Globe02Icon } from '@hugeicons/core-free-icons'
import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

interface AiHomeChromeStatusProps {
  onOpenSettings: (tab?: string) => void
}

/**
 * Compact Chrome session signal on AI Home.
 *
 * The old dock button was named after Gemini, but the feature belongs to every
 * site that imports a session from Chrome. It stays hidden while no site has
 * session import switched on, and routes to the unified AI Platforms screen
 * where the Chrome integration section lives.
 */
const AiHomeChromeStatus = memo(function AiHomeChromeStatus({
  onOpenSettings
}: AiHomeChromeStatusProps) {
  const { t } = useTranslation()
  const { data: siteSessionData } = useSiteSessionListQuery()
  const views = useMemo(() => siteSessionData?.views ?? [], [siteSessionData?.views])
  const labelRef = useRef<HTMLSpanElement>(null)
  const [isLabelTruncated, setIsLabelTruncated] = useState(false)
  const hasEnabledSession = hasEnabledSiteSession(views)
  const hasSessionNeedingAttention = hasSiteSessionNeedingAttention(views)
  const label = hasSessionNeedingAttention ? t('ws_toolbar_attention') : t('ws_toolbar_title')

  const handleClick = useCallback(() => {
    onOpenSettings('models')
  }, [onOpenSettings])

  useLayoutEffect(() => {
    const labelElement = labelRef.current
    if (!labelElement) return
    const measure = () => {
      const next = labelElement.scrollWidth > labelElement.clientWidth
      setIsLabelTruncated((previous) => (previous === next ? previous : next))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(labelElement)
    return () => observer.disconnect()
  }, [views, label])

  if (!hasEnabledSession) return null

  return (
    <WithTooltip label={label} disabled={!isLabelTruncated}>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={handleClick}
        aria-label={label}
        className={cn(
          'text-sn-12 inline-flex shrink-0 items-center gap-1.5 rounded-full',
          hasSessionNeedingAttention
            ? 'border-warning/35 bg-warning/10 text-warning hover:border-warning/55 hover:text-warning hover:bg-warning/15'
            : 'text-muted hover:text-foreground'
        )}
      >
        <span
          aria-hidden
          className={cn(
            'size-1.5 rounded-full',
            hasSessionNeedingAttention ? 'bg-warning' : 'bg-success'
          )}
        />
        <AppIcon icon={Globe02Icon} size={14} />
        <span ref={labelRef} className="max-w-[14rem] truncate">
          {label}
        </span>
      </Button>
    </WithTooltip>
  )
})

export default AiHomeChromeStatus
