import { ipcRenderer } from 'electron'

import { IPC_CHANNELS } from '../../shared/constants/ipcChannels.js'
import { encodeIpcErrorForBridge, failure, type IpcResult } from '../../shared/lib/typedIpc.js'
import type {
  IpcEventChannel,
  IpcEventMap,
  IpcInvokeChannel,
  IpcInvokeRequestMap
} from '../../shared/types/ipcContract.js'

const MAX_IPC_ARG_SIZE = 1024 * 512
// SAVE_APP_SETTINGS values and AI_VIEW_EXECUTE_SCRIPT scripts are capped in
// main at 512 KiB UTF-16 characters (1 MiB of bytes). Leave room for the
// wrapper fields; main still re-validates the exact per-field limits.
const MAX_LONG_TEXT_IPC_ARG_SIZE = 2 * 1024 * 1024
// 100 MB UTF-16 budget matches main's 50M-char data-URL caps for bare strings
// (COPY_IMAGE) and object payloads (AI_VIEW_CDP_SET_IMAGE) consistently.
const MAX_IMAGE_IPC_ARG_SIZE = 100 * 1024 * 1024

// Channels that legitimately carry image data URLs (and, for the CDP text
// channel, a long prompt). The main process re-checks every limit.
const LARGE_PAYLOAD_CHANNELS: ReadonlySet<string> = new Set([
  IPC_CHANNELS.COPY_IMAGE,
  IPC_CHANNELS.AI_VIEW_CDP_INSERT_TEXT,
  IPC_CHANNELS.AI_VIEW_CDP_SET_IMAGE
])

const LONG_TEXT_CHANNELS: ReadonlySet<string> = new Set([
  IPC_CHANNELS.SAVE_APP_SETTINGS,
  IPC_CHANNELS.AI_VIEW_EXECUTE_SCRIPT
])

function estimatePayloadSize(value: unknown, seen: WeakSet<object>): number | null {
  if (value === null || value === undefined) return 4
  if (typeof value === 'string') return value.length * 2
  if (typeof value === 'number' || typeof value === 'boolean') return 8
  if (typeof value === 'bigint') return 16
  if (typeof value !== 'object') return null
  if (value instanceof ArrayBuffer) return value.byteLength
  if (ArrayBuffer.isView(value)) return value.byteLength
  if (seen.has(value)) return null
  seen.add(value)
  try {
    let total = 2
    if (Array.isArray(value)) {
      for (const item of value) {
        const itemSize = estimatePayloadSize(item, seen)
        if (itemSize === null) return null
        total += itemSize + 2
      }
      return total
    }
    if (value instanceof Map) {
      for (const [key, entryValue] of value) {
        const keySize = estimatePayloadSize(key, seen)
        const valueSize = estimatePayloadSize(entryValue, seen)
        if (keySize === null || valueSize === null) return null
        total += keySize + valueSize + 4
      }
      return total
    }
    if (value instanceof Set) {
      for (const entryValue of value) {
        const valueSize = estimatePayloadSize(entryValue, seen)
        if (valueSize === null) return null
        total += valueSize + 2
      }
      return total
    }
    for (const [key, entryValue] of Object.entries(value)) {
      const valueSize = estimatePayloadSize(entryValue, seen)
      if (valueSize === null) return null
      total += key.length * 2 + valueSize + 4
    }
    return total
  } finally {
    seen.delete(value)
  }
}

function measurePayloadSize(
  channel: string,
  args: unknown[]
): { ok: true } | { ok: false; reason: string } {
  const maxLimit = LARGE_PAYLOAD_CHANNELS.has(channel)
    ? MAX_IMAGE_IPC_ARG_SIZE
    : LONG_TEXT_CHANNELS.has(channel)
      ? MAX_LONG_TEXT_IPC_ARG_SIZE
      : MAX_IPC_ARG_SIZE

  let totalSize = 0
  const seen = new WeakSet<object>()
  for (const arg of args) {
    const argSize = estimatePayloadSize(arg, seen)
    if (argSize === null) {
      return { ok: false, reason: 'Unserializable IPC payload' }
    }
    totalSize += argSize
    if (totalSize > maxLimit) {
      console.warn(
        `[Preload] IPC argument size exceeded (${totalSize} bytes > ${maxLimit} bytes) for channel "${channel}". Request rejected.`
      )
      return { ok: false, reason: 'Payload too large' }
    }
  }
  return { ok: true }
}

function safeInvoke(channel: string, ...args: unknown[]): Promise<unknown> {
  const check = measurePayloadSize(channel, args)
  if (!check.ok) {
    return Promise.resolve(failure('internal_error', check.reason))
  }
  return ipcRenderer.invoke(channel, ...args)
}

export function typedInvoke<C extends IpcInvokeChannel>(
  channel: C,
  ...args: IpcInvokeRequestMap[C]['args']
): Promise<IpcInvokeRequestMap[C]['result']> {
  return safeInvoke(channel, ...args) as Promise<IpcInvokeRequestMap[C]['result']>
}

export function typedSend<C extends IpcEventChannel>(
  channel: C,
  ...args: IpcEventMap[C]['args']
): void {
  const check = measurePayloadSize(channel, args)
  if (!check.ok) return
  ipcRenderer.send(channel, ...args)
}

export async function unwrapIpcResult<T>(promise: Promise<IpcResult<T>>): Promise<T> {
  const result = await promise
  if (!result || typeof result !== 'object' || typeof result.ok !== 'boolean') {
    throw new Error('Invalid IPC response')
  }
  if (!result.ok) {
    const errorInfo = (result as { error?: { message?: unknown; code?: unknown } }).error
    const message =
      typeof errorInfo?.message === 'string' ? errorInfo.message : 'IPC request failed'
    const code = typeof errorInfo?.code === 'string' ? errorInfo.code : 'internal_error'
    const error = new Error(encodeIpcErrorForBridge(code, message))
    // Kept for direct preload callers/tests; contextBridge drops this custom
    // property, which is why the same code is encoded in the message above.
    ;(error as unknown as Record<string, unknown>).code = code
    throw error
  }
  return result.data
}

export function onEvent<C extends IpcEventChannel>(
  channel: C,
  eventListener: (...args: IpcEventMap[C]['args']) => void
): () => void {
  const handleIpcInvoke = (_event: Electron.IpcRendererEvent, ...args: unknown[]) => {
    eventListener(...(args as IpcEventMap[C]['args']))
  }
  ipcRenderer.on(channel, handleIpcInvoke)
  return () => ipcRenderer.removeListener(channel, handleIpcInvoke)
}
