import { useAppearance } from '@app/providers'
import { getAccentForegroundColor } from '@shared/lib/uiUtils'
import {
  SettingsSection,
  Tooltip,
  TooltipContent,
  TooltipTrigger
} from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { PaintBoardIcon } from '@hugeicons/core-free-icons'
import { type CSSProperties, memo, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'

import ColorPicker from '../ColorPicker'

interface ThemeColorSettingsProps {
  t: (key: string) => string
}

const ThemeColorSettings = memo(({ t }: ThemeColorSettingsProps) => {
  const { accentColor, setAccentColor } = useAppearance(
    useShallow((s) => ({
      accentColor: s.accentColor,
      setAccentColor: s.setAccentColor
    }))
  )
  const previewStyle = useMemo<CSSProperties>(
    () => ({ backgroundColor: accentColor }),
    [accentColor]
  )
  const previewInkStyle = useMemo<CSSProperties>(
    () => ({ color: getAccentForegroundColor(accentColor) }),
    [accentColor]
  )
  const previewHintRef = useRef<HTMLSpanElement>(null)
  const [isHintTruncated, setIsHintTruncated] = useState(false)
  const previewHint = t('theme_color_preview_hint')

  useLayoutEffect(() => {
    const element = previewHintRef.current
    if (!element) return
    const measure = () => {
      const next = element.scrollWidth > element.clientWidth
      setIsHintTruncated((previous) => (previous === next ? previous : next))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [previewHint, accentColor])

  return (
    <SettingsSection
      icon={<AppIcon icon={PaintBoardIcon} size={16} />}
      title={t('theme_color_settings')}
      detail={t('theme_color_desc')}
    >
      <ColorPicker label={t('theme_color_select')} color={accentColor} onChange={setAccentColor} />
      <div className="border-border/80 bg-surface-secondary/50 flex items-center gap-3 rounded-xl border px-3.5 py-2.5">
        <div
          aria-hidden
          className="border-border flex h-6 w-10 shrink-0 items-center justify-center rounded-lg border shadow-[var(--surface-shadow)]"
          style={previewStyle}
        >
          <span className="text-sn-10 leading-none font-bold" style={previewInkStyle}>
            Aa
          </span>
        </div>
        <Tooltip disabled={!isHintTruncated}>
          <TooltipTrigger asChild>
            <span
              ref={previewHintRef}
              tabIndex={isHintTruncated ? 0 : undefined}
              className="text-sn-12 text-muted focus-visible:ring-focus min-w-0 flex-1 truncate rounded-sm focus-visible:ring-2 focus-visible:outline-none"
            >
              {previewHint}
            </span>
          </TooltipTrigger>
          <TooltipContent>{previewHint}</TooltipContent>
        </Tooltip>
      </div>
    </SettingsSection>
  )
})

ThemeColorSettings.displayName = 'ThemeColorSettings'
export default ThemeColorSettings
