import { cn } from '@shared/lib/uiUtils'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { Accordion } from '@heroui/react'
import { ArrowDown01Icon } from '@hugeicons/core-free-icons'
import { memo, type ReactNode, useLayoutEffect, useRef, useState } from 'react'

interface SettingsAccordionHeaderProps {
  /** Extra classes for compact placements (a settings row instead of a section card). */
  className?: string
  count?: number
  detail?: string
  icon?: ReactNode
  status?: ReactNode
  title: string
}

/**
 * The AI Home accordion header, shared by every collapsible settings section.
 *
 * HeroUI owns the trigger semantics, hover/focus states, the panel height and
 * the indicator rotation. This component only decides the layout: icon tile,
 * truncating title, optional counter/status, one-line description and chevron.
 */
const SettingsAccordionHeader = memo(function SettingsAccordionHeader({
  className,
  count,
  detail,
  icon,
  status,
  title
}: SettingsAccordionHeaderProps) {
  const detailRef = useRef<HTMLDivElement>(null)
  const [isDetailTruncated, setIsDetailTruncated] = useState(false)

  useLayoutEffect(() => {
    const element = detailRef.current
    if (!element || !detail) {
      setIsDetailTruncated(false)
      return
    }
    const measure = () => {
      const next =
        element.scrollWidth > element.clientWidth + 1 ||
        element.scrollHeight > element.clientHeight + 1
      setIsDetailTruncated((previous) => (previous === next ? previous : next))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [detail])

  return (
    <Accordion.Heading className="m-0">
      <Accordion.Trigger
        className={cn(
          'group/trigger focus-visible:inset-ring-focus motion-normal ease-standard hover:bg-surface-secondary/70 flex w-full cursor-pointer items-center gap-3 rounded-[inherit] px-4 py-3 text-start transition-colors select-none focus-visible:inset-ring-2 focus-visible:outline-none',
          className
        )}
      >
        {icon && (
          <div className="border-border/80 bg-surface-secondary text-muted group-hover/trigger:text-foreground group-hover/trigger:border-border-secondary flex size-8 shrink-0 items-center justify-center rounded-lg border transition-colors">
            {icon}
          </div>
        )}
        <div className="min-w-0 flex-1">
          {/* Wrap before the title is squeezed to nothing: the fixed counter
              and status pill move to the next line on narrow panels. */}
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="text-sn-13 text-foreground max-w-full min-w-0 truncate font-semibold">
              {title}
            </span>
            {typeof count === 'number' && count > 0 && (
              <span className="text-sn-11 border-border/80 bg-surface-secondary text-muted shrink-0 rounded-full border px-2 py-0.5 font-medium tabular-nums">
                {count}
              </span>
            )}
            {status}
          </div>
          {detail && (
            <Tooltip disabled={!isDetailTruncated}>
              <TooltipTrigger asChild>
                <div
                  ref={detailRef}
                  className="text-sn-11 text-muted/90 mt-0.5 line-clamp-1 w-full min-w-0"
                >
                  {detail}
                </div>
              </TooltipTrigger>
              <TooltipContent side="top">{detail}</TooltipContent>
            </Tooltip>
          )}
        </div>
        <Accordion.Indicator className="text-muted group-hover/trigger:text-foreground h-4 w-4 shrink-0 transition-colors">
          <AppIcon icon={ArrowDown01Icon} size={16} />
        </Accordion.Indicator>
      </Accordion.Trigger>
    </Accordion.Heading>
  )
})

export default SettingsAccordionHeader
