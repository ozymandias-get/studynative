import { MagicCard } from '@app/components/ui/magic-card'
import { cn } from '@shared/lib/uiUtils'
import {
  Button,
  IconButton,
  Tooltip,
  TooltipContent,
  TooltipTrigger
} from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { Cancel01Icon } from '@hugeicons/core-free-icons'
import { memo, type MouseEvent, type ReactNode } from 'react'

import {
  HOME_CARD_BODY_BUTTON_CLASS,
  HomeCardAccentGlow,
  HomeCardIconTile,
  syncTruncatedTitle
} from './homeCardPrimitives'

interface HomeCardShellProps {
  accent: string
  icon: ReactNode | null
  fallback: ReactNode
  title: string
  titleAccessory: ReactNode
  metaIcon: ReactNode
  metaText: string
  metaTitle?: string
  openLabel: string
  removeLabel: string
  openAttribute: 'data-pinned-open' | 'data-recent-open'
  index: number
  onOpen: () => void
  onRemove: (event: MouseEvent<HTMLButtonElement>, index: number) => void
}

/**
 * The card shape shared by pinned projects and recent work. Both sections show
 * the same accent tile, title row, metadata line and remove affordance; keeping
 * one shell means the two lists cannot drift in hover, focus or alignment.
 */
const HomeCardShell = memo(function HomeCardShell({
  accent,
  icon,
  fallback,
  title,
  titleAccessory,
  metaIcon,
  metaText,
  metaTitle,
  openLabel,
  removeLabel,
  openAttribute,
  index,
  onOpen,
  onRemove
}: HomeCardShellProps) {
  return (
    <div className="group relative rounded-xl">
      <div className="h-full">
        <MagicCard className="h-full rounded-xl">
          <div className="relative">
            <Button
              type="button"
              variant="ghost"
              {...{ [openAttribute]: '' }}
              onClick={onOpen}
              aria-label={openLabel}
              className={cn(HOME_CARD_BODY_BUTTON_CLASS, 'gap-3')}
            >
              <HomeCardAccentGlow accent={accent} />
              <HomeCardIconTile accent={accent} icon={icon} fallback={fallback} />

              <div className="relative min-w-0 flex-1">
                <div className="flex min-w-0 items-center justify-between gap-1.5">
                  <h3
                    className="text-sn-13 text-foreground min-w-0 flex-1 truncate font-semibold"
                    onMouseEnter={(event) => syncTruncatedTitle(event.currentTarget, title)}
                  >
                    {title}
                  </h3>
                  {titleAccessory}
                </div>
                <p
                  className="text-sn-11 text-muted mt-0.5 flex min-w-0 items-center gap-1.5"
                  onMouseEnter={(event) => {
                    const label =
                      event.currentTarget.querySelector<HTMLElement>('[data-home-card-meta]')
                    if (!label) return
                    if (metaTitle && metaTitle !== metaText) {
                      label.title = metaTitle
                      return
                    }
                    syncTruncatedTitle(label, metaText)
                  }}
                >
                  {metaIcon}
                  <span data-home-card-meta="" className="truncate">
                    {metaText}
                  </span>
                </p>
              </div>
            </Button>

            {/* The remove affordance shares the right gutter reserved by the
                open button and reveals on card hover or keyboard focus, like
                the recent-PDF rows. */}
            <Tooltip>
              <TooltipTrigger asChild>
                <IconButton
                  type="button"
                  size="compact"
                  variant="ghost"
                  onClick={(event) => onRemove(event, index)}
                  aria-label={removeLabel}
                  className="text-muted hover:bg-danger/10 hover:text-danger motion-normal focus-visible:ring-focus absolute end-2 top-1/2 -translate-y-1/2 opacity-0 transition-[opacity,color,background-color] group-focus-within:opacity-100 group-hover:opacity-100 focus-visible:opacity-100 motion-reduce:opacity-100"
                >
                  <AppIcon icon={Cancel01Icon} size={14} />
                </IconButton>
              </TooltipTrigger>
              <TooltipContent side="top">{removeLabel}</TooltipContent>
            </Tooltip>
          </div>
        </MagicCard>
      </div>
    </div>
  )
})

export default HomeCardShell
