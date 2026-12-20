import { Tooltip, TooltipContent, TooltipTrigger } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { Accordion } from '@heroui/react'
import { ArrowDown01Icon } from '@hugeicons/core-free-icons'
import { memo, type ReactNode, useLayoutEffect, useRef, useState } from 'react'

import {
  HOME_SECTION_COUNT_CLASS,
  HOME_SECTION_ICON_CLASS,
  HOME_SECTION_TITLE_CLASS
} from './homeSectionStyles'

interface AiHomeSectionProps {
  accentClassName?: string
  children: ReactNode
  count?: number
  detail: string
  icon: ReactNode
  id: string
  title: string
}

/**
 * One item of the AI home accordion.
 *
 * Height, opacity, indicator rotation, focus handling and reduced-motion are
 * owned by HeroUI (`Accordion.Panel` / `Accordion.Indicator`). The panel content
 * stays mounted while collapsed (React Aria sets `hidden="until-found"`), so
 * form state and existing DOM contracts survive a close.
 */
const AiHomeSection = memo(function AiHomeSection({
  accentClassName,
  children,
  count = 0,
  detail,
  icon,
  id,
  title
}: AiHomeSectionProps) {
  const detailRef = useRef<HTMLDivElement>(null)
  const [isDetailTruncated, setIsDetailTruncated] = useState(false)

  useLayoutEffect(() => {
    const element = detailRef.current
    if (!element) return
    const measure = () => {
      const next = element.scrollHeight > element.clientHeight + 1
      setIsDetailTruncated((previous) => (previous === next ? previous : next))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [detail])

  return (
    <section className="border-border/80 bg-surface hover:border-border-secondary overflow-hidden rounded-2xl border transition-colors">
      <Accordion.Item id={id} className="rounded-2xl">
        <Accordion.Heading className="m-0">
          <Accordion.Trigger className="group/trigger focus-visible:inset-ring-focus motion-normal ease-standard hover:bg-surface-secondary flex w-full cursor-pointer items-center gap-3 rounded-[inherit] px-4 py-3 text-start transition-colors select-none focus-visible:inset-ring-2 focus-visible:outline-none">
            <div
              className={`${HOME_SECTION_ICON_CLASS} group-hover/trigger:border-border-secondary transition-colors ${accentClassName ?? 'text-muted'}`}
            >
              {icon}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-2">
                <span className={`${HOME_SECTION_TITLE_CLASS} min-w-0 truncate`}>{title}</span>
                <span className={`${HOME_SECTION_COUNT_CLASS} shrink-0`}>{count}</span>
              </div>
              <Tooltip disabled={!isDetailTruncated}>
                <TooltipTrigger asChild>
                  <div ref={detailRef} className="text-sn-11 text-muted/90 mt-0.5 line-clamp-1">
                    {detail}
                  </div>
                </TooltipTrigger>
                <TooltipContent side="bottom">{detail}</TooltipContent>
              </Tooltip>
            </div>
            <Accordion.Indicator className="text-muted group-hover/trigger:text-foreground h-4 w-4 shrink-0 transition-colors">
              <AppIcon icon={ArrowDown01Icon} size={16} />
            </Accordion.Indicator>
          </Accordion.Trigger>
        </Accordion.Heading>

        <Accordion.Panel>
          <Accordion.Body className="border-border/40 border-t px-4 pt-3 pb-4">
            {children}
          </Accordion.Body>
        </Accordion.Panel>
      </Accordion.Item>
    </section>
  )
})

export default AiHomeSection
