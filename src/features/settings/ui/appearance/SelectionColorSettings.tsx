import {
  SettingsSection,
  Tooltip,
  TooltipContent,
  TooltipTrigger
} from '@shared/ui/components/primitives'
import { SelectionIcon } from '@ui/components/Icons'

import { type CSSProperties, memo, useLayoutEffect, useMemo, useRef, useState } from 'react'

import ColorPicker from '../ColorPicker'

interface SelectionColorSettingsProps {
  selectionColor: string
  setSelectionColor: (val: string) => void
  t: (key: string) => string
}

const SelectionColorSettings = memo(
  ({ selectionColor, setSelectionColor, t }: SelectionColorSettingsProps) => {
    const previewStyle = useMemo<CSSProperties>(
      () => ({ backgroundColor: selectionColor }),
      [selectionColor]
    )
    const previewHintRef = useRef<HTMLSpanElement>(null)
    const [isHintTruncated, setIsHintTruncated] = useState(false)
    const previewHint = t('selection_color_preview_hint')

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
    }, [previewHint, selectionColor])

    return (
      <SettingsSection
        icon={<SelectionIcon className="h-4 w-4" />}
        title={t('selection_color_settings')}
        detail={t('selection_color_desc')}
      >
        <ColorPicker
          label={t('select_color')}
          color={selectionColor}
          onChange={setSelectionColor}
        />
        <div className="border-border/80 bg-surface-secondary/50 flex items-center gap-3 rounded-xl border px-3.5 py-2.5">
          <div
            aria-hidden
            className="border-border h-6 w-10 shrink-0 rounded-lg border shadow-[var(--surface-shadow)]"
            style={previewStyle}
          />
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
  }
)

SelectionColorSettings.displayName = 'SelectionColorSettings'
export default SelectionColorSettings
