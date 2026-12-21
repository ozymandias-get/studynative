import { ipcMain } from 'electron'

import { IPC_CHANNELS } from '../../../shared/constants/ipcChannels.js'
import { hasTrustedIpcSender, hasTrustedWebContentsSender } from '../../core/ipcSecurity.js'
import { Logger } from '../../core/logger.js'
import {
  forwardToastOverlayIntent,
  forwardToastOverlayInteraction,
  getToastOverlayWebContents,
  markToastOverlayReady,
  requestToastOverlayState,
  resizeToastOverlay,
  syncToastOverlayState
} from './toastOverlayView.js'

/**
 * The overlay is a second renderer, but not a second main renderer.
 *
 * `hasTrustedIpcSender` deliberately accepts only the main window's
 * `webContents`; the overlay therefore needs its own identity check. Both the
 * object identity and the current page URL are verified, so a navigation to a
 * remote origin (even inside the overlay's own process) cannot keep using the
 * privileged channel.
 */
function hasTrustedToastOverlaySender(event: {
  sender: Electron.WebContents
  senderFrame: Electron.WebFrameMain | null
}): boolean {
  return hasTrustedWebContentsSender(event, getToastOverlayWebContents(), '[ToastOverlay]')
}

let isHandlersRegistered = false

export function registerToastOverlayHandlers(): void {
  if (isHandlersRegistered) return
  isHandlersRegistered = true

  ipcMain.on(IPC_CHANNELS.TOAST_OVERLAY_SYNC, (event, state: unknown) => {
    if (!hasTrustedIpcSender(event)) return
    syncToastOverlayState(state)
  })

  ipcMain.on(IPC_CHANNELS.TOAST_OVERLAY_RESIZE, (event, height: unknown) => {
    if (!hasTrustedToastOverlaySender(event)) return
    resizeToastOverlay(height)
  })

  ipcMain.on(IPC_CHANNELS.TOAST_OVERLAY_INTERACTION, (event, paused: unknown) => {
    if (!hasTrustedToastOverlaySender(event)) return
    if (typeof paused !== 'boolean') {
      Logger.warn('[ToastOverlay] Ignored a non-boolean interaction payload')
      return
    }
    forwardToastOverlayInteraction(paused)
  })

  ipcMain.on(IPC_CHANNELS.TOAST_OVERLAY_INTENT, (event, intent: unknown) => {
    if (!hasTrustedToastOverlaySender(event)) return
    forwardToastOverlayIntent(intent)
  })

  ipcMain.on(IPC_CHANNELS.TOAST_OVERLAY_REQUEST_STATE, (event) => {
    if (!hasTrustedToastOverlaySender(event)) return
    requestToastOverlayState()
  })

  ipcMain.on(IPC_CHANNELS.TOAST_OVERLAY_READY, (event, ready: unknown) => {
    if (!hasTrustedToastOverlaySender(event)) return
    if (ready === true) markToastOverlayReady()
  })
}
