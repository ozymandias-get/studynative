import { TextDecoder } from 'node:util'

import crypto from 'crypto'
import type { IncomingMessage, ServerResponse } from 'http'

import {
  isSelectorRequestId,
  SELECTOR_REQUEST_ID_HEADER
} from '../../../shared/constants/selectorTransfer.js'
import { Logger } from '../../core/logger.js'
import {
  PACKET_TOO_LARGE,
  parseSiteSessionPacket,
  recordOversizedSiteSessionPacket,
  type SiteSessionRound
} from '../web-session/siteSessionBridge.js'
import type { BridgeRequestManager } from './nativeMessagingBridgeIo.js'
import {
  doesSignatureMatch,
  markSignedProfileSeen,
  rejectRevokedProfile,
  type RequestProfile,
  sendJson
} from './nativeMessagingBridgeRequestContext.js'
import {
  beginCookieRequest,
  cookieBodyFingerprint,
  cookieRequestKey,
  lookupCookieReplay
} from './nativeMessagingCookieReplay.js'
import { MAX_COOKIE_BODY_SIZE, MAX_COOKIE_READ_SIZE } from './nativeMessagingTypes.js'

/**
 * The status a packet that does not fit into the bridge is answered with.
 *
 * The status tells the extension that the packet was too large: a broken
 * connection would look like a network that is down, and the extension would
 * push the same packet again and again.
 */
const PACKET_TOO_LARGE_STATUS = 413

/** How long a cookie body may take to arrive before the request is closed. */
const COOKIE_BODY_TIMEOUT_MS = 10_000

/** The target id and its HMAC the extension sends alongside every packet. */
const COOKIE_TARGET_ID_HEADER = 'x-studynative-target-id'
const COOKIE_TARGET_SIGNATURE_HEADER = 'x-studynative-target-signature'

/**
 * The site an early-rejected oversized request claims to belong to.
 *
 * The body signature cannot be checked once the upload is cut off, so only a
 * target id signed with the shared secret is trusted. The signed claim must
 * also match the top-level targetId in the retained body prefix.
 */
function readAuthenticatedOversizedTarget(
  req: IncomingMessage,
  manager: BridgeRequestManager,
  profileId: string,
  prefix: string
): string | null {
  const rawTargetId = req.headers[COOKIE_TARGET_ID_HEADER as never]
  const rawSignature = req.headers[COOKIE_TARGET_SIGNATURE_HEADER as never]
  const targetId = Array.isArray(rawTargetId) ? rawTargetId[0] : rawTargetId
  const signature = Array.isArray(rawSignature) ? rawSignature[0] : rawSignature
  if (typeof targetId !== 'string' || !targetId.trim()) return null
  if (typeof signature !== 'string' || !signature) return null
  const sharedSecret = manager.getPairingCode()
  if (typeof sharedSecret !== 'string' || sharedSecret.length === 0) return null
  const normalized = targetId.trim()
  const expected = crypto
    .createHmac('sha256', sharedSecret)
    .update(`${profileId}\n${normalized}`)
    .digest('hex')
  if (!doesSignatureMatch(expected, signature)) return null
  const prefixTarget = readTargetIdFromPrefix(prefix)
  return prefixTarget && prefixTarget === normalized ? normalized : null
}

/** Decodes a byte prefix without corrupting a multi-byte UTF-8 character at the cut. */
function decodeUtf8Prefix(buffer: Buffer): string {
  return new TextDecoder('utf-8').decode(buffer, { stream: true })
}

/**
 * The site a packet belongs to, read out of a body that is too large to import.
 *
 * The body is parsed as JSON instead of scanned with a regex: the field may
 * come after large cookie/storage values, and those values can themselves
 * contain text that looks like a targetId field.
 */
function readTargetId(body: string): string | null {
  try {
    const parsed: unknown = JSON.parse(body)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    const targetId = (parsed as { targetId?: unknown }).targetId
    return typeof targetId === 'string' && targetId ? targetId : null
  } catch {
    return null
  }
}

/**
 * The top-level targetId when only the start of a huge body was retained.
 *
 * The extension writes targetId as the first field of the packet. Anchoring
 * the match to the opening `{` keeps a decoy inside a cookie value from
 * matching; a body whose targetId is not in the retained prefix simply does
 * not record a site.
 */
function readTargetIdFromPrefix(prefix: string): string | null {
  const match = /^\s*\{\s*"targetId"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(prefix)
  if (!match) return null
  try {
    const decoded: unknown = JSON.parse(`"${match[1]}"`)
    return typeof decoded === 'string' && decoded ? decoded : null
  } catch {
    return null
  }
}

export function handleCookiePost(
  req: IncomingMessage,
  res: ServerResponse,
  manager: BridgeRequestManager,
  profile: RequestProfile,
  currentRound: (profileId: string) => Promise<SiteSessionRound>
): void {
  const profileId = profile.id
  if (!profileId) {
    sendJson(res, 400, { error: 'Missing profile id' })
    return
  }
  // Newer extensions always name each packet with a request id and sign it
  // together with the profile id and body. Legacy headerless requests keep the
  // old `${profileId}\n${body}` signature and therefore have no replay
  // protection; this transitional path stays for older installed extensions.
  const rawRequestId = req.headers[SELECTOR_REQUEST_ID_HEADER as never]
  let requestId: string | null = null
  if (rawRequestId !== undefined) {
    if (typeof rawRequestId !== 'string' || !isSelectorRequestId(rawRequestId)) {
      sendJson(res, 400, { error: 'invalid_request_id' })
      return
    }
    requestId = rawRequestId
  }
  const rawSignature = req.headers['x-hmac-signature' as never]
  const signatureValue = Array.isArray(rawSignature) ? rawSignature[0] : rawSignature
  const signature = typeof signatureValue === 'string' ? signatureValue.trim() : ''
  if (!signature) {
    Logger.warn('[NativeMessaging] Rejected cookie POST: missing HMAC signature')
    sendJson(res, 401, { error: 'Missing signature' })
    return
  }
  const sharedSecret = manager.getPairingCode()
  if (typeof sharedSecret !== 'string' || sharedSecret.length === 0) {
    Logger.error('[NativeMessaging] Refused cookie POST: bridge secret is unavailable')
    sendJson(res, 500, { error: 'Internal error' })
    return
  }

  let bodySize = 0
  let isOversized = false
  // A request is answered at most once: the early 413 and the `end` path can
  // both be reached when the body ends right at the read limit.
  let hasAnswered = false
  let timer: ReturnType<typeof setTimeout> | null = null
  const chunks: Buffer[] = []
  // The signature covers the profile id and the whole body, so it is hashed
  // while the body comes in: a body that does not fit is never kept in memory
  // as a whole, and it is still signed. Only the bytes up to
  // `MAX_COOKIE_READ_SIZE` are ever hashed, see `stopReading` below.
  const digest = crypto.createHmac('sha256', sharedSecret)
  if (requestId !== null) digest.update(`${profileId}\n${requestId}\n`)
  else digest.update(`${profileId}\n`)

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
        removeListener('error', onError as (...args: unknown[]) => void)
        removeListener('end', onEnd)
      }
    } catch {
      // A minimal request double may not implement listener removal.
    }
  }

  /**
   * Answers a body the bridge will never read to its end.
   *
   * The rest of the upload is not read, hashed or kept: a body that is already
   * past every byte the bridge accepts can only be answered with 413, so
   * digesting the remaining bytes would cost CPU without changing the answer.
   * The retained prefix is only used to read the extension's first top-level
   * targetId, and the site is recorded only when that id is covered by the
   * signed target header and the profile may still write.
   */
  const stopReading = (): void => {
    if (hasAnswered) return
    hasAnswered = true
    const prefix = decodeUtf8Prefix(Buffer.concat(chunks))
    const targetId = readAuthenticatedOversizedTarget(req, manager, profileId, prefix)
    chunks.length = 0
    cleanup()
    if (
      targetId &&
      manager.isProfileRevoked?.(profileId) !== true &&
      manager.getSelectedProfileId?.() === profileId &&
      manager.isSelectionChanging?.() !== true
    ) {
      void recordOversizedSiteSessionPacket(targetId).catch((error: unknown) => {
        Logger.warn('[NativeMessaging] The oversized cookie packet could not be recorded:', error)
      })
    }
    Logger.warn('[NativeMessaging] Dropped a cookie payload that is too large to read')
    if (!res.headersSent && !res.writableEnded) {
      res.writeHead(PACKET_TOO_LARGE_STATUS, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: PACKET_TOO_LARGE }), () => {
        // End the socket instead of destroying it: a destroy while the client is
        // still writing resets the connection, and a reset can lose the 413 that
        // tells the extension not to push this packet again. Ending it is a
        // graceful FIN, so the answer is read first.
        req.socket?.end()
      })
    }
  }

  const onData = (chunk: Buffer) => {
    // Once the answer is out nothing else is read from this body.
    if (hasAnswered) return
    // The chunk does not fit into what is left of the read budget: the body is
    // bigger than anything this bridge will ever look at, so it is answered
    // now. A single huge chunk is not hashed either, only the chunks before it
    // were.
    if (chunk.length > MAX_COOKIE_READ_SIZE - bodySize) {
      const remaining = Math.max(0, MAX_COOKIE_READ_SIZE - bodySize)
      if (remaining > 0) {
        chunks.push(remaining >= chunk.length ? chunk : Buffer.from(chunk.subarray(0, remaining)))
      }
      stopReading()
      return
    }
    // Keep bytes up to the read budget, not only the import budget: a body
    // that is slightly too large is still signed to its end and needs its full
    // JSON to read the top-level targetId safely.
    const remaining = Math.max(0, MAX_COOKIE_READ_SIZE - bodySize)
    if (remaining > 0) {
      // Copy instead of keeping a view: a view of a large chunk pins the whole
      // chunk even when only its first bytes are kept.
      chunks.push(remaining >= chunk.length ? chunk : Buffer.from(chunk.subarray(0, remaining)))
    }
    bodySize += chunk.length
    if (bodySize > MAX_COOKIE_BODY_SIZE) isOversized = true
    digest.update(chunk)
  }

  const onAborted = () => {
    hasAnswered = true
    chunks.length = 0
    cleanup()
  }

  // A client that hangs up mid-upload is not a failure of the bridge, and an
  // unhandled `error` on the request would be thrown as an uncaught exception.
  const onError = (error: Error) => {
    hasAnswered = true
    chunks.length = 0
    cleanup()
    Logger.warn(`[NativeMessaging] A cookie upload was cut off: ${error.message}`)
  }

  // The response can fail when the client is already gone. Log it and stop
  // reading the request so the failure does not go unnoticed.
  res.on('error', (error) => {
    Logger.warn(`[NativeMessaging] The cookie upload response failed: ${error.message}`)
    cleanup()
  })

  const onEnd = async () => {
    cleanup()
    if (hasAnswered) return
    let replay: ReturnType<typeof beginCookieRequest> | null = null
    let hasReplied = false
    const reply = (status: number, body: unknown, isDeterministic = true): void => {
      if (hasReplied) return
      hasReplied = true
      replay?.settle({ status, body }, isDeterministic)
      sendJson(res, status, body)
    }
    try {
      if (!doesSignatureMatch(digest.digest('hex'), signature)) {
        Logger.warn('[NativeMessaging] Rejected cookie POST: invalid HMAC signature')
        reply(401, { error: 'Invalid signature' })
        return
      }
      // A removed profile holds the same shared secret as every other one, so
      // its valid signature is not enough: the tombstone is checked before the
      // profile can register itself again.
      if (rejectRevokedProfile(manager, profile, res)) return
      // The signature covers the whole body, so the profile may be registered
      // only after this point.
      await markSignedProfileSeen(manager, req, profile)

      // Another profile may still have packets in flight when the user
      // switches the source. They carry a valid signature, but they are no
      // longer the session the user asked for.
      const selectedProfileId = manager.getSelectedProfileId?.() ?? null
      if (!selectedProfileId) {
        // No source has been committed. The first pairing writes it, and that
        // write may have failed; without it the app cannot tell this packet
        // from one of another Chrome profile. Refusing is the only safe answer:
        // the next request retries the selection write.
        Logger.warn('[NativeMessaging] Refused a packet while no profile is selected')
        reply(409, { error: 'selection_unavailable', retryable: true }, false)
        return
      }
      if (selectedProfileId !== profileId) {
        Logger.warn('[NativeMessaging] Refused a packet from a profile that is not selected')
        reply(403, { error: 'not_selected', retryable: false }, false)
        return
      }
      if (manager.isSelectionChanging?.()) {
        // The app is wiping the previous source's sessions. Accepting a packet
        // now would race the wipe, so the extension retries on its next poll.
        reply(409, { error: 'selection_changing', retryable: true }, false)
        return
      }

      const bodyBuffer = Buffer.concat(chunks)
      if (requestId !== null) {
        const key = cookieRequestKey(profileId, requestId)
        const hash = cookieBodyFingerprint(bodyBuffer)
        const lookup = lookupCookieReplay(key, hash, Date.now())
        if (lookup.state === 'conflict') {
          sendJson(res, 409, { error: 'request_id_reuse', retryable: false })
          return
        }
        if (lookup.state === 'in_flight') {
          // The first copy still owns the import; its answer is cached when it
          // finishes, so the extension's next retry gets that answer.
          sendJson(res, 409, { error: 'duplicate_request', retryable: true })
          return
        }
        if (lookup.state === 'answer') {
          sendJson(res, lookup.answer.status, lookup.answer.body)
          return
        }
        replay = beginCookieRequest(key, hash)
      }

      if (isOversized) {
        // The packet is bigger than the bridge reads, so it can never be
        // imported. The extension is told so instead of seeing a broken
        // connection: a broken connection looks like a network that is down,
        // and the extension would push the same packet again and again.
        Logger.warn('[NativeMessaging] Rejected an oversized cookie payload')
        const siteId = readTargetId(bodyBuffer.toString('utf8'))
        if (siteId) {
          await recordOversizedSiteSessionPacket(siteId)
        }
        reply(PACKET_TOO_LARGE_STATUS, { error: PACKET_TOO_LARGE })
        return
      }

      const body = bodyBuffer.toString('utf8')
      const packet = parseSiteSessionPacket(body)
      if (!packet) {
        Logger.warn('[NativeMessaging] Rejected cookie POST: malformed packet')
        reply(400, { error: 'Malformed packet' })
        return
      }

      const outcome = await (
        await currentRound(profileId)
      ).accept(packet, {
        // Re-checked under the site lock: a removal or switch that begins after
        // the checks above but before the import has to win.
        isSourceStillAuthorized: () =>
          manager.isProfileRevoked?.(profileId) !== true &&
          manager.getSelectedProfileId?.() === profileId &&
          manager.isSelectionChanging?.() !== true
      })
      if (!outcome.accepted) {
        Logger.warn(`[NativeMessaging] Refused a cookie packet: ${outcome.reason}`)
        // A round the app has already replaced, a running wipe and a source
        // that changed under the packet are retryable; after the retry the
        // extension sees the new source or the revocation and stops.
        const isRetryable = outcome.reason === 'stale_round' || outcome.reason === 'source_changed'
        reply(
          outcome.reason === 'domain_mismatch' ? 400 : isRetryable ? 409 : 403,
          {
            error: outcome.reason,
            retryable: isRetryable
          },
          !isRetryable
        )
        return
      }

      // `accepted` and `success` answer different questions: the packet passed
      // the routing checks versus the session was really written. The old
      // field is kept for the extension, but it now tells the truth about the
      // import instead of about the envelope.
      const hasImportSucceeded = outcome.importSucceeded ?? true
      reply(
        200,
        {
          success: hasImportSucceeded,
          accepted: true,
          importSucceeded: hasImportSucceeded,
          rolledBack: outcome.rolledBack === true,
          rollbackFailed: outcome.rollbackFailed === true,
          retryable: outcome.retryable === true,
          imported: outcome.imported ?? 0,
          failed: outcome.failed ?? 0,
          ...(outcome.staleCookiesKept !== undefined
            ? { staleCookiesKept: outcome.staleCookiesKept }
            : {}),
          ...(outcome.storageWritten !== undefined
            ? { storageWritten: outcome.storageWritten }
            : {}),
          ...(outcome.storageFailed !== undefined ? { storageFailed: outcome.storageFailed } : {}),
          ...(outcome.storageUncertain !== undefined
            ? { storageUncertain: outcome.storageUncertain }
            : {}),
          ...(outcome.storageRollbackFailed !== undefined
            ? { storageRollbackFailed: outcome.storageRollbackFailed }
            : {})
        },
        outcome.retryable !== true
      )
    } catch (error) {
      Logger.error('[NativeMessaging] Failed to handle the cookie packet:', error)
      if (replay) {
        reply(500, { error: 'Internal error' }, false)
      } else {
        sendJson(res, 500, { error: 'Internal error' })
      }
    }
  }

  req.on('data', onData)
  req.on('aborted', onAborted)
  req.on('error', onError)
  req.on('end', onEnd)

  timer = setTimeout(() => {
    if (hasAnswered) return
    hasAnswered = true
    chunks.length = 0
    cleanup()
    let hasFlushed = false
    try {
      // The timeout is transient: the extension retries only a packet whose
      // answer says so, and a socket reset before the response flushes would
      // hide the 408 behind a network error.
      sendJson(res, 408, { error: 'request_timeout', retryable: true })
      if (typeof res.once === 'function' && res.writableFinished === false) {
        res.once('finish', () => {
          try {
            req.destroy?.()
          } catch {
            // The peer may already have closed the socket.
          }
        })
        hasFlushed = true
      }
    } catch {
      // Response may already be closed.
    }
    if (hasFlushed) return
    try {
      req.destroy?.()
    } catch {
      // The peer may already have closed the socket.
    }
  }, COOKIE_BODY_TIMEOUT_MS)
  if (timer && typeof (timer as { unref?: () => void }).unref === 'function') {
    ;(timer as { unref: () => void }).unref()
  }
}
