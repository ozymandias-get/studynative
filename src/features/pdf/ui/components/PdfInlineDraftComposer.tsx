import type { QuickPresetKey } from '@features/ai'
import { useQuickAiPresets } from '@features/ai'

import { BlurFade } from '@app/components/ui/blur-fade'
import { Textarea } from '@app/components/ui/textarea'
import { cn } from '@shared/lib/uiUtils'
import { Button, WithTooltip } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import {
  Add01Icon,
  AlertCircleIcon,
  ArrowUp02Icon,
  Cancel01Icon,
  Loading03Icon,
  MoreHorizontalIcon,
  SparklesIcon,
  Tick02Icon
} from '@hugeicons/core-free-icons'
import {
  type CSSProperties,
  type KeyboardEvent,
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import { useTranslation } from 'react-i18next'

import { DEFAULT_INLINE_COMPOSER_SIZE } from '../../text/selectionPage'
export type SelectionMenuFeedback = 'idle' | 'working' | 'error'

interface PdfInlineDraftComposerProps {
  top: number
  left: number
  /** Unique selection/capture identifier; resets transient composer input on new target. */
  requestId: number | string
  feedback?: SelectionMenuFeedback
  disabled?: boolean
  /** Fades the composer while the PDF page scrolls beneath it. */
  isScrolling?: boolean
  /** Optional captured-image thumbnail shown above the composer input. */
  previewSrc?: string
  /** Caption next to the thumbnail, e.g. the captured page number. */
  previewLabel?: string
  onAddToDraft: (instruction?: string) => void
  onSendToAi: (instruction?: string) => void
  onClose: () => void
}

const EDGE_MARGIN = 8

const ACTIVE_CHIP_STYLE: CSSProperties = {
  borderColor: 'color-mix(in oklch, var(--selection-color-source, var(--accent)) 40%, transparent)',
  backgroundColor:
    'color-mix(in oklch, var(--selection-color-source, var(--accent)) 12%, transparent)'
}

function combineInlineInstruction(
  quickActionText: string | undefined,
  noteText: string
): string | undefined {
  const parts: string[] = []
  const preset = quickActionText?.trim()
  if (preset) parts.push(preset)
  const note = noteText.trim()
  if (note) parts.push(note)
  return parts.length > 0 ? parts.join('\n\n') : undefined
}

/**
 * Compact Inline AI Draft Composer anchored directly to the active PDF text selection.
 *
 * Uses StudyNative's Obsidian Dark tokens, HeroUI controls, and Hugeicons:
 * - Row 1: Sparkles indicator, auto-growing single-line instruction input, Add to Draft (+),
 *   Send Direct (↑), and Close (×) icon actions.
 * - Row 2: Primary quick presets (Explain, Summarize, Quiz) + compact overflow menu for
 *   secondary presets from `useQuickAiPresets()`.
 *
 * Keyboard contract inside the composer:
 * - Enter / Ctrl+Enter: Send Direct to AI
 * - Shift + Enter: Insert newline
 * - Add to Draft (+) button: Explicitly adds to the draft queue
 * - Escape: Close overflow menu first, then close composer
 */
function PdfInlineDraftComposer({
  top,
  left,
  requestId,
  feedback = 'idle',
  disabled: isDisabled = false,
  isScrolling = false,
  previewSrc,
  previewLabel,
  onAddToDraft,
  onSendToAi,
  onClose
}: PdfInlineDraftComposerProps) {
  const { t } = useTranslation()
  const { presets, primaryPresets, secondaryPresets } = useQuickAiPresets()
  const inputId = useId()

  const [noteText, setNoteText] = useState('')
  const [quickActionKey, setQuickActionKey] = useState<QuickPresetKey | null>(null)
  const [isOverflowOpen, setIsOverflowOpen] = useState(false)

  const surfaceRef = useRef<HTMLDivElement>(null)
  const overflowRef = useRef<HTMLDivElement>(null)
  const overflowTriggerRef = useRef<HTMLButtonElement>(null)
  const nudgeRef = useRef<{ x: number; y: number } | null>(null)
  const [nudge, setNudge] = useState<{ x: number; y: number } | null>(null)
  const [overflowDirection, setOverflowDirection] = useState<'up' | 'down'>('up')
  const [overflowAlign, setOverflowAlign] = useState<'start' | 'end'>('end')
  const [overflowMaxHeight, setOverflowMaxHeight] = useState<number | undefined>(undefined)

  const isWorking = feedback === 'working'
  const isBusy = isWorking || isDisabled

  // Reset transient composer state whenever a brand-new PDF selection arrives
  // so an instruction written for one selection is never attached to another.
  useEffect(() => {
    setNoteText('')
    setQuickActionKey(null)
    setIsOverflowOpen(false)
  }, [requestId])

  // Close overflow popover on outside click inside the composer.
  useEffect(() => {
    if (!isOverflowOpen) return
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null
      if (!target) return
      if (overflowRef.current?.contains(target)) return
      if (target.closest('[data-inline-composer-overflow-trigger]')) return
      setIsOverflowOpen(false)
    }
    document.addEventListener('pointerdown', handlePointerDown, true)
    return () => document.removeEventListener('pointerdown', handlePointerDown, true)
  }, [isOverflowOpen])

  // Clamp actual DOM rect to viewport on mount, resize, or textarea growth.
  useLayoutEffect(() => {
    const el = surfaceRef.current
    if (!el) return

    let frame: number | null = null

    const clampToViewport = () => {
      frame = null
      const measured = el.getBoundingClientRect()
      const previous = nudgeRef.current
      const measuredTop = measured.top - (previous?.y ?? 0)
      const measuredBottom = measured.bottom - (previous?.y ?? 0)
      const measuredLeft = measured.left - (previous?.x ?? 0)
      const measuredRight = measured.right - (previous?.x ?? 0)

      // Clamp to the intersection of the viewport and the visible PDF panel so
      // the composer never slips underneath the sibling native AI WebContentsView.
      const pdfPanel = document.querySelector('.pdf-viewer-container')
      const pdfRect = pdfPanel?.getBoundingClientRect()
      const hasPdfRect = Boolean(pdfRect && pdfRect.width > 0 && pdfRect.height > 0)
      const minLeft = hasPdfRect ? Math.max(EDGE_MARGIN, pdfRect!.left + EDGE_MARGIN) : EDGE_MARGIN
      const maxRight = hasPdfRect
        ? Math.min(window.innerWidth - EDGE_MARGIN, pdfRect!.right - EDGE_MARGIN)
        : window.innerWidth - EDGE_MARGIN
      const minTop = hasPdfRect ? Math.max(EDGE_MARGIN, pdfRect!.top + EDGE_MARGIN) : EDGE_MARGIN
      const maxBottom = hasPdfRect
        ? Math.min(window.innerHeight - EDGE_MARGIN, pdfRect!.bottom - EDGE_MARGIN)
        : window.innerHeight - EDGE_MARGIN

      let dx = 0
      let dy = 0
      if (measuredRight > maxRight) {
        dx = maxRight - measuredRight
      }
      if (measuredLeft + dx < minLeft) dx = minLeft - measuredLeft
      if (measuredBottom > maxBottom) {
        dy = maxBottom - measuredBottom
      }
      if (measuredTop + dy < minTop) dy = minTop - measuredTop

      const next = dx !== 0 || dy !== 0 ? { x: dx, y: dy } : null
      if (next?.x === previous?.x && next?.y === previous?.y) return
      nudgeRef.current = next
      setNudge(next)
    }

    const scheduleClamp = () => {
      if (frame !== null) return
      frame = requestAnimationFrame(clampToViewport)
    }

    clampToViewport()
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(scheduleClamp) : null
    observer?.observe(el)
    window.addEventListener('resize', scheduleClamp)

    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', scheduleClamp)
      if (frame !== null) cancelAnimationFrame(frame)
    }
  }, [top, left])

  // Place the secondary preset menu on the side with more room inside the PDF
  // panel and cap it to that space so it never clips above the composer.
  useLayoutEffect(() => {
    if (!isOverflowOpen) return
    const updatePlacement = () => {
      const trigger = overflowTriggerRef.current
      const menu = overflowRef.current
      if (!trigger || !menu) return
      const triggerRect = trigger.getBoundingClientRect()
      if (triggerRect.width === 0 && triggerRect.height === 0) return
      const pdfPanel = document.querySelector('.pdf-viewer-container')
      const pdfRect = pdfPanel?.getBoundingClientRect()
      const hasPdfRect = Boolean(pdfRect && pdfRect.width > 0 && pdfRect.height > 0)
      const topBound = hasPdfRect ? Math.max(EDGE_MARGIN, pdfRect!.top + EDGE_MARGIN) : EDGE_MARGIN
      const bottomBound = hasPdfRect
        ? Math.min(window.innerHeight - EDGE_MARGIN, pdfRect!.bottom - EDGE_MARGIN)
        : window.innerHeight - EDGE_MARGIN
      const spaceAbove = Math.max(0, triggerRect.top - topBound - 6)
      const spaceBelow = Math.max(0, bottomBound - triggerRect.bottom - 6)
      const menuHeight = menu.scrollHeight || menu.offsetHeight
      const menuWidth = menu.offsetWidth || menu.scrollWidth || 168
      const leftBound = hasPdfRect
        ? Math.max(EDGE_MARGIN, pdfRect!.left + EDGE_MARGIN)
        : EDGE_MARGIN
      const rightBound = hasPdfRect
        ? Math.min(window.innerWidth - EDGE_MARGIN, pdfRect!.right - EDGE_MARGIN)
        : window.innerWidth - EDGE_MARGIN
      const nextDirection = spaceAbove >= menuHeight || spaceAbove >= spaceBelow ? 'up' : 'down'
      const available = Math.max(80, Math.floor(nextDirection === 'up' ? spaceAbove : spaceBelow))
      const endAlignedLeft = triggerRect.right - menuWidth
      const nextAlign: 'start' | 'end' =
        endAlignedLeft < leftBound && triggerRect.left + menuWidth <= rightBound ? 'start' : 'end'
      setOverflowDirection((previous) => (previous === nextDirection ? previous : nextDirection))
      setOverflowAlign((previous) => (previous === nextAlign ? previous : nextAlign))
      setOverflowMaxHeight((previous) => (previous === available ? previous : available))
    }
    updatePlacement()
    const frame = requestAnimationFrame(updatePlacement)
    window.addEventListener('resize', updatePlacement)
    window.addEventListener('scroll', updatePlacement, true)
    const observer =
      typeof ResizeObserver !== 'undefined' && surfaceRef.current
        ? new ResizeObserver(updatePlacement)
        : null
    if (observer && surfaceRef.current) observer.observe(surfaceRef.current)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', updatePlacement)
      window.removeEventListener('scroll', updatePlacement, true)
      observer?.disconnect()
    }
  }, [isOverflowOpen, secondaryPresets.length])

  const selectedPreset = useMemo(
    () => presets.find((preset) => preset.key === quickActionKey) ?? null,
    [presets, quickActionKey]
  )

  const hasSelectedSecondary = useMemo(
    () => secondaryPresets.some((preset) => preset.key === quickActionKey),
    [secondaryPresets, quickActionKey]
  )

  const resolveInstruction = useCallback(
    () => combineInlineInstruction(selectedPreset?.value, noteText),
    [noteText, selectedPreset]
  )

  const handleAdd = useCallback(() => {
    if (isBusy) return
    onAddToDraft(resolveInstruction())
  }, [isBusy, onAddToDraft, resolveInstruction])

  const handleSend = useCallback(() => {
    if (isBusy) return
    onSendToAi(resolveInstruction())
  }, [isBusy, onSendToAi, resolveInstruction])

  const handleTogglePreset = useCallback((key: QuickPresetKey) => {
    setQuickActionKey((prev) => (prev === key ? null : key))
    setIsOverflowOpen(false)
  }, [])

  const handleSurfaceKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      // Prevent PDF viewer global shortcuts (Space pan, arrows, +/- zoom) from
      // firing while the user is interacting with the inline composer.
      event.stopPropagation()
      if (event.key === 'Escape') {
        event.preventDefault()
        if (isOverflowOpen) {
          setIsOverflowOpen(false)
          return
        }
        onClose()
      }
    },
    [isOverflowOpen, onClose]
  )

  const handleTextareaKeyDown = useCallback(
    (event: KeyboardEvent<HTMLTextAreaElement>) => {
      if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return

      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault()
        handleSend()
      }
    },
    [handleSend]
  )

  useEffect(() => {
    if (!isOverflowOpen) return
    const menu = overflowRef.current
    if (!menu) return
    menu.querySelector<HTMLElement>('[role="menuitemradio"]')?.focus()
  }, [isOverflowOpen])

  const handleOverflowMenuKeyDown = useCallback((event: KeyboardEvent<HTMLDivElement>) => {
    event.stopPropagation()
    if (event.key === 'Escape') {
      event.preventDefault()
      setIsOverflowOpen(false)
      overflowTriggerRef.current?.focus()
      return
    }
    const items = [
      ...(overflowRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])
    ]
    if (items.length === 0) return
    if (
      event.key !== 'ArrowDown' &&
      event.key !== 'ArrowUp' &&
      event.key !== 'Home' &&
      event.key !== 'End'
    ) {
      return
    }
    event.preventDefault()
    const currentIndex = items.indexOf(document.activeElement as HTMLElement)
    let nextIndex = currentIndex
    if (event.key === 'ArrowDown') nextIndex = (currentIndex + 1 + items.length) % items.length
    else if (event.key === 'ArrowUp') nextIndex = (currentIndex - 1 + items.length) % items.length
    else if (event.key === 'Home') nextIndex = 0
    else nextIndex = items.length - 1
    items[nextIndex]?.focus()
  }, [])

  return (
    <div
      ref={surfaceRef}
      role="dialog"
      aria-label={t('pdf_selection_menu_label', { defaultValue: 'Seçim işlemleri' })}
      aria-busy={isWorking}
      inert={isScrolling || undefined}
      data-testid="pdf-inline-draft-composer"
      data-escape-owned=""
      style={{
        top,
        left,
        width: `min(${DEFAULT_INLINE_COMPOSER_SIZE.width}px, calc(100vw - ${EDGE_MARGIN * 2}px))`,
        transform: nudge ? `translate(${nudge.x}px, ${nudge.y}px)` : undefined
      }}
      className={cn(
        'z-tooltip motion-normal border-border bg-overlay text-foreground shadow-overlay focus-within:border-border-secondary fixed rounded-xl border transition-opacity',
        isScrolling ? 'pointer-events-none opacity-0' : 'opacity-100'
      )}
      onKeyDown={handleSurfaceKeyDown}
    >
      <BlurFade duration={0.12}>
        {previewSrc && (
          <div className="border-border flex items-center gap-2 border-b px-2 py-1.5">
            <img
              src={previewSrc}
              alt=""
              className="border-border h-10 w-auto max-w-[5rem] shrink-0 rounded-md border object-contain shadow-[var(--surface-shadow)]"
            />
            {previewLabel && (
              <span className="text-sn-11 text-muted min-w-0 truncate font-medium">
                {previewLabel}
              </span>
            )}
          </div>
        )}
        <div className="flex flex-col gap-1 p-1.5">
          {/* Row 1: Sparkles + auto-growing instruction input + compact icon actions */}
          <div className="flex items-start gap-1">
            <span
              className="text-muted flex h-7 w-6 shrink-0 items-center justify-center"
              aria-hidden
            >
              <AppIcon icon={SparklesIcon} size={14} />
            </span>

            <label htmlFor={inputId} className="sr-only">
              {t('ai_draft_note_label')}
            </label>
            <Textarea
              id={inputId}
              data-testid="pdf-inline-draft-input"
              rows={1}
              size="sm"
              value={noteText}
              disabled={isBusy}
              onChange={(e) => setNoteText(e.target.value)}
              onKeyDown={handleTextareaKeyDown}
              placeholder={t('ai_draft_note_placeholder')}
              className="custom-scrollbar text-sn-13 text-foreground placeholder:text-muted field-sizing-content max-h-[5.5rem] min-h-[1.75rem] flex-1 resize-none rounded-none border-0 bg-transparent px-1 py-1 leading-snug shadow-none focus-visible:border-transparent focus-visible:ring-0"
            />

            <div className="flex shrink-0 items-center gap-0.5 pt-0.5">
              <WithTooltip label={t('pdf_add_to_draft', { defaultValue: 'Taslağa Ekle' })}>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  isIconOnly
                  disabled={isBusy}
                  onClick={handleAdd}
                  aria-label={t('pdf_add_to_draft', { defaultValue: 'Taslağa Ekle' })}
                  data-testid="pdf-selection-draft"
                  className="text-muted hover:text-foreground size-7 rounded-lg"
                >
                  <AppIcon icon={Add01Icon} size={15} />
                </Button>
              </WithTooltip>

              <WithTooltip label={`${t('send_to_ai')} (Enter)`}>
                <Button
                  type="button"
                  size="xs"
                  isIconOnly
                  disabled={isBusy}
                  onClick={handleSend}
                  aria-label={`${t('send_to_ai')} (Enter)`}
                  data-testid="pdf-selection-send"
                  style={{
                    backgroundColor: 'var(--selection-color-source, var(--accent))',
                    color: 'var(--selection-color-ink, var(--accent-foreground))'
                  }}
                  className="size-7 rounded-lg shadow-[var(--surface-shadow)] hover:brightness-105"
                >
                  {isWorking ? (
                    <AppIcon icon={Loading03Icon} size={14} className="animate-spin" />
                  ) : (
                    <AppIcon icon={ArrowUp02Icon} size={15} strokeWidth={2} />
                  )}
                </Button>
              </WithTooltip>

              <WithTooltip label={`${t('ai_send_dismiss')} (Esc)`}>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  isIconOnly
                  disabled={isWorking}
                  onClick={onClose}
                  aria-label={`${t('ai_send_dismiss')} (Esc)`}
                  data-testid="pdf-inline-composer-close"
                  className="text-muted hover:text-foreground size-7 rounded-lg"
                >
                  <AppIcon icon={Cancel01Icon} size={14} />
                </Button>
              </WithTooltip>
            </div>
          </div>

          {/* Row 2: Compact quick presets + overflow menu for secondary presets */}
          <div className="border-separator/70 relative flex items-start gap-1 border-t pt-1">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
              {primaryPresets.map((preset) => {
                const isSelected = quickActionKey === preset.key
                return (
                  <button
                    key={preset.key}
                    type="button"
                    disabled={isBusy}
                    aria-pressed={isSelected}
                    data-testid={`pdf-inline-preset-${preset.key}`}
                    onClick={() => handleTogglePreset(preset.key)}
                    style={isSelected ? ACTIVE_CHIP_STYLE : undefined}
                    className={cn(
                      'focus-visible:ring-focus motion-fast ease-standard text-sn-11 flex h-6 max-w-full shrink-0 items-center gap-1 rounded-md border px-2 font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50',
                      isSelected
                        ? 'text-foreground border-accent/40'
                        : 'text-muted hover:bg-default hover:text-foreground border-transparent bg-transparent'
                    )}
                  >
                    {preset.label}
                  </button>
                )
              })}
            </div>

            {secondaryPresets.length > 0 && (
              <div className="relative shrink-0">
                <WithTooltip label={t('ai_send_more_actions')}>
                  <button
                    ref={overflowTriggerRef}
                    type="button"
                    disabled={isBusy}
                    aria-expanded={isOverflowOpen}
                    aria-haspopup="menu"
                    aria-label={t('ai_send_more_actions')}
                    data-testid="pdf-inline-presets-more"
                    data-inline-composer-overflow-trigger=""
                    onClick={() => setIsOverflowOpen((prev) => !prev)}
                    style={hasSelectedSecondary ? ACTIVE_CHIP_STYLE : undefined}
                    className={cn(
                      'focus-visible:ring-focus motion-fast ease-standard flex size-6 items-center justify-center rounded-md border transition-colors focus-visible:ring-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50',
                      hasSelectedSecondary
                        ? 'text-foreground border-accent/40'
                        : 'text-muted hover:bg-default hover:text-foreground border-transparent bg-transparent'
                    )}
                  >
                    <AppIcon icon={MoreHorizontalIcon} size={14} />
                  </button>
                </WithTooltip>

                {isOverflowOpen && (
                  <div
                    ref={overflowRef}
                    role="menu"
                    aria-label={t('ai_draft_quick_action_label')}
                    data-testid="pdf-inline-presets-menu"
                    data-inline-composer-portal=""
                    data-escape-owned=""
                    style={overflowMaxHeight ? { maxHeight: overflowMaxHeight } : undefined}
                    onKeyDown={handleOverflowMenuKeyDown}
                    className={cn(
                      'border-border bg-overlay shadow-overlay custom-scrollbar absolute z-10 min-w-[10.5rem] overflow-y-auto rounded-xl border p-1',
                      overflowAlign === 'end' ? 'right-0' : 'left-0',
                      overflowDirection === 'up' ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
                    )}
                  >
                    {secondaryPresets.map((preset) => {
                      const isSelected = quickActionKey === preset.key
                      return (
                        <button
                          key={preset.key}
                          type="button"
                          role="menuitemradio"
                          aria-checked={isSelected}
                          data-testid={`pdf-inline-preset-${preset.key}`}
                          onClick={() => handleTogglePreset(preset.key)}
                          className={cn(
                            'focus-visible:ring-focus text-sn-12 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none',
                            isSelected
                              ? 'bg-default text-foreground font-medium'
                              : 'text-foreground hover:bg-default'
                          )}
                        >
                          <AppIcon icon={preset.icon} size={14} className="text-muted shrink-0" />
                          <span className="min-w-0 flex-1 truncate">{preset.label}</span>
                          {isSelected && (
                            <AppIcon icon={Tick02Icon} size={13} className="text-accent shrink-0" />
                          )}
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {feedback === 'error' && (
            <div
              data-testid="pdf-selection-menu-feedback"
              role="status"
              className="bg-danger/12 text-danger text-sn-11 flex items-start gap-1.5 rounded-lg px-2 py-1 font-medium"
            >
              <AppIcon icon={AlertCircleIcon} size={13} className="mt-0.5 shrink-0" />
              <span className="min-w-0 flex-1 leading-snug break-words whitespace-pre-wrap">
                {t('ai_send_error')}
              </span>
            </div>
          )}
        </div>
      </BlurFade>
    </div>
  )
}

export default memo(PdfInlineDraftComposer)
