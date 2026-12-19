/**
 * Telling the renderer that the state of the sites changed.
 *
 * The module knows nothing about the sites themselves: whoever owns the state
 * registers a reader, and every notification asks it for the fresh list. That
 * keeps the module free of the service and of the bridge — the bridge calls
 * it after an import, and a module the bridge may import must not import the
 * bridge back.
 */

import type { BrowserWindow } from 'electron'

import type { SiteSessionListResult } from '../../../shared/types/siteSession.js'
import { APP_CONFIG } from '../../app/constants.js'
import { Logger } from '../../core/logger.js'

/** Reads the current state of the sites. */
export type SiteSessionListReader = () => Promise<SiteSessionListResult>

/** Resolves the trusted main window that owns the renderer. */
export type SiteSessionMainWindowReader = () => BrowserWindow | null

let listReader: SiteSessionListReader | null = null
let mainWindowReader: SiteSessionMainWindowReader | null = null
/**
 * Monotonic sequence of broadcast starts.
 *
 * A read that was overtaken by a newer broadcast must not deliver its stale
 * list after the newer one: only the newest started read is sent.
 */
let broadcastSequence = 0

/** Registers how the broadcast finds the trusted main window. */
export function setSiteSessionMainWindowReader(reader: SiteSessionMainWindowReader): void {
  mainWindowReader = reader
}

/**
 * Registers the reader that builds the fresh list.
 *
 * There is one reader: the module that owns the state of the sites is the
 * only one that can build the list.
 */
export function setSiteSessionListReader(reader: SiteSessionListReader): void {
  listReader = reader
}

/**
 * Sends the fresh list to the trusted main window.
 *
 * The list is built again instead of being patched: the state of a site can
 * have changed in more than one way — the switch, the last import or the
 * session the app holds — and the renderer should not have to know which.
 *
 * A list that cannot be built is not sent: the row then keeps the state it
 * had, and the next change sends a fresh one again.
 */
export async function broadcastSiteSessionsChanged(): Promise<void> {
  if (!listReader) return

  const sequence = ++broadcastSequence
  try {
    const result = await listReader()
    if (sequence !== broadcastSequence) return
    const win = mainWindowReader?.() ?? null
    if (!win || win.isDestroyed() || win.webContents.isDestroyed()) return
    win.webContents.send(APP_CONFIG.IPC_CHANNELS.SITE_SESSION_CHANGED, result)
  } catch (error) {
    Logger.warn('[SiteSession] The changed list could not be sent:', error)
  }
}
