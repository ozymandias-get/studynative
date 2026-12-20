import type { NotificationType, Toast } from '@app/providers'
import { getElectronApi } from '@shared/lib/electronApi'
import { cn } from '@shared/lib/uiUtils'
import { WithTooltip } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { Toast as HeroToast } from '@heroui/react'
import {
  Alert02Icon,
  CancelCircleIcon,
  InformationCircleIcon,
  LinkSquare02Icon,
  Tick02Icon
} from '@hugeicons/core-free-icons'
import { memo, type ReactNode, useCallback, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

type ToastVariant = 'accent' | 'success' | 'warning' | 'danger'

export function toastVariant(type: NotificationType): ToastVariant {
  switch (type) {
    case 'success':
      return 'success'
    case 'error':
      return 'danger'
    case 'warning':
      return 'warning'
    default:
      return 'accent'
  }
}

const ICONS: Record<NotificationType, ReactNode> = {
  success: <AppIcon icon={Tick02Icon} size={16} />,
  error: <AppIcon icon={CancelCircleIcon} size={16} />,
  warning: <AppIcon icon={Alert02Icon} size={16} />,
  info: <AppIcon icon={InformationCircleIcon} size={16} />
}

/**
 * URLs and file paths are the two "actionable" fragments a diagnostic toast
 * carries. URLs open through the Electron bridge; paths stay selectable code
 * rather than becoming a link that could launch an unintended handler.
 */
const TOAST_LINK_PATTERN =
  /(https?:\/\/[^\s<>"']+|[A-Za-z]:\\[^\s<>"']+|\/(?:Users|home|var|etc|tmp|opt|mnt|private)\/[^\s<>"']+)/g

const SENTENCE_PUNCTUATION = new Set(['.', ',', ';', ':', '!', '?'])
/** Closing brackets only belong to the prose when they have no opener inside the target. */
const CLOSING_BRACKETS: Record<string, string> = { ')': '(', ']': '[', '}': '{' }

function countChar(value: string, char: string): number {
  let count = 0
  for (const current of value) if (current === char) count += 1
  return count
}

/**
 * Split a raw match into the actionable target and the punctuation that must
 * stay in the sentence. Stripping used to *drop* the punctuation, so the toast
 * showed a different sentence than the one the diagnostic produced; a closing
 * bracket that is genuinely part of a URL (Wikipedia-style `/Foo_(bar)`) must
 * survive, while a sentence-closing one must not.
 */
function splitTrailingPunctuation(raw: string): { value: string; punctuation: string } {
  let end = raw.length
  while (end > 0) {
    const char = raw[end - 1]
    if (SENTENCE_PUNCTUATION.has(char)) {
      end -= 1
      continue
    }
    const opener = CLOSING_BRACKETS[char]
    if (!opener) break
    const candidate = raw.slice(0, end)
    if (countChar(candidate, opener) >= countChar(candidate, char)) break
    end -= 1
  }
  return { value: raw.slice(0, end), punctuation: raw.slice(end) }
}

/**
 * The http(s) URLs a rendered toast actually offers as links.
 *
 * The overlay is a separate renderer; an intent it sends must not be able to
 * open an arbitrary URL just because some toast is visible. The main renderer
 * rebuilds this list from the same translated text the toast card shows.
 */
export function getToastExternalUrls(text: string): Set<string> {
  const urls = new Set<string>()
  for (const match of text.matchAll(TOAST_LINK_PATTERN)) {
    const { value } = splitTrailingPunctuation(match[0])
    if (!/^https?:\/\//.test(value)) continue
    try {
      urls.add(new URL(value).toString())
    } catch {
      // Not a real URL; the card renders it as text, not a link.
    }
  }
  return urls
}

function renderToastMessage(
  text: string,
  openExternal: (url: string) => void,
  externalLinkLabel: string
): ReactNode {
  const nodes: ReactNode[] = []
  let cursor = 0
  for (const match of text.matchAll(TOAST_LINK_PATTERN)) {
    const index = match.index ?? 0
    if (index > cursor) nodes.push(text.slice(cursor, index))
    const raw = match[0]
    const { value, punctuation } = splitTrailingPunctuation(raw)
    if (!value) {
      nodes.push(raw)
    } else if (/^https?:\/\//.test(value)) {
      nodes.push(
        <button
          key={`${index}-link`}
          type="button"
          role="link"
          dir="ltr"
          aria-label={`${value} — ${externalLinkLabel}`}
          onClick={(event) => {
            event.preventDefault()
            event.stopPropagation()
            openExternal(value)
          }}
          className="text-accent focus-visible:ring-focus inline max-w-full rounded-sm text-start [overflow-wrap:anywhere] underline underline-offset-2 hover:opacity-80 focus-visible:ring-2 focus-visible:outline-none"
        >
          {value}
          <AppIcon
            icon={LinkSquare02Icon}
            size={12}
            aria-hidden="true"
            className="ms-0.5 inline-block align-[-0.125em]"
          />
        </button>
      )
      if (punctuation) nodes.push(punctuation)
    } else {
      nodes.push(
        <WithTooltip key={`${index}-path`} label={value}>
          <code
            dir="ltr"
            className="text-sn-11 border-border bg-default inline rounded border [box-decoration-break:clone] px-1 font-mono [overflow-wrap:anywhere] select-all"
          >
            {value}
          </code>
        </WithTooltip>
      )
      if (punctuation) nodes.push(punctuation)
    }
    cursor = index + raw.length
  }
  if (cursor < text.length) nodes.push(text.slice(cursor))
  return nodes.length > 0 ? nodes : text
}

interface ToastItemProps {
  toast: Toast
  /** Closes the owning HeroUI queue entry; the queue then removes the store row. */
  onRemove: (id: string) => void
  /**
   * Present when the card is rendered by the native overlay. The overlay does
   * not own the store or the queue, so it reports which decision was taken and
   * lets the main renderer close the real entry. Omitted by the in-DOM stack,
   * where `onRemove` is already that decision.
   */
  onDecision?: (decision: 'close' | 'action') => void
  /**
   * Overlay-only URL bridge. The native overlay is a separate `WebContents`, so
   * its `openExternal` IPC is not the main renderer's trusted sender. It reports
   * the URL instead and the main renderer opens it through the existing
   * validated handler.
   */
  onOpenExternal?: (url: string) => void
}

/**
 * Visual body of one toast. Timing, stacking, hover/focus pause, enter/exit
 * animation and the live-region wiring belong to HeroUI's ToastQueue and
 * Toast.Provider; this component only renders content and reports the two
 * user decisions (`onDismiss`, `onAction`) the store contract exposes.
 */
const ToastItem = memo(function ToastItem({
  toast,
  onRemove,
  onDecision,
  onOpenExternal
}: ToastItemProps) {
  const { t } = useTranslation()
  const isError = toast.type === 'error'
  const messageRef = useRef<HTMLDivElement>(null)
  const [isMessageOverflowing, setIsMessageOverflowing] = useState(false)

  const title = toast.title
    ? toast.params
      ? t(toast.title, toast.params)
      : t(toast.title)
    : t(`toast.${toast.type}.title`)

  const message = toast.params ? t(toast.message, toast.params) : t(toast.message)

  // Diagnostics only become a tab stop when the capped message area really
  // scrolls; short toasts and success confirmations stay passive text.
  useLayoutEffect(() => {
    const element = messageRef.current
    if (!element || toast.type === 'success') {
      setIsMessageOverflowing(false)
      return
    }
    const measure = () => {
      const next = element.scrollHeight > element.clientHeight + 1
      setIsMessageOverflowing((previous) => (previous === next ? previous : next))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [message, toast.type])

  const handleClose = useCallback(() => {
    toast.onDismiss?.()
    if (onDecision) onDecision('close')
    else onRemove(toast.id)
  }, [onDecision, onRemove, toast])

  const handleAction = useCallback(() => {
    try {
      toast.onAction?.()
    } finally {
      toast.onDismiss?.()
      if (onDecision) onDecision('action')
      else onRemove(toast.id)
    }
  }, [onDecision, onRemove, toast])

  const handleOpenExternal = useCallback(
    (url: string) => {
      if (onOpenExternal) {
        onOpenExternal(url)
        return
      }
      void getElectronApi()?.openExternal(url)
    },
    [onOpenExternal]
  )

  return (
    <>
      <HeroToast.Indicator variant={toastVariant(toast.type)}>
        {ICONS[toast.type] ?? ICONS.info}
      </HeroToast.Indicator>

      <HeroToast.Content
        // React Aria's default content role is `alert` (assertive). Errors keep
        // that; informational, success and warning keep the quieter polite
        // channel the old split regions provided.
        role={isError ? 'alert' : 'status'}
        aria-live={isError ? 'assertive' : 'polite'}
        aria-atomic="true"
        data-testid="toast-content"
        className="pe-6"
      >
        <HeroToast.Title className="text-sn-13 leading-tight font-semibold">
          {title}
        </HeroToast.Title>
        <HeroToast.Description
          ref={messageRef}
          data-testid="toast-message"
          tabIndex={isMessageOverflowing ? 0 : undefined}
          className={cn(
            'text-sn-12 text-muted focus-visible:ring-focus rounded-sm leading-relaxed break-words focus-visible:ring-2 focus-visible:outline-none',
            // Success confirmations stay a compact preview; diagnostics keep
            // their full text (links and paths) inside a capped scroll area so
            // an unusually long error cannot stretch the toast past the screen.
            toast.type === 'success'
              ? 'line-clamp-2'
              : 'custom-scrollbar max-h-24 overflow-y-auto overscroll-contain'
          )}
        >
          {renderToastMessage(message, handleOpenExternal, t('opens_in_new_tab'))}
        </HeroToast.Description>
        {toast.actionLabel && (
          <HeroToast.ActionButton
            variant="ghost"
            size="sm"
            onPress={handleAction}
            className="text-sn-11 text-accent focus-visible:ring-focus mt-1 h-auto justify-start self-start rounded-sm px-0 underline underline-offset-2 hover:bg-transparent hover:opacity-80 focus-visible:ring-2 focus-visible:outline-none"
          >
            {t(toast.actionLabel)}
          </HeroToast.ActionButton>
        )}
      </HeroToast.Content>

      <HeroToast.CloseButton
        aria-label={t('close_notification')}
        onPress={handleClose}
        className="end-1 top-1"
      />
    </>
  )
})

export default ToastItem
ToastItem.displayName = 'ToastItem'
