import type { WebContents } from 'electron'

import { isAllowedMainFrameUrl } from '../app/window/security.js'
import { getMainWindow } from '../app/windowManager.js'
import { Logger } from './logger.js'

function isTrustedMainWindowSender(
  sender: WebContents,
  mainWindowWebContents: WebContents | undefined
): boolean {
  if (!mainWindowWebContents) return false
  if (sender !== mainWindowWebContents) return false

  // SECURITY: Verify the current page URL is a trusted local origin.
  // Without this check, an open redirect or XSS that navigates the main
  // window to an attacker-controlled site (e.g. https://evil.com) would
  // still pass the WebContents identity check above, granting the attacker
  // full access to privileged IPC handlers.
  //
  if (typeof sender.getURL !== 'function') return false
  const currentUrl = sender.getURL()
  if (!isAllowedMainFrameUrl(currentUrl)) {
    Logger.warn('[IPC] Blocked sender from untrusted origin', {
      url: currentUrl
    })
    return false
  }

  return true
}

/**
 * Validates that the IPC event originated from the trusted main window.
 *
 * Accepts both `IpcMainInvokeEvent` (from `ipcMain.handle`) and
 * `IpcMainEvent` (from `ipcMain.on`) because both share the
 * `sender: WebContents` property that this function actually needs.
 */
export function hasTrustedIpcSender(event: {
  sender: WebContents
  senderFrame?: unknown
}): boolean {
  const mainWc = getMainWindow()?.webContents
  if (!isTrustedMainWindowSender(event.sender, mainWc)) {
    Logger.warn('[IPC] Blocked untrusted sender', {
      senderId: event.sender.id
    })
    return false
  }

  // SECURITY: Verify the IPC was sent from the main frame, not a subframe
  // (iframe or embedded child frame).  A compromised embedded page
  // could otherwise send IPC messages that pass the WebContents check because
  // guest contents share the same host WebContents identity.
  //
  // Fail closed in production: a missing senderFrame cannot be proven to be
  // the main frame, so it must be rejected just like a subframe sender.
  if (!mainWc || mainWc.isDestroyed() || !mainWc.mainFrame) {
    Logger.warn('[IPC] Blocked sender without a verifiable main frame', {
      senderId: event.sender.id
    })
    return false
  }
  if (!event.senderFrame || event.senderFrame !== mainWc.mainFrame) {
    const frameUrl =
      typeof event.senderFrame === 'object' &&
      event.senderFrame !== null &&
      'url' in event.senderFrame
        ? (event.senderFrame as { url: string }).url
        : 'unknown'
    Logger.warn('[IPC] Blocked sender from subframe', {
      senderId: event.sender.id,
      frameUrl
    })
    return false
  }

  return true
}
