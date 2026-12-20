import { useAppearance } from '@app/providers'
import { SettingsSection, WithTooltip } from '@shared/ui/components/primitives'
import { AppIcon, type IconSvgElement } from '@ui/components/Icons'

import { ToggleButton, ToggleButtonGroup } from '@heroui/react'
import { LayoutPanelLeftIcon, LayoutRightIcon } from '@hugeicons/core-free-icons'
import { type Key, memo, useCallback, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useShallow } from 'zustand/react/shallow'

const LAYOUT_MODES = ['pdf-ai', 'ai-pdf'] as const
type LayoutMode = (typeof LAYOUT_MODES)[number]

const LAYOUT_LABEL_KEYS: Record<LayoutMode, string> = {
  'pdf-ai': 'panel_layout_pdf_left',
  'ai-pdf': 'panel_layout_ai_left'
}

const LAYOUT_ICONS: Record<LayoutMode, IconSvgElement> = {
  'pdf-ai': LayoutPanelLeftIcon,
  'ai-pdf': LayoutRightIcon
}

const LAYOUT_SECTION_ICON = <AppIcon icon={LayoutPanelLeftIcon} size={16} />

/**
 * Panel arrangement moved here when the floating dock was removed. The store
 * keeps the same persisted `isLayoutSwapped` value, so the choice survives a
 * restart and the existing window-edge/native-bounds behaviour is unchanged.
 */
const PanelLayoutSettings = memo(function PanelLayoutSettings() {
  const { isLayoutSwapped, setIsLayoutSwapped } = useAppearance(
    useShallow((s) => ({
      isLayoutSwapped: s.isLayoutSwapped,
      setIsLayoutSwapped: s.setIsLayoutSwapped
    }))
  )
  const { t } = useTranslation()
  const labelRefs = useRef<Record<LayoutMode, HTMLSpanElement | null>>({
    'pdf-ai': null,
    'ai-pdf': null
  })
  const [truncatedModes, setTruncatedModes] = useState<Record<LayoutMode, boolean>>({
    'pdf-ai': false,
    'ai-pdf': false
  })

  useLayoutEffect(() => {
    const measure = () => {
      setTruncatedModes((previous) => {
        let next: Record<LayoutMode, boolean> | null = null
        for (const mode of LAYOUT_MODES) {
          const element = labelRefs.current[mode]
          const isTruncated = Boolean(element && element.scrollWidth > element.clientWidth)
          if (isTruncated !== previous[mode]) {
            next ??= { ...previous }
            next[mode] = isTruncated
          }
        }
        return next ?? previous
      })
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    for (const mode of LAYOUT_MODES) {
      const element = labelRefs.current[mode]
      if (element) observer.observe(element)
    }
    return () => observer.disconnect()
  }, [t])

  const selectedMode: LayoutMode = isLayoutSwapped ? 'ai-pdf' : 'pdf-ai'

  const handleSelectionChange = useCallback(
    (keys: 'all' | Set<Key>) => {
      if (keys === 'all') return
      const next = [...keys][0]
      if (next === 'pdf-ai' || next === 'ai-pdf') setIsLayoutSwapped(next === 'ai-pdf')
    },
    [setIsLayoutSwapped]
  )

  return (
    <SettingsSection
      icon={LAYOUT_SECTION_ICON}
      title={t('panel_layout')}
      detail={t('panel_layout_desc')}
    >
      <ToggleButtonGroup
        selectionMode="single"
        disallowEmptySelection
        selectedKeys={[selectedMode]}
        onSelectionChange={handleSelectionChange}
        className="w-full"
        size="sm"
        aria-label={t('panel_layout')}
      >
        {LAYOUT_MODES.map((mode) => {
          const modeLabel = t(LAYOUT_LABEL_KEYS[mode])
          return (
            <WithTooltip key={mode} label={modeLabel} disabled={!truncatedModes[mode]}>
              <ToggleButton
                id={mode}
                aria-label={modeLabel}
                className="flex min-w-0 flex-1 justify-center gap-1.5 overflow-hidden"
              >
                <AppIcon
                  icon={LAYOUT_ICONS[mode]}
                  size={14}
                  className="shrink-0 rtl:-scale-x-100"
                />
                <span
                  ref={(element) => {
                    labelRefs.current[mode] = element
                  }}
                  className="text-sn-12 block max-w-full truncate whitespace-nowrap"
                >
                  {modeLabel}
                </span>
              </ToggleButton>
            </WithTooltip>
          )
        })}
      </ToggleButtonGroup>
    </SettingsSection>
  )
})

PanelLayoutSettings.displayName = 'PanelLayoutSettings'

export default PanelLayoutSettings
