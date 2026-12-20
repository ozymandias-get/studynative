import { cn } from '@shared/lib/uiUtils'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import {
  ColorArea,
  ColorField,
  ColorPicker as HeroColorPicker,
  ColorSlider,
  ColorSwatch,
  ColorSwatchPicker
} from '@heroui/react'
import { ArrowDown01Icon } from '@hugeicons/core-free-icons'
import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

/**
 * Quick-pick palette shown above the custom picker. These six presets are
 * deliberately spread across the hue wheel so the most common accent choices
 * are one click away; anything else still goes through the free-form picker.
 */
const PRESET_COLORS = [
  { value: '#0ea5e9', labelKey: 'color_preset_sky' },
  { value: '#8b5cf6', labelKey: 'color_preset_violet' },
  { value: '#10b981', labelKey: 'color_preset_emerald' },
  { value: '#f59e0b', labelKey: 'color_preset_amber' },
  { value: '#ef4444', labelKey: 'color_preset_red' },
  { value: '#ec4899', labelKey: 'color_preset_pink' }
] as const

interface ColorPickerProps {
  color: string
  onChange: (color: string) => void
  label?: string
}

/**
 * HeroUI's ColorPicker is a string-first boundary here: the persisted value is
 * a `#rrggbb` string, while React Aria's color state is an object. The adapter
 * converts only at the edge and keeps every write in the same lowercase hex
 * format the existing settings and PDF text layer already store.
 */
function toHex(
  value: string | { toString: (format: 'hex') => string } | null | undefined
): string | null {
  if (!value) return null
  const next = (typeof value === 'string' ? value : value.toString('hex')).toLowerCase()
  return /^#[0-9a-f]{6}$/.test(next) ? next : null
}

/** Accessible color popover (HeroUI ColorPicker + ColorArea + ColorSlider). */
const ColorPicker = memo(({ color, onChange, label }: ColorPickerProps) => {
  const { t } = useTranslation()
  const [isPopoverOpen, setIsPopoverOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [activePresetValue, setActivePresetValue] = useState<string | null>(null)
  const activePreset = PRESET_COLORS.find((preset) => preset.value === activePresetValue)
  const activePresetLabel = activePreset
    ? `${t(activePreset.labelKey)} (${activePreset.value})`
    : ''

  useEffect(() => {
    const trigger = triggerRef.current
    if (!trigger) return
    const syncOpenState = () => {
      setIsPopoverOpen(trigger.getAttribute('aria-expanded') === 'true')
    }
    syncOpenState()
    const observer = new MutationObserver(syncOpenState)
    observer.observe(trigger, { attributes: true, attributeFilter: ['aria-expanded'] })
    return () => observer.disconnect()
  }, [])

  const handleColorChange = useCallback(
    (next: string | { toString: (format: 'hex') => string } | null) => {
      const hex = toHex(next)
      if (hex && hex !== color.toLowerCase()) onChange(hex)
    },
    [color, onChange]
  )

  return (
    <div className="border-border/80 bg-surface-secondary/50 flex flex-col gap-3 rounded-xl border p-3.5">
      {label && (
        <div className="text-muted flex items-center gap-2">
          <span className="text-sn-10 tracking-sn-label shrink-0 font-semibold uppercase">
            {label}
          </span>
          <span aria-hidden className="bg-border h-px flex-1" />
        </div>
      )}

      {/* HeroUI owns swatch selection, the selected check mark and the
          keyboard model; the palette stays exactly the same. The tooltip stays
          outside the collection so the swatch items remain direct children. */}
      <Tooltip open={activePresetValue !== null}>
        <TooltipTrigger className="flex w-full">
          <ColorSwatchPicker
            aria-label={label ?? t('select_color')}
            value={color}
            onChange={handleColorChange}
            size="xs"
            className="flex flex-wrap items-center gap-2"
          >
            {PRESET_COLORS.map((preset) => {
              const presetLabel = `${t(preset.labelKey)} (${preset.value})`
              return (
                <ColorSwatchPicker.Item
                  key={preset.value}
                  color={preset.value}
                  aria-label={`${t('select_color')} ${presetLabel}`}
                  onPointerEnter={() => setActivePresetValue(preset.value)}
                  onPointerLeave={() =>
                    setActivePresetValue((current) => (current === preset.value ? null : current))
                  }
                >
                  <ColorSwatchPicker.Swatch className="size-7 rounded-full" />
                  <ColorSwatchPicker.Indicator />
                </ColorSwatchPicker.Item>
              )
            })}
          </ColorSwatchPicker>
        </TooltipTrigger>
        <TooltipContent>{activePresetLabel}</TooltipContent>
      </Tooltip>

      <HeroColorPicker value={color} onChange={handleColorChange}>
        <HeroColorPicker.Trigger
          ref={triggerRef}
          aria-label={`${label ? `${label}: ` : ''}${t('select_color')}: ${color}`}
          className={cn(
            'focus-visible:ring-focus flex w-full cursor-pointer items-center gap-2.5 rounded-lg border p-1.5 transition-colors outline-none focus-visible:ring-2',
            'border-border/80 bg-surface hover:bg-surface-secondary hover:border-border-secondary'
          )}
        >
          <ColorSwatch size="lg" className="border-border size-8 shrink-0 rounded-lg border" />
          <span
            dir="ltr"
            className="text-sn-12 text-foreground min-w-0 flex-1 truncate text-start font-mono font-medium"
          >
            {color}
          </span>
          <AppIcon
            icon={ArrowDown01Icon}
            size={14}
            className={cn(
              'text-muted motion-normal shrink-0 transition-transform',
              isPopoverOpen && 'rotate-180'
            )}
          />
        </HeroColorPicker.Trigger>

        {/* The settings dialog owns Escape at the window level. Marking the open
            picker as an Escape-owning layer lets the first Escape dismiss only
            the picker; the next one closes the dialog. No fixed placement is
            forced so the popover can flip away from the window edge. */}
        <HeroColorPicker.Popover
          data-escape-owned=""
          offset={8}
          className="z-popover w-64 max-w-[calc(100vw-2rem)]"
        >
          <ColorArea
            aria-label={t('color_area_label')}
            className="max-w-full"
            colorSpace="hsb"
            xChannel="saturation"
            yChannel="brightness"
          >
            <ColorArea.Thumb />
          </ColorArea>

          <ColorSlider
            aria-label={t('color_hue_label')}
            channel="hue"
            colorSpace="hsb"
            className="gap-1 px-1"
          >
            <ColorSlider.Track>
              <ColorSlider.Thumb />
            </ColorSlider.Track>
          </ColorSlider>

          <ColorField aria-label={t('value')} className="px-1">
            <ColorField.Group variant="secondary" className="h-8 rounded-lg">
              <ColorField.Input className="text-sn-12 font-mono" />
            </ColorField.Group>
          </ColorField>
        </HeroColorPicker.Popover>
      </HeroColorPicker>
    </div>
  )
})

ColorPicker.displayName = 'ColorPicker'

export default ColorPicker
