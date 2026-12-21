import type { WebContents } from 'electron'

import { isAllowedMainFrameUrl } from '../app/window/security.js'
import { getMainWindow } from '../app/windowManager.js'
import { Logger } from './logger.js'

interface IpcSenderEvent {
  sender: WebContents
  senderFrame?: unknown
}

function senderFrameUrl(senderFrame: unknown): string {
  return typeof senderFrame === 'object' && senderFrame !== null && 'url' in senderFrame
    ? (senderFrame as { url: string }).url
    : 'unknown'
}

/**
 * Shared security core for every privileged IPC sender.
 *
 * Verifies that the event came from the expected `WebContents`, that the page
 * is still on a trusted local origin (an open redirect or XSS that navigated
 * the window to an attacker-controlled site must not keep privileged access),
 * that the target has a live main frame, and that the message came from that
 * main frame rather than an embedded subframe.
 */
export function hasTrustedWebContentsSender(
  event: IpcSenderEvent,
  targetWc: WebContents | null | undefined,
  logPrefix: string
): boolean {
  if (!targetWc || event.sender !== targetWc) {
    Logger.warn(`${logPrefix} Blocked untrusted sender`, {
      senderId: event.sender.id
    })
    return false
  }

  // SECURITY: Verify the current page URL is a trusted local origin.
  if (typeof event.sender.getURL !== 'function') {
    Logger.warn(`${logPrefix} Blocked sender from untrusted origin`, {
      url: ''
    })
    return false
  }
  const currentUrl = event.sender.getURL()
  if (!isAllowedMainFrameUrl(currentUrl)) {
    Logger.warn(`${logPrefix} Blocked sender from untrusted origin`, {
      url: currentUrl
    })
    return false
  }

  // Fail closed in production: a destroyed target or a missing main frame
  // cannot prove the sender is the main frame.
  if (
    (typeof targetWc.isDestroyed === 'function' && targetWc.isDestroyed()) ||
    !targetWc.mainFrame
  ) {
    Logger.warn(`${logPrefix} Blocked sender without a verifiable main frame`, {
      senderId: event.sender.id
    })
    return false
  }

  // SECURITY: Verify the IPC was sent from the main frame, not a subframe
  // (iframe or embedded child frame). A compromised embedded page could
  // otherwise send IPC messages that pass the WebContents check because guest
  // contents share the same host WebContents identity.
  if (!event.senderFrame || event.senderFrame !== targetWc.mainFrame) {
    Logger.warn(`${logPrefix} Blocked sender from subframe`, {
      senderId: event.sender.id,
      frameUrl: senderFrameUrl(event.senderFrame)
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
export function hasTrustedIpcSender(event: IpcSenderEvent): boolean {
  return hasTrustedWebContentsSender(event, getMainWindow()?.webContents, '[IPC]')
}
