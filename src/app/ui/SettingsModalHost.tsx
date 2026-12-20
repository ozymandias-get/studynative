import { trapTabFocusInContainer, useNativeViewOcclusion } from '@shared/hooks'
import { InlineSpinner } from '@shared/ui/components/primitives'

import { lazy, Suspense, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

const SettingsModal = lazy(() =>
  import('@features/settings').then((module) => ({ default: module.SettingsModal }))
)

interface SettingsModalHostProps {
  isOpen: boolean
  onClose: () => void
  initialTab?: string
}

/** Full-screen lazy-loading fallback — panel-level loading uses `InlineSpinner` at `xl` size. */
function SettingsModalFallback({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const fallbackRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const node = fallbackRef.current
    node?.focus({ preventScroll: true })

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onClose()
        return
      }
      if (event.key === 'Tab') {
        trapTabFocusInContainer(event, node)
        if (!event.defaultPrevented) {
          event.preventDefault()
          node?.focus({ preventScroll: true })
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown, true)
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true)
      if (previous?.isConnected) previous.focus({ preventScroll: true })
    }
  }, [onClose])

  return (
    <div
      ref={fallbackRef}
      role="status"
      tabIndex={-1}
      aria-busy="true"
      aria-live="polite"
      aria-atomic="true"
      className="z-modal fixed inset-0 flex items-center justify-center bg-[var(--backdrop)] p-4 outline-none"
    >
      <div className="flex flex-col items-center gap-3">
        <InlineSpinner size="xl" className="border-border border-t-primary" aria-hidden />
        <span className="text-sn-12 text-muted tracking-sn-caps font-medium uppercase">
          {t('loading')}
        </span>
      </div>
    </div>
  )
}

/**
 * Single app-level owner of the settings dialog.
 *
 * The workspace and the focus overlay both host an AI tab strip, so the modal
 * cannot live under either surface. Keeping one portal at `App` level means the
 * AI Home, the tab strip and any future caller share the same instance, and the
 * dialog keeps its existing `document.body` portal and native-view occlusion
 * contract.
 */
function SettingsModalHost({ isOpen, onClose, initialTab }: SettingsModalHostProps) {
  // The host owns native occlusion for the whole open period, so the lazy
  // fallback and the loaded dialog share one uninterrupted cover. This is a
  // full-window occluder, not a dialog: it does not touch body scroll lock.
  useNativeViewOcclusion(isOpen, 'all')

  if (!isOpen) return null

  return createPortal(
    <Suspense fallback={<SettingsModalFallback onClose={onClose} />}>
      <SettingsModal isOpen={isOpen} onClose={onClose} initialTab={initialTab} />
    </Suspense>,
    document.body
  )
}

export default SettingsModalHost
