import { writeClipboardText } from '@shared/lib/clipboard'
import { Logger } from '@shared/lib/logger'
import { AppIcon } from '@ui/components/Icons'

import {
  Alert02Icon,
  ArrowRight01Icon,
  Copy01Icon,
  RefreshIcon,
  Tick02Icon
} from '@hugeicons/core-free-icons'
import i18next from 'i18next'
import { Component, type ErrorInfo, type ReactNode } from 'react'

import { Button } from './primitives/button'
import { Kbd } from './primitives/tooltip'

/** Catches subtree render errors and shows a recovery UI. */
interface ErrorBoundaryProps {
  children: ReactNode
  fallback?: (error: Error, retry: () => void) => ReactNode
  title?: string
  /**
   * Called *before* the default page reload when the user clicks the
   * "Tekrar Dene" button. Useful for clearing app state, resetting
   * caches, or notifying the host (e.g. Electron main process).
   *
   * When a custom `fallback` is provided, this callback is not invoked —
   * the fallback decides what "retry" means.
   */
  onReset?: () => void
  onError?: (error: Error, errorInfo: ErrorInfo) => void
  /**
   * Full-window reload after a successful soft retry. Only the root boundary
   * opts in; panel boundaries re-render their subtree so one broken panel does
   * not wipe the other open tabs and unsent drafts.
   */
  reloadOnRetry?: boolean
}

interface ErrorBoundaryState {
  hasError: boolean
  error: Error | null
  errorInfo: ErrorInfo | null
  copyStatus: 'idle' | 'copied' | 'error'
}

const translate = (key: string, params?: Record<string, string>) =>
  params ? i18next.t(key, params) : i18next.t(key)

/**
 * The recovery action for the default "Tekrar Dene" button.
 *
 * We treat the retry as a hard page reload — equivalent to the user
 * a hard reload - because the most common cause of an error boundary
 * tripping during development is a stale module bundle after HMR or a
 * one-off state inconsistency that survives a soft reset. A clean reload
 * resolves both cases deterministically.
 *
 * The reload is a single line so it stays cheap to override in tests
 * (see `ErrorBoundary.test.tsx`, which stubs `window.location.reload`).
 */
const performHardReload = (): void => {
  if (typeof window !== 'undefined' && typeof window.location.reload === 'function') {
    window.location.reload()
  }
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props)
    this.state = { hasError: false, error: null, errorInfo: null, copyStatus: 'idle' }
  }

  private copyFeedbackTimer: ReturnType<typeof setTimeout> | null = null

  componentWillUnmount() {
    if (this.copyFeedbackTimer) {
      clearTimeout(this.copyFeedbackTimer)
      this.copyFeedbackTimer = null
    }
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error, copyStatus: 'idle' as const }
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    Logger.error('[ErrorBoundary] Caught error:', error, errorInfo)
    this.setState({ errorInfo })
    if (this.props.onError) {
      this.props.onError(error, errorInfo)
    }
  }

  /**
   * Default retry handler — invoked by the built-in "Try Again" button.
   *
   * Notifies the host, clears the error state so the subtree can render again,
   * and only performs a hard page reload when the root boundary opted in.
   */
  handleRetry = () => {
    if (this.props.onReset) {
      try {
        this.props.onReset()
      } catch (resetError) {
        Logger.error('[ErrorBoundary] onReset threw:', resetError)
      }
    }
    this.setState({ hasError: false, error: null, errorInfo: null, copyStatus: 'idle' })
    if (this.props.reloadOnRetry) performHardReload()
  }

  handleCopyDetails = async () => {
    const { error, errorInfo } = this.state

    const lines = [
      `${translate('error_boundary_title')}: ${this.props.title ?? ''}`.trim(),
      '',
      `Message: ${error?.message ?? '(none)'}`,
      '',
      `Stack: ${error?.stack ?? '(none)'}`,
      '',
      `Component stack:\n${errorInfo?.componentStack ?? '(none)'}`
    ]

    if (this.copyFeedbackTimer) clearTimeout(this.copyFeedbackTimer)
    try {
      const didCopy = await writeClipboardText(lines.join('\n'))
      if (!didCopy) Logger.warn('[ErrorBoundary] Clipboard copy failed')
      this.setState({ copyStatus: didCopy ? 'copied' : 'error' })
    } catch (copyError) {
      Logger.warn('[ErrorBoundary] Clipboard copy failed:', copyError)
      this.setState({ copyStatus: 'error' })
    }
    this.copyFeedbackTimer = setTimeout(() => {
      this.copyFeedbackTimer = null
      this.setState({ copyStatus: 'idle' })
    }, 2400)
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback && this.state.error) {
        return this.props.fallback(this.state.error, this.handleRetry)
      }

      return (
        <ErrorPanel
          error={this.state.error}
          componentStack={this.state.errorInfo?.componentStack ?? null}
          title={this.props.title}
          copyStatus={this.state.copyStatus}
          onRetry={this.handleRetry}
          onCopy={this.handleCopyDetails}
        />
      )
    }

    return this.props.children
  }
}

export default ErrorBoundary

/* ── Default error panel ─────────────────────────────────────────────── */

interface ErrorPanelProps {
  error: Error | null
  componentStack: string | null
  title?: string
  copyStatus: 'idle' | 'copied' | 'error'
  onRetry: () => void
  onCopy: () => void
}

function getPlatformShortcutHint(): string {
  const platform =
    typeof navigator !== 'undefined'
      ? `${navigator.platform ?? ''} ${navigator.userAgent ?? ''}`
      : ''
  if (/mac|iphone|ipad|ipod/i.test(platform)) return '\u00A0⌘\u00A0+\u00A0R\u00A0'
  return '\u00A0Ctrl\u00A0+\u00A0R\u00A0'
}

function ErrorPanel({
  error,
  componentStack,
  title,
  copyStatus,
  onRetry,
  onCopy
}: ErrorPanelProps) {
  const shortcutHint = translate('error_boundary_kbd_hint', { kbd: '__KBD__' })
  const [hintBefore, hintAfter = ''] = shortcutHint.split('__KBD__')
  const shortcutLabel = getPlatformShortcutHint().replaceAll('\u00A0', ' ').trim()

  return (
    <div className="aesthetic-error-boundary" data-testid="aesthetic-error-boundary">
      <div className="err-ambient" />
      <div className="err-grid" />

      <div className="err-shell">
        <span className="err-accent-line" aria-hidden="true" />

        <div className="err-markWrap" aria-hidden="true">
          <div className="err-markGlow" />
          <div className="err-mark">
            <AppIcon icon={Alert02Icon} size={28} />
          </div>
        </div>

        <div role="alert" aria-live="assertive">
          <h2 className="err-title">{title || translate('error_boundary_title')}</h2>

          {error?.message && (
            <p className="err-message" data-testid="error-boundary-message">
              {error.message}
            </p>
          )}
        </div>

        <p className="err-hint">
          {hintBefore}
          <Kbd size="xs">{shortcutLabel}</Kbd>
          {hintAfter}
        </p>

        <div className="err-actions">
          <Button
            type="button"
            variant="default"
            onClick={onRetry}
            data-testid="error-boundary-retry"
          >
            <AppIcon icon={RefreshIcon} size={16} />
            {translate('try_again')}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={onCopy}
            aria-live="polite"
            data-testid="error-boundary-copy"
            className={
              copyStatus === 'copied'
                ? 'border-success/30 text-success'
                : copyStatus === 'error'
                  ? 'border-danger/30 text-danger'
                  : undefined
            }
          >
            <AppIcon icon={copyStatus === 'copied' ? Tick02Icon : Copy01Icon} size={16} />
            {copyStatus === 'copied'
              ? translate('copied')
              : copyStatus === 'error'
                ? translate('error_clipboard_failed')
                : translate('error_boundary_copy')}
          </Button>
        </div>

        <details className="err-details">
          <summary>
            <AppIcon icon={ArrowRight01Icon} size={12} aria-hidden="true" className="err-chevron" />
            {translate('technical_details')}
          </summary>
          <pre className="err-stack" dir="ltr" data-testid="error-boundary-stack">
            {componentStack || translate('no_stack_trace')}
          </pre>
        </details>
      </div>
    </div>
  )
}
