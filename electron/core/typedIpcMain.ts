import { ipcMain, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'

import { failure } from '../../shared/lib/typedIpc.js'
import type { IpcInvokeChannel, IpcInvokeRequestMap } from '../../shared/types/ipcContract.js'
import { Logger } from './logger.js'

type HandlerFn<C extends IpcInvokeChannel> = (
  event: IpcMainInvokeEvent,
  ...args: IpcInvokeRequestMap[C]['args']
) => IpcInvokeRequestMap[C]['result'] | Promise<IpcInvokeRequestMap[C]['result']>

const registeredChannels = new Set<IpcInvokeChannel>()
const registeredListeners = new Set<string>()

function toErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message || err.name
  // Do not serialize arbitrary thrown values over IPC: plain objects may carry
  // internal fields or sensitive data that the renderer must not see.
  return 'Unknown error'
}

/** Registers a fire-and-forget `ipcMain.on` listener once per process. */
export function registerIpcListener(
  channel: string,
  listener: (event: IpcMainEvent, payload?: unknown) => void
): void {
  if (registeredListeners.has(channel)) {
    Logger.warn(`[typedIpcMain] IPC listener already registered for "${channel}"`)
    return
  }
  registeredListeners.add(channel)
  ipcMain.on(channel, listener)
}

export function registerIpcHandler<C extends IpcInvokeChannel>(
  channel: C,
  handler: HandlerFn<C>,
  trustedCheck?: (event: IpcMainInvokeEvent) => boolean,
  untrustedFallback?: IpcInvokeRequestMap[C]['result']
): void {
  // One idempotent registration contract for every IPC module: a hot reload or
  // repeated registration must never hit Electron's duplicate-handler error.
  if (registeredChannels.has(channel)) {
    Logger.warn(`[typedIpcMain] IPC handler already registered for "${channel}"`)
    return
  }
  registeredChannels.add(channel)

  ipcMain.handle(channel, async (event, ...rawArgs: unknown[]) => {
    try {
      if (trustedCheck && !trustedCheck(event)) {
        return untrustedFallback ?? failure('unauthorized', 'Not authorized')
      }
      return await handler(event, ...(rawArgs as IpcInvokeRequestMap[C]['args']))
    } catch (err: unknown) {
      // Never let a thrown value escape over the IPC bridge. Electron turns a
      // rejected ipcMain.handle into a lossy, non-standard serialized error
      // (or fails to clone it entirely), so the renderer gets an
      // UnhandledPromiseRejection instead of a usable error and its loading
      // UI stays stuck. Return a structured, serializable IpcResult instead;
      // the full original error (incl. stack) is logged here in main.
      Logger.error(`[typedIpcMain] Unhandled error in IPC handler "${channel}"`, err)
      return failure('internal_error', toErrorMessage(err))
    }
  })
}
