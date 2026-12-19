/**
 * The system IPC surface that is not cache, clipboard or logging: opening an
 * external URL.
 *
 * The heavier domains register from their own modules; this file owns the
 * ordering and the once-per-process guard that keeps a hot reload from
 * double-registering a channel.
 */
import { ipcMain, shell } from 'electron'

import { success } from '../../../shared/lib/typedIpc.js'
import { APP_CONFIG } from '../../app/constants.js'
import { registerIpcHandler } from '../../core/typedIpcMain.js'
import { hasTrustedIpcSender } from '../ipcSecurity.js'
import { Logger, pushToLoggerBuffer, redactSensitive } from '../logger.js'
import { registerCacheHandlers } from './cacheHandlers.js'
import { registerClipboardHandlers } from './clipboardHandlers.js'
import { resolveExternalLink } from './externalLinkPolicy.js'

const { IPC_CHANNELS } = APP_CONFIG
const LOG_LEVELS = new Set(['trace', 'debug', 'info', 'warn', 'error'])
const MAX_LOGGER_MESSAGE_CHARS = 8_192
const MAX_LOGGER_TIMESTAMP_CHARS = 64

let isHandlersRegistered = false

export function registerSystemHandlers() {
  if (isHandlersRegistered) return
  isHandlersRegistered = true

  registerIpcHandler(
    IPC_CHANNELS.OPEN_EXTERNAL,
    async (_event, url: string) => {
      const decision = resolveExternalLink(url)
      if (!decision.allowed) {
        if (decision.reason === 'unparsable') {
          Logger.error('[IPC] External link error:', decision.parseError)
        }
        return success(false)
      }

      try {
        await shell.openExternal(decision.url)
        return success(true)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        Logger.error(`[IPC] External link error:`, message)
        return success(false)
      }
    },
    hasTrustedIpcSender,
    success(false)
  )

  registerCacheHandlers()

  // Logger forwarding from renderer (trusted-sender only)
  ipcMain.on(IPC_CHANNELS.LOGGER_LOG, (event, payload: unknown) => {
    if (!hasTrustedIpcSender(event)) return
    try {
      if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) return
      const { level, message, timestamp } = payload as Record<string, unknown>
      if (typeof level !== 'string' || !LOG_LEVELS.has(level)) return
      if (typeof message !== 'string') return
      if (timestamp !== undefined && typeof timestamp !== 'string') return
      if (timestamp !== undefined && timestamp.length > MAX_LOGGER_TIMESTAMP_CHARS) return
      const safeMessage = redactSensitive(message).slice(0, MAX_LOGGER_MESSAGE_CHARS)
      pushToLoggerBuffer(
        level as 'trace' | 'debug' | 'info' | 'warn' | 'error',
        safeMessage,
        timestamp
      )
    } catch {
      // A malformed log entry must never reach the app's uncaught-exception
      // handler or poison the shared buffer with a non-string level.
    }
  })

  registerClipboardHandlers()
}
