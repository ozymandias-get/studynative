import {
  SettingsSection,
  Tooltip,
  TooltipContent,
  TooltipTrigger
} from '@shared/ui/components/primitives'

import {
  type CSSProperties,
  memo,
  type ReactNode,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react'

import ColorPicker from '../ColorPicker'

interface ColorSettingSectionProps {
  icon: ReactNode
  title: string
  detail: string
  colorLabel: string
  color: string
  onChange: (color: string) => void
  previewHint: string
  previewForegroundColor?: string
}

/**
 * Shared settings block for a persisted colour: picker, preview swatch and a
 * truncated hint that gains a tooltip (and keyboard focus) only when it
 * actually overflows.
 */
const ColorSettingSection = memo(function ColorSettingSection({
  icon,
  title,
  detail,
  colorLabel,
  color,
  onChange,
  previewHint,
  previewForegroundColor
}: ColorSettingSectionProps) {
  const previewStyle = useMemo<CSSProperties>(() => ({ backgroundColor: color }), [color])
  const previewInkStyle = useMemo<CSSProperties | undefined>(
    () => (previewForegroundColor ? { color: previewForegroundColor } : undefined),
    [previewForegroundColor]
  )
  const previewHintRef = useRef<HTMLSpanElement>(null)
  const [isHintTruncated, setIsHintTruncated] = useState(false)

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
  }, [previewHint])

  return (
    <SettingsSection icon={icon} title={title} detail={detail}>
      <ColorPicker label={colorLabel} color={color} onChange={onChange} />
      <div className="border-border/80 bg-surface-secondary/50 flex items-center gap-3 rounded-xl border px-3.5 py-2.5">
        <div
          aria-hidden
          className={
            previewForegroundColor
              ? 'border-border flex h-6 w-10 shrink-0 items-center justify-center rounded-lg border shadow-[var(--surface-shadow)]'
              : 'border-border h-6 w-10 shrink-0 rounded-lg border shadow-[var(--surface-shadow)]'
          }
          style={previewStyle}
        >
          {previewForegroundColor && (
            <span className="text-sn-10 leading-none font-bold" style={previewInkStyle}>
              Aa
            </span>
          )}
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

ColorSettingSection.displayName = 'ColorSettingSection'
export default ColorSettingSection
