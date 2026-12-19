import { Logger } from './logger'

/**
 * The renderer's clipboard write ladder.
 *
 * Electron's main-process write is preferred because it applies the same
 * sanitisation as every other copy in the app. The async Clipboard API is the
 * browser fallback, and `execCommand` is the last resort for insecure
 * contexts. Every branch returns a boolean instead of throwing so callers can
 * decide whether a failure deserves a toast.
 */
export async function writeClipboardText(text: string): Promise<boolean> {
  if (typeof window !== 'undefined') {
    const electronCopy = window.electronAPI?.copyTextToClipboard
    if (typeof electronCopy === 'function') {
      try {
        if (await electronCopy(text)) return true
      } catch (error) {
        Logger.warn('[Clipboard] Electron clipboard write failed; trying browser APIs:', error)
      }
    }
  }

  if (typeof navigator !== 'undefined' && typeof navigator.clipboard?.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch (error) {
      Logger.warn('[Clipboard] Browser clipboard write failed; trying execCommand:', error)
    }
  }

  if (typeof document === 'undefined') return false

  let textarea: HTMLTextAreaElement | null = null
  try {
    textarea = document.createElement('textarea')
    textarea.value = text
    textarea.setAttribute('readonly', '')
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    textarea.style.pointerEvents = 'none'
    document.body.appendChild(textarea)
    textarea.select()
    textarea.setSelectionRange(0, textarea.value.length)
    return document.execCommand('copy')
  } catch (error) {
    Logger.warn('[Clipboard] execCommand copy failed:', error)
    return false
  } finally {
    textarea?.remove()
  }
}
