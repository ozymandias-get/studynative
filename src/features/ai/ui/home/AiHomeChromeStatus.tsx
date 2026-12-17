import {
  hasEnabledSiteSession,
  hasSiteSessionNeedingAttention,
  useSiteSessionListQuery
} from '@platform/electron/api/useSiteSessionApi'

import { cn } from '@shared/lib/uiUtils'
import { Button } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { Globe02Icon } from '@hugeicons/core-free-icons'
import { memo, useCallback } from 'react'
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
  const views = siteSessionData?.views ?? []

  const handleClick = useCallback(() => {
    onOpenSettings('models')
  }, [onOpenSettings])

  if (!hasEnabledSiteSession(views)) return null

  const hasSessionNeedingAttention = hasSiteSessionNeedingAttention(views)
  const label = hasSessionNeedingAttention ? t('ws_toolbar_attention') : t('ws_toolbar_title')

  return (
    <Button
      type="button"
      variant="outline"
      size="xs"
      onClick={handleClick}
      aria-label={label}
      className={cn(
        'text-sn-12 inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5',
        hasSessionNeedingAttention
          ? 'border-warning/35 bg-warning/10 text-warning hover:border-warning/55 hover:text-warning hover:bg-warning/15'
          : 'text-muted hover:text-foreground'
      )}
    >
      <span
        aria-hidden
        className={cn(
          'size-1.5 rounded-full',
          hasSessionNeedingAttention ? 'bg-warning motion-safe:animate-pulse' : 'bg-success'
        )}
      />
      <AppIcon icon={Globe02Icon} size={14} />
      <span className="max-w-[14rem] truncate">{label}</span>
    </Button>
  )
})

export default AiHomeChromeStatus
