export type IpcErrorCode =
  | 'invalid_input'
  | 'not_found'
  | 'already_exists'
  | 'unauthorized'
  | 'rate_limited'
  | 'internal_error'
  | 'cancelled'

type IpcError = {
  code: IpcErrorCode
  message: string
  details?: Record<string, unknown>
}

export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: IpcError }

// contextBridge copies only a standard Error's message and stack; custom
// properties such as `code` are dropped. Carry the code inside the message so
// the renderer seam can restore it without exposing a generic IPC channel.
const IPC_BRIDGE_ERROR_PATTERN = /\[IPC:([a-z][a-z0-9_]*)\] ?/

export function encodeIpcErrorForBridge(code: string, message: string): string {
  return `[IPC:${code}] ${message}`
}

export function restoreIpcBridgeError(error: unknown): unknown {
  if (!(error instanceof Error)) return error
  const match = IPC_BRIDGE_ERROR_PATTERN.exec(error.message)
  if (!match) return error

  const restored = new Error(error.message.slice(match.index + match[0].length))
  restored.name = error.name
  ;(restored as unknown as Record<string, unknown>).code = match[1]
  return restored
}

export function success<T>(payload: T): IpcResult<T> {
  return { ok: true, data: payload }
}

export function failure(
  code: IpcErrorCode,
  message: string,
  details?: Record<string, unknown>
): IpcResult<never> {
  return { ok: false, error: { code, message, details } }
}
