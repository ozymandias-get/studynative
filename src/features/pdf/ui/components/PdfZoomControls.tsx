import {
  isPdfZoomAtMaxScale,
  isPdfZoomAtMinScale,
  PDF_ZOOM_PRESET_PERCENTS,
  pdfZoomPercent
} from '@features/pdf/constants/pdfZoom'

import { cn } from '@shared/lib/uiUtils'
import {
  Button,
  IconButton,
  Tooltip,
  TooltipContent,
  TooltipTrigger
} from '@shared/ui/components/primitives'
import { AppIcon, type IconSvgElement } from '@ui/components/Icons'

import { Popover, Toolbar } from '@heroui/react'
import { ZoomInIcon, ZoomOutIcon } from '@hugeicons/core-free-icons'
import { type ComponentType, memo, type ReactElement } from 'react'
import { useTranslation } from 'react-i18next'

interface RenderChildProps {
  onClick: () => void
  scale?: number
}

interface ZoomPresetActions {
  zoomTo?: (scale: number) => void
  fitWidth?: () => void
  fitPage?: () => void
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
      </TooltipTrigger>
      <TooltipContent>{text}</TooltipContent>
    </Tooltip>
  )
}

function PdfZoomControls({ ZoomIn, ZoomOut, CurrentScale }: PdfZoomControlsProps) {
  const { t } = useTranslation()

  return (
    <Toolbar
      aria-label={t('zoom_presets')}
      className="border-border/80 bg-surface-secondary/70 flex items-center gap-0.5 rounded-lg border p-0.5"
    >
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

      <div>
        <CurrentScale>
          {(props) => {
            const pct = pdfZoomPercent(props.scale)
            return (
              <Popover>
                <Popover.Trigger
                  className="text-sn-12 text-foreground @max-[430px]:text-sn-10 focus-visible:ring-focus hover:bg-surface-tertiary/70 inline-flex h-7 min-w-[44px] cursor-pointer items-center justify-center rounded-md px-1.5 text-center font-medium tabular-nums transition-colors outline-none select-none focus-visible:ring-2"
                  aria-label={t('zoom_level', { value: pct })}
                >
                  {pct}%
                </Popover.Trigger>
                <Popover.Content placement="bottom end" offset={8} className="w-44">
                  <Popover.Dialog className="p-1">
                    {PDF_ZOOM_PRESET_PERCENTS.map((preset) => (
                      <Button
                        key={preset}
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => props.zoomTo?.(preset / 100)}
                        disabled={!props.zoomTo}
                        aria-pressed={pct === preset}
                        className={cn(
                          'text-sn-12 text-muted hover:text-foreground h-auto w-full justify-between rounded-md px-2.5 py-1.5 text-left',
                          pct === preset && 'text-accent bg-default font-semibold'
                        )}
                      >
                        <span>{preset}%</span>
                      </Button>
                    ))}
                    <div aria-hidden className="bg-border mx-1.5 my-1 h-px" />
                    {(
                      [
                        ['fitWidth', t('fit_width')],
                        ['fitPage', t('fit_page')]
                      ] as const
                    ).map(([action, label]) => (
                      <Button
                        key={action}
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => props[action]?.()}
                        disabled={!props[action]}
                        className="text-sn-12 text-muted hover:text-foreground h-auto w-full justify-start rounded-md px-2.5 py-1.5 text-left"
                      >
                        {label}
                      </Button>
                    ))}
                  </Popover.Dialog>
                </Popover.Content>
              </Popover>
            )
          }}
        </CurrentScale>
      </div>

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
    </Toolbar>
  )
}

export default memo(PdfZoomControls)
