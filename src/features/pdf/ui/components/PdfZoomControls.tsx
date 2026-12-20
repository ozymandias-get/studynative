import {
  isPdfZoomAtMaxScale,
  isPdfZoomAtMinScale,
  PDF_ZOOM_PRESET_PERCENTS,
  pdfZoomPercent
} from '@features/pdf/constants/pdfZoom'

import { MenuItem, MenuSeparator } from '@app/components/ui/menu'
import { useMenuKeyboardNavigation } from '@app/components/ui/useMenuKeyboardNavigation'
import { cn } from '@shared/lib/uiUtils'
import {
  IconButton,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  WithTooltip
} from '@shared/ui/components/primitives'
import { AppIcon, type IconSvgElement } from '@ui/components/Icons'

import { Popover, Toolbar } from '@heroui/react'
import { ArrowDown01Icon, ZoomInIcon, ZoomOutIcon } from '@hugeicons/core-free-icons'
import { type ComponentType, memo, type ReactElement, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

interface RenderChildProps {
  onClick: () => void
  scale?: number
}

export type PdfZoomFitMode = 'fitWidth' | 'fitPage'

interface ZoomPresetActions {
  zoomTo?: (scale: number) => void
  fitWidth?: () => void
  fitPage?: () => void
  fitMode?: PdfZoomFitMode | null
}

export type ZoomComponent = ComponentType<{
  children: (props: RenderChildProps) => ReactElement
}>

export type CurrentScaleComponent = ComponentType<{
  children: (props: { scale: number } & ZoomPresetActions) => ReactElement
}>

interface PdfZoomControlsProps {
  ZoomIn: ZoomComponent
  ZoomOut: ZoomComponent
  CurrentScale: CurrentScaleComponent
  /** Narrow toolbars keep only the percentage trigger; zoom steps live in the compact menu. */
  percentageOnly?: boolean
}

/** One zoom button, disabled at its limit with the limit as its tooltip. */
function ZoomLimitButton({
  atLimit: isAtLimit,
  onClick,
  Icon,
  label,
  limitLabel
}: {
  atLimit: boolean
  onClick: () => void
  Icon: IconSvgElement
  label: string
  limitLabel: string
}) {
  const text = isAtLimit ? limitLabel : label
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-flex items-center justify-center">
          <IconButton
            variant="ghost"
            size="compact"
            onClick={isAtLimit ? undefined : onClick}
            disabled={isAtLimit}
            className={cn(
              'text-muted hover:bg-surface-tertiary/70 hover:text-foreground',
              isAtLimit && 'hover:text-muted cursor-not-allowed opacity-30 hover:bg-transparent'
            )}
            aria-label={text}
          >
            <AppIcon icon={Icon} size={14} />
          </IconButton>
        </span>
      </TooltipTrigger>
      <TooltipContent>{text}</TooltipContent>
    </Tooltip>
  )
}

function PdfZoomControls({
  ZoomIn,
  ZoomOut,
  CurrentScale,
  percentageOnly = false
}: PdfZoomControlsProps) {
  const { t } = useTranslation()
  const [isPresetMenuOpen, setIsPresetMenuOpen] = useState(false)
  const presetMenuRef = useRef<HTMLDivElement>(null)
  const setPresetMenuRef = useMenuKeyboardNavigation(presetMenuRef, {
    onClose: () => setIsPresetMenuOpen(false),
    wrap: true
  })

  const percentageControl = (
    <div>
      <CurrentScale>
        {(props) => {
          const pct = pdfZoomPercent(props.scale)
          const fitMode = props.fitMode ?? null
          return (
            <Popover isOpen={isPresetMenuOpen} onOpenChange={setIsPresetMenuOpen}>
              <WithTooltip label={t('zoom_presets')}>
                <Popover.Trigger
                  className="text-sn-12 text-foreground @max-[430px]:text-sn-10 focus-visible:ring-focus hover:bg-surface-tertiary/70 inline-flex h-7 min-w-[44px] cursor-pointer items-center justify-center gap-0.5 rounded-md px-1.5 text-center font-medium tabular-nums transition-colors outline-none select-none focus-visible:ring-2"
                  aria-label={t('zoom_level', { value: pct })}
                >
                  <span>{pct}%</span>
                  <AppIcon
                    icon={ArrowDown01Icon}
                    size={12}
                    className={cn(
                      'text-muted shrink-0 transition-transform',
                      isPresetMenuOpen && 'rotate-180'
                    )}
                  />
                </Popover.Trigger>
              </WithTooltip>
              <Popover.Content
                placement="bottom end"
                offset={8}
                className="w-44"
                data-escape-owned=""
              >
                <Popover.Dialog className="p-1">
                  <div ref={setPresetMenuRef} role="menu" aria-label={t('zoom_presets')}>
                    {PDF_ZOOM_PRESET_PERCENTS.map((preset) => {
                      const isActive = pct === preset && fitMode === null
                      return (
                        <MenuItem
                          key={preset}
                          checked={isActive}
                          onClick={() => {
                            props.zoomTo?.(preset / 100)
                            setIsPresetMenuOpen(false)
                          }}
                          disabled={!props.zoomTo}
                          className={cn(isActive && 'text-accent bg-default font-semibold')}
                        >
                          {preset}%
                        </MenuItem>
                      )
                    })}
                    <MenuSeparator aria-hidden />
                    {(
                      [
                        ['fitWidth', t('fit_width')],
                        ['fitPage', t('fit_page')]
                      ] as const
                    ).map(([action, label]) => {
                      const isActive = fitMode === action
                      return (
                        <MenuItem
                          key={action}
                          checked={isActive}
                          onClick={() => {
                            props[action]?.()
                            setIsPresetMenuOpen(false)
                          }}
                          disabled={!props[action]}
                          className={cn(isActive && 'text-accent bg-default font-semibold')}
                        >
                          {label}
                        </MenuItem>
                      )
                    })}
                  </div>
                </Popover.Dialog>
              </Popover.Content>
            </Popover>
          )
        }}
      </CurrentScale>
    </div>
  )

  return (
    <Toolbar
      aria-label={t('zoom_presets')}
      className="border-border/80 bg-surface-secondary/70 flex items-center gap-0.5 rounded-lg border p-0.5"
    >
      {!percentageOnly && (
        <ZoomOut>
          {(props: RenderChildProps) => (
            <ZoomLimitButton
              atLimit={isPdfZoomAtMinScale(props.scale)}
              onClick={props.onClick}
              Icon={ZoomOutIcon}
              label={t('zoom_out')}
              limitLabel={t('zoom_min_reached')}
            />
          )}
        </ZoomOut>
      )}

      {percentageControl}

      {!percentageOnly && (
        <ZoomIn>
          {(props: RenderChildProps) => (
            <ZoomLimitButton
              atLimit={isPdfZoomAtMaxScale(props.scale)}
              onClick={props.onClick}
              Icon={ZoomInIcon}
              label={t('zoom_in')}
              limitLabel={t('zoom_max_reached')}
            />
          )}
        </ZoomIn>
      )}
    </Toolbar>
  )
}

export default memo(PdfZoomControls)
