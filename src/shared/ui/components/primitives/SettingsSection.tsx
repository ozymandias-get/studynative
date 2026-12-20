import { cn } from '@shared/lib/uiUtils'

import { Card } from '@heroui/react'
import { memo, type ReactNode, useLayoutEffect, useRef, useState } from 'react'

import { SettingsRowIcon } from './SettingsRow'
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip'

interface SettingsSectionProps {
  children: ReactNode
  detail?: string
  icon?: ReactNode
  title: string
  action?: ReactNode
  className?: string
}

/**
 * Canonical titled section card for a settings tab.
 *
 * Built on HeroUI's `Card` so the surface, border and radius follow the central
 * theme instead of a hand-rolled opaque recipe. The
 * header row is the only layout this wrapper owns.
 */
function SettingsSection({
  children,
  detail,
  icon,
  title,
  action,
  className = ''
}: SettingsSectionProps) {
  const titleRef = useRef<HTMLHeadingElement>(null)
  const detailRef = useRef<HTMLParagraphElement>(null)
  const [isTitleTruncated, setIsTitleTruncated] = useState(false)
  const [isDetailTruncated, setIsDetailTruncated] = useState(false)

  useLayoutEffect(() => {
    const titleElement = titleRef.current
    const detailElement = detailRef.current
    if (!titleElement && !detailElement) return
    const measure = () => {
      if (titleElement) {
        const next = titleElement.scrollWidth > titleElement.clientWidth
        setIsTitleTruncated((previous) => (previous === next ? previous : next))
      }
      if (detailElement) {
        const next = detailElement.scrollHeight > detailElement.clientHeight + 1
        setIsDetailTruncated((previous) => (previous === next ? previous : next))
      }
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    if (titleElement) observer.observe(titleElement)
    if (detailElement) observer.observe(detailElement)
    return () => observer.disconnect()
  }, [title, detail])

  return (
    <Card
      variant="default"
      className={cn(
        'border-border/80 bg-surface flex flex-col gap-3.5 rounded-2xl border p-4 shadow-none',
        className
      )}
    >
      <div className="flex items-center gap-2.5">
        {icon && <SettingsRowIcon>{icon}</SettingsRowIcon>}

        <div className="min-w-0 flex-1">
          <Tooltip disabled={!isTitleTruncated}>
            <TooltipTrigger asChild>
              <h3 ref={titleRef} className="text-sn-13 text-foreground truncate font-semibold">
                {title}
              </h3>
            </TooltipTrigger>
            <TooltipContent side="top">{title}</TooltipContent>
          </Tooltip>
          {detail && (
            <Tooltip disabled={!isDetailTruncated}>
              <TooltipTrigger asChild>
                <p ref={detailRef} className="text-sn-12 text-muted mt-0.5 line-clamp-2">
                  {detail}
                </p>
              </TooltipTrigger>
              <TooltipContent side="top">{detail}</TooltipContent>
            </Tooltip>
          )}
        </div>

        {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
      </div>

      <div className="flex flex-col gap-3.5">{children}</div>
    </Card>
  )
}

export default memo(SettingsSection)
