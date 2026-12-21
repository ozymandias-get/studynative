import crypto from 'crypto'
import type { IncomingMessage, ServerResponse } from 'http'

import type { StudyNativeEnvironment } from '../../../shared/constants/extensionRelease.js'
import { Logger } from '../../core/logger.js'

/**
 * The narrow manager surface signature verification needs.
 *
 * The pairing code is the HMAC signing secret. Callers never log or return it;
 * this only lets the bridge read it without reaching into private fields.
 */
export interface SharedSecretProvider {
  getPairingCode(): string
}

/**
 * The typed manager surface shared by the bridge routes and request context.
 *
 * Extended members stay optional so small test doubles can provide only the
 * callbacks the route under test needs; production uses NativeMessagingManager.
 */
export interface BridgeRequestManager extends SharedSecretProvider {
  environment?: StudyNativeEnvironment
  expectedExtensionOrigin?: string | null
  instanceId?: string
  isProfileRevoked?: (profileId?: string) => boolean
  hasProfile?: (profileId: string) => boolean
  isSelectionChanging?: () => boolean
  markExtensionSeen?: (profileId?: string) => void
  markExtensionPaired?: (profileId?: string) => void | Promise<void>
  recordExtensionProtocolVersion?: (profileId: string | undefined, version: number) => void
  issueRepairChallenge?: (profileId: string) => string | null
  getSelectedProfileId?: () => string | null
  getSelectionVersion?: () => number
  getProfileNumber?: (profileId: string) => number | null
  getProfileCustomName?: (profileId: string) => string | null
  renameProfile?: (
    profileId: string,
    name: string | null
  ) => Promise<'ok' | 'unknown_profile' | 'write_failed'>
  repairProfile?: (
    profileId: string,
    challenge: string
  ) => Promise<{ success: true; profileNumber: number } | { success: false; error: string }>
}

export interface BoundedHttpBodyOptions {
  maxBodySize: number
  maxReadSize?: number
  timeoutMs: number
  /** Writes the refusal when a chunk crosses the read budget. */
  onReadOverflow?: (req: IncomingMessage, res: ServerResponse) => void
  /** Destroy the request after the refusal response has flushed. */
  destroyAfterOverflow?: boolean
  /** Destroy the request socket immediately on timeout instead of after flush. */
  destroyOnTimeoutImmediately?: boolean
}

export type BoundedHttpBodyResult =
  { body: string } | { tooLarge: true } | { aborted: true } | { timedOut: true }

/**
 * Reads one bounded HTTP body while keeping listener and timer cleanup in one
 * place. Callers decide the limits and the overflow refusal style.
 */
export function readBoundedHttpBody(
  req: IncomingMessage,
  res: ServerResponse,
  options: BoundedHttpBodyOptions
): Promise<BoundedHttpBodyResult> {
  const maxReadSize =
    typeof options.maxReadSize === 'number' ? options.maxReadSize : options.maxBodySize
  return new Promise((resolve) => {
    const chunks: Buffer[] = []
    let size = 0
    let isSettled = false
    let timer: ReturnType<typeof setTimeout> | null = null

    const cleanup = () => {
      if (timer) {
        clearTimeout(timer)
        timer = null
      }
      try {
        const removeListener =
          typeof req.off === 'function'
            ? req.off.bind(req)
            : typeof (
                  req as unknown as {
                    removeListener?: (event: string, fn: (...args: unknown[]) => void) => void
                  }
                ).removeListener === 'function'
              ? (
                  req as unknown as {
                    removeListener: (event: string, fn: (...args: unknown[]) => void) => void
                  }
                ).removeListener.bind(req)
              : null
        if (removeListener) {
          removeListener('data', onData as (...args: unknown[]) => void)
          removeListener('aborted', onAborted)
          removeListener('error', onError)
          removeListener('end', onEnd)
        }
      } catch {
        // A minimal request double may not implement listener removal.
      }
    }

    const destroyRequest = () => {
      try {
        req.destroy?.()
      } catch {
        // The peer may already have closed the socket.
      }
    }

    const destroyAfterResponse = () => {
      try {
        if (res && typeof res.once === 'function' && res.writableFinished === false) {
          res.once('finish', destroyRequest)
        } else {
          destroyRequest()
        }
      } catch {
        destroyRequest()
      }
    }

    const finish = (value: BoundedHttpBodyResult, after?: () => void) => {
      if (isSettled) return
      isSettled = true
      cleanup()
      if (after) after()
      resolve(value)
    }

    const onData = (chunk: Buffer) => {
      if (isSettled) return
      if (chunk.length > maxReadSize - size) {
        if (options.onReadOverflow) options.onReadOverflow(req, res)
        else sendJson(res, 413, { error: 'packet_too_large' })
        finish({ tooLarge: true }, options.destroyAfterOverflow ? destroyAfterResponse : undefined)
        return
      }
      const remaining = Math.max(0, options.maxBodySize - size)
      if (remaining > 0) {
        chunks.push(remaining >= chunk.length ? chunk : Buffer.from(chunk.subarray(0, remaining)))
      }
      size += chunk.length
    }
    const onAborted = () => finish({ aborted: true })
    const onError = () => finish({ aborted: true })
    const onEnd = () => {
      if (isSettled) return
      if (size > options.maxBodySize) {
        sendJson(res, 413, { error: 'packet_too_large' })
        finish({ tooLarge: true })
        return
      }
      finish({ body: Buffer.concat(chunks).toString('utf8') })
    }

    req.on('data', onData)
    req.on('aborted', onAborted)
    req.on('error', onError)
    req.on('end', onEnd)

    timer = setTimeout(() => {
      if (isSettled) return
      try {
        sendJson(res, 408, { error: 'request_timeout' })
      } catch {
        // Response may already be closed.
      }
      if (options.destroyOnTimeoutImmediately) {
        destroyRequest()
        finish({ timedOut: true })
      } else {
        finish({ timedOut: true }, destroyAfterResponse)
      }
    }, options.timeoutMs)
    if (timer && typeof (timer as { unref?: () => void }).unref === 'function') {
      ;(timer as { unref: () => void }).unref()
    }
  })
}

/**
 * Small HTTP/signature primitives shared by the native-messaging bridge and the
 * selector routes. Kept free of Electron imports so a route module can use them
 * without pulling the app environment into its tests.
 */
export function sendJson(res: ServerResponse, status: number, body: unknown): void {
  // A request is answered at most once: an early 413, a timeout and a late
  // exception all race, and writing twice would corrupt the response stream.
  if (res.headersSent || res.writableEnded) return
  res.writeHead(status, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(body))
}

/** Whether a signature digest matches the value the extension sent. */
export function doesSignatureMatch(expected: string, signature: string | undefined): boolean {
  if (!signature || !/^[0-9a-f]{64}$/i.test(signature)) return false
  const expectedBytes = Buffer.from(expected.toLowerCase(), 'utf8')
  const signatureBytes = Buffer.from(signature.toLowerCase(), 'utf8')
  if (expectedBytes.length !== signatureBytes.length) return false
  return crypto.timingSafeEqual(expectedBytes, signatureBytes)
}

/** Whether a signature matches the payload it is supposed to cover. */
function isValidSignature(
  payload: string,
  signature: string | undefined,
  secret: unknown
): boolean {
  if (typeof secret !== 'string' || secret.length === 0) return false
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex')
  return doesSignatureMatch(expected, signature)
}

/**
 * Verifies the request signature or answers 401.
 *
 * Every signed bridge route reads the same header and refuses with the same
 * status; keeping that in one place means a route cannot forget the header or
 * answer with a different body. `logMessage` names the route in the warning.
 */
function requireValidSignature(
  req: IncomingMessage,
  res: ServerResponse,
  secret: unknown,
  payload: string,
  logMessage: string
): boolean {
  const header = req.headers['x-hmac-signature']
  // Node types allow a repeated header as string[]; fail closed instead of
  // treating an array like a single signature.
  const signature = typeof header === 'string' ? header : undefined
  if (isValidSignature(payload, signature, secret)) return true
  Logger.warn(logMessage)
  sendJson(res, 401, { error: 'Invalid signature' })
  return false
}

/**
 * Verifies the request signature against the bridge manager's pairing secret.
 *
 * The secret is read through the manager's narrow public provider surface, so
 * no route reaches into private fields just to sign a payload. The refusal is
 * the one {@link requireValidSignature} writes.
 */
export function requireManagerSignature(
  req: IncomingMessage,
  res: ServerResponse,
  manager: SharedSecretProvider,
  payload: string,
  logMessage: string
): boolean {
  const secret = manager.getPairingCode()
  return requireValidSignature(req, res, secret, payload, logMessage)
}
