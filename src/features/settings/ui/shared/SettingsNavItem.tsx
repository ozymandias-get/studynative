import { cn } from '@shared/lib/uiUtils'
import { Button, Tooltip, TooltipContent, TooltipTrigger } from '@shared/ui/components/primitives'
import { AppIcon, type IconSvgElement } from '@ui/components/Icons'

import { memo, useLayoutEffect, useRef, useState } from 'react'

import { getSettingsTabPanelId, getSettingsTabTriggerId } from '../modal/settingsTabDefinitions'

interface SettingsNavItemProps {
  label: string
  icon: IconSvgElement
  /** Tab this row switches to; paired with a stable `onSelect` keeps memo effective. */
  tabId: string
  isActive: boolean
  onSelect: (tabId: string) => void
  /** Icon-only rail used when the settings window is too narrow. */
  compact?: boolean
}

const SettingsNavItem = memo(function SettingsNavItem({
  label,
  icon,
  tabId,
  isActive,
  onSelect,
  compact: isCompact = false
}: SettingsNavItemProps) {
  const labelRef = useRef<HTMLSpanElement>(null)
  const [isLabelTruncated, setIsLabelTruncated] = useState(false)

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
  }, [label, isCompact])

  const shouldShowTooltip = isCompact || isLabelTruncated
  const isRtl = typeof document !== 'undefined' && document.documentElement.dir === 'rtl'

  const item = (
    <Button
      type="button"
      id={getSettingsTabTriggerId(tabId)}
      variant="ghost"
      aria-current={isActive ? 'page' : undefined}
      aria-controls={getSettingsTabPanelId(tabId)}
      onClick={() => onSelect(tabId)}
      className={cn(
        'group motion-normal ease-standard relative h-auto min-h-9 w-full justify-start rounded-lg border py-2 text-start transition-colors',
        isCompact ? 'justify-center px-0' : 'gap-2.5 px-3',
        isActive
          ? 'bg-surface-secondary text-foreground border-border/80'
          : 'text-muted hover:bg-surface-secondary/70 hover:text-foreground border-transparent'
      )}
    >
      {isActive && (
        <span
          aria-hidden
          style={{ backgroundColor: 'var(--selection-color-source, var(--focus))' }}
          className="pointer-events-none absolute inset-y-1.5 start-0 w-0.5 rounded-full"
        />
      )}
      {/* One icon contract for the whole rail: same 18px box, same 1.75
          stroke. The active glyph takes the user's selection colour — the same
          source as the tab-intro chip and the sliders — while the fill and
          label weight stay quiet. */}
      <div
        className="flex size-[18px] shrink-0 items-center justify-center rounded-md transition-colors"
        style={isActive ? { color: 'var(--selection-color-source, var(--accent))' } : undefined}
      >
        <AppIcon
          icon={icon}
          size={18}
          strokeWidth={1.75}
          className={cn(
            'm-0 transition-colors',
            isActive ? '' : 'text-muted group-hover:text-foreground'
          )}
        />
      </div>
      <span
        ref={labelRef}
        className={
          isCompact
            ? 'sr-only'
            : `motion-normal tracking-sn-label text-sn-12 min-w-0 truncate transition-colors ${
                isActive
                  ? 'text-foreground font-semibold'
                  : 'text-muted group-hover:text-foreground font-medium'
              }`
        }
      >
        {label}
      </span>
    </Button>
  )

  // The compact rail has no visible label; the expanded rail only needs a
  // tooltip when a localised label is actually truncated. It opens to the side
  // of the rail (toward the content) instead of covering the previous row.
  return (
    <Tooltip disabled={!shouldShowTooltip}>
      <TooltipTrigger asChild>{item}</TooltipTrigger>
      <TooltipContent side={isRtl ? 'left' : 'right'}>{label}</TooltipContent>
    </Tooltip>
  )
})

export default SettingsNavItem
