/**
 * The two bridge routes of the magic selector transfer.
 *
 * They share the bridge's origin, environment, profile and HMAC rules but
 * nothing else with the cookie packets: the site catalogue is read from the
 * platform registry, the transfer has its own body limit, and a pick never
 * touches the cookie rounds or the session queue.
 *
 * Replay protection for request ids lives in `selectorBridgeReplay.ts`.
 */
import { AsyncLocalStorage } from 'node:async_hooks'

import type { IncomingMessage, ServerResponse } from 'http'

import type { SelectorSitesResponse } from '../../../shared/constants/selectorTransfer.js'
import {
  isSelectorRequestId,
  MAX_SELECTOR_BODY_SIZE,
  MAX_SELECTOR_READ_SIZE,
  SELECTOR_REQUEST_ID_HEADER,
  SELECTOR_SITES_PATH,
  SELECTOR_TRANSFER_PATH,
  SELECTOR_TRANSFER_VERSION,
  selectorSitesSigningPayload,
  selectorTransferSigningPayload
} from '../../../shared/constants/selectorTransfer.js'
import { PROFILE_REVOKED_ERROR } from '../../../shared/constants/siteSessionProtocol.js'
import { APP_CONFIG } from '../../app/constants.js'
import { Logger } from '../../core/logger.js'
import type { SelectorIngestOptions, SelectorIngestResult } from '../ai/selectorIngest.js'
import {
  requireManagerSignature,
  sendJson,
  type SharedSecretProvider
} from './nativeMessagingBridgeIo.js'
import {
  recordProtocolVersion,
  rejectRevokedProfile,
  type RequestProfile
} from './nativeMessagingBridgeRequestContext.js'
import { broadcastNativeMessaging } from './nativeMessagingBroadcast.js'
import {
  beginRequest,
  bodyFingerprint,
  lookupReplay,
  type ReplayAnswer,
  requestKey
} from './selectorBridgeReplay.js'

/** The success answer of a stored pick. */
const STATUS_PICK_TOO_LARGE = 413

/** Live clients waiting on the same idempotent transfer key. */
const activeTransferWaiters = new Map<string, number>()

/** How long a selector body may take to arrive before the request is closed. */
const SELECTOR_BODY_TIMEOUT_MS = 10_000

/**
 * Direct selector ingestion: validate the signed payload and write the staged
 * candidates. No AI site is loaded, so the app has no phase budget to protect;
 * the extension's fetch timeout is the only outer guard.
 */
type SelectorIngest = (
  raw: unknown,
  options?: SelectorIngestOptions
) => Promise<SelectorIngestResult>

let ingestFactory: SelectorIngest | null = null
let ingestFactoryPromise: Promise<SelectorIngest> | null = null
const ingestAuthorization = new AsyncLocalStorage<() => boolean>()

/** What the routes need from the bridge manager. */
interface SelectorBridgeManager extends SharedSecretProvider {
  instanceId?: string
  markExtensionSeen?: (profileId?: string, profileName?: string) => void
  markExtensionPaired?: (profileId?: string) => void | Promise<void>
  isProfileRevoked?: (profileId?: string) => boolean
}

/**
 * Turns a closed client connection into an abort for this request only.
 *
 * `res.close` after a normal `end` is completion, not a disconnect, so only a
 * response that has not finished writing aborts. The request socket can also
 * close before the body is complete; that is treated the same way.
 */
function watchClientDisconnect(
  req: IncomingMessage,
  res: ServerResponse,
  controller: AbortController,
  shouldKeepAlive?: () => boolean
): () => void {
  const abort = () => {
    if (shouldKeepAlive?.()) return
    if (!controller.signal.aborted) controller.abort()
  }
  const handleRequestAborted = () => abort()
  const handleRequestClose = () => {
    if (!req.complete) abort()
  }
  const handleResponseClose = () => {
    if (!res.writableEnded) abort()
  }

  req.once('aborted', handleRequestAborted)
  req.once('close', handleRequestClose)
  res.once('close', handleResponseClose)

  return () => {
    req.removeListener('aborted', handleRequestAborted)
    req.removeListener('close', handleRequestClose)
    res.removeListener('close', handleResponseClose)
  }
}

/** Reads a bounded JSON body and hands it back as a string. */
function readBoundedBody(
  req: IncomingMessage,
  res: ServerResponse
): Promise<{ body: string } | { tooLarge: true } | { aborted: true } | { timedOut: true }> {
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

    const finish = (
      value: { body: string } | { tooLarge: true } | { aborted: true } | { timedOut: true }
    ) => {
      if (isSettled) return
      isSettled = true
      cleanup()
      resolve(value)
    }

    const onData = (chunk: Buffer) => {
      if (isSettled) return
      if (chunk.length > MAX_SELECTOR_READ_SIZE - size) {
        // Nothing past the read budget is kept or hashed; the answer is final.
        // Let the response finish flushing before ending the socket: destroying
        // it while the client is still writing produces a reset that hides 413.
        chunks.length = 0
        try {
          if (!res.headersSent && !res.writableEnded) {
            res.writeHead(STATUS_PICK_TOO_LARGE, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ error: 'packet_too_large' }), () => {
              try {
                req.socket?.end()
              } catch {
                // The peer may already have closed the socket.
              }
            })
          }
        } catch {
          // Response may already be closed.
        }
        finish({ tooLarge: true })
        return
      }
      const remaining = Math.max(0, MAX_SELECTOR_BODY_SIZE - size)
      if (remaining > 0) {
        chunks.push(remaining >= chunk.length ? chunk : Buffer.from(chunk.subarray(0, remaining)))
      }
      size += chunk.length
    }
    const onAborted = () => finish({ aborted: true })
    const onError = () => finish({ aborted: true })
    const onEnd = () => {
      if (isSettled) return
      if (size > MAX_SELECTOR_BODY_SIZE) {
        sendJson(res, STATUS_PICK_TOO_LARGE, { error: 'packet_too_large' })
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
      try {
        req.destroy?.()
      } catch {
        // The peer may already have closed the socket.
      }
      finish({ timedOut: true })
    }, SELECTOR_BODY_TIMEOUT_MS)
    if (timer && typeof (timer as { unref?: () => void }).unref === 'function') {
      ;(timer as { unref: () => void }).unref()
    }
  })
}

/** Announces the write, so the renderer drops its cached selectors at once. */
function broadcastConfigChanged(hostname: string): void {
  broadcastNativeMessaging(APP_CONFIG.IPC_CHANNELS.AI_CONFIG_CHANGED, hostname)
}

/**
 * Builds the direct ingestion.
 *
 * The first request pays the module load; after that the factory is cached. A
 * pick never opens a view, so there is no per-request lease to release.
 */
async function getIngest(): Promise<SelectorIngest> {
  if (ingestFactory) return ingestFactory
  if (!ingestFactoryPromise) {
    ingestFactoryPromise = Promise.all([
      import('../ai/selectorIngest.js'),
      import('../ai/selectorTargets.js'),
      import('../ai/aiConfigHandlers.js')
    ])
      .then(([{ createSelectorIngest }, targets, aiConfig]) => {
        const ingest = createSelectorIngest({
          loadSites: targets.buildSelectorSiteTargets,
          readConfigs: aiConfig.readAiConfigMap,
          savePatch: (hostname, patch, options) => {
            const isAuthorized = ingestAuthorization.getStore()
            if (!isAuthorized || !isAuthorized()) return Promise.resolve(false)
            return aiConfig.saveAiConfigPatch(hostname, patch, {
              ...(options?.expectedTimestamp !== undefined
                ? { expectedTimestamp: options.expectedTimestamp }
                : {}),
              ...(options?.expectedSignature !== undefined
                ? { expectedSignature: options.expectedSignature }
                : {}),
              preserveAbsentLocators: options?.preserveAbsentLocators === true
            })
          },
          broadcastConfigChanged
        })
        ingestFactory = ingest
        return ingest
      })
      .catch((error: unknown) => {
        ingestFactoryPromise = null
        throw error
      })
  }
  return ingestFactoryPromise
}

/**
 * Answers the selector site catalogue.
 *
 * The signature is checked against the path, exactly like the site session
 * list. The profile is registered only after the code is proven, so a forged
 * Origin header cannot add a profile.
 */
async function handleSelectorSites(
  req: IncomingMessage,
  res: ServerResponse,
  manager: SelectorBridgeManager,
  profile: RequestProfile
): Promise<void> {
  const profileId = profile.id
  if (!profileId) {
    sendJson(res, 400, { error: 'Missing profile id' })
    return
  }
  if (
    !requireManagerSignature(
      req,
      res,
      manager,
      selectorSitesSigningPayload(profileId),
      '[NativeMessaging] Rejected selector site list request: invalid signature'
    )
  ) {
    return
  }
  if (rejectRevokedProfile(manager, profile, res)) return

  try {
    manager.markExtensionSeen?.(profile.id, profile.name)
    recordProtocolVersion(manager, req, profile.id)
    await manager.markExtensionPaired?.(profile.id)

    const [targets, aiConfig, aiView] = await Promise.all([
      import('../ai/selectorTargets.js'),
      import('../ai/aiConfigHandlers.js'),
      import('../ai-view/aiWebContentsViewManager.js')
    ])
    const [sites, configs] = await Promise.all([
      targets.buildSelectorSiteTargets(),
      aiConfig.readAiConfigMap().catch(() => ({}))
    ])
    const liveViewHosts: string[] = []
    for (const viewId of aiView.listManagedAiViewIds()) {
      const url = aiView.getAiViewUrl(viewId)
      if (!url) continue
      try {
        const host = new URL(url).hostname.toLowerCase()
        if (host && !liveViewHosts.includes(host)) liveViewHosts.push(host)
      } catch {
        continue
      }
    }
    const payload: SelectorSitesResponse = {
      version: SELECTOR_TRANSFER_VERSION,
      ...(typeof manager.instanceId === 'string' && manager.instanceId
        ? { instanceId: manager.instanceId }
        : {}),
      sites: sites.map((site) => {
        const status = targets.statusOfSite(site, configs)
        const canonicalStatus =
          site.canonicalHostname &&
          site.canonicalHostname !== site.hostname &&
          Object.prototype.hasOwnProperty.call(configs, site.canonicalHostname)
            ? targets.statusOfSite(site, configs, site.canonicalHostname)
            : undefined
        const hostStatuses = targets.hostStatusesOfSite?.(site, configs, liveViewHosts)
        return {
          siteId: site.siteId,
          displayName: site.displayName,
          hostname: site.hostname,
          hosts: site.hosts,
          fields: site.fields,
          ...(site.pathPrefix ? { pathPrefix: site.pathPrefix } : {}),
          ...(status ? { status } : {}),
          ...(canonicalStatus ? { canonicalStatus } : {}),
          ...(hostStatuses ? { hostStatuses } : {})
        }
      })
    }
    sendJson(res, 200, payload)
  } catch (error) {
    Logger.error('[NativeMessaging] Failed to build the selector site list:', error)
    sendJson(res, 500, { error: 'Internal error' })
  }
}

/** Answers one picked element: validated and staged, or refused with a reason. */
async function handleSelectorTransfer(
  req: IncomingMessage,
  res: ServerResponse,
  manager: SelectorBridgeManager,
  profile: RequestProfile
): Promise<void> {
  const profileId = profile.id
  if (!profileId) {
    sendJson(res, 400, { error: 'Missing profile id' })
    return
  }
  const requestIdHeader = req.headers[SELECTOR_REQUEST_ID_HEADER as never]
  const requestId = Array.isArray(requestIdHeader) ? requestIdHeader[0] : requestIdHeader
  if (!isSelectorRequestId(requestId)) {
    sendJson(res, 400, { error: 'invalid_request_id' })
    return
  }

  const read = await readBoundedBody(req, res)
  if (!('body' in read)) return
  const body = read.body

  if (
    !requireManagerSignature(
      req,
      res,
      manager,
      selectorTransferSigningPayload(profileId, requestId, body),
      '[NativeMessaging] Rejected selector transfer: invalid signature'
    )
  ) {
    return
  }
  if (rejectRevokedProfile(manager, profile, res)) return

  try {
    // Proven to come from a paired extension; only now may the profile change.
    manager.markExtensionSeen?.(profile.id, profile.name)
    recordProtocolVersion(manager, req, profile.id)
    await manager.markExtensionPaired?.(profile.id)

    const key = requestKey(profileId, requestId)
    const hash = bodyFingerprint(body)
    const now = Date.now()
    const addWaiter = () =>
      activeTransferWaiters.set(key, (activeTransferWaiters.get(key) || 0) + 1)
    const releaseWaiter = () => {
      const remaining = (activeTransferWaiters.get(key) || 1) - 1
      if (remaining > 0) activeTransferWaiters.set(key, remaining)
      else activeTransferWaiters.delete(key)
    }
    const replay = lookupReplay(key, hash, now)
    if (replay.state === 'conflict') {
      // The id already belongs to another body. Replaying the stored answer
      // would pretend a different pick was stored, so it is refused instead.
      sendJson(res, 409, { error: 'request_id_reuse', retryable: false })
      return
    }
    if (replay.state === 'answer') {
      // A retry of a request whose answer the first attempt already produced
      // (the extension may not have received it). The real status and body are
      // repeated: a saved pick answers 200, a refusal answers its own refusal.
      addWaiter()
      try {
        const answer = await replay.answer
        sendJson(res, answer.status, answer.body)
      } finally {
        releaseWaiter()
      }
      return
    }

    addWaiter()
    const pending = beginRequest(key, hash)
    let answer: ReplayAnswer
    let isDeterministic = false
    try {
      let parsedBody: unknown
      try {
        parsedBody = JSON.parse(body)
      } catch {
        answer = { status: 400, body: { error: 'invalid_payload', reason: 'malformed_json' } }
        isDeterministic = true
        pending.settle(answer, isDeterministic)
        sendJson(res, answer.status, answer.body)
        releaseWaiter()
        return
      }

      // The signed header and the body have to name the same request. A body
      // that names another id would be stored under a key the next retry with
      // the body's id cannot find.
      if (!parsedBody || typeof parsedBody !== 'object') {
        answer = { status: 400, body: { error: 'invalid_payload', reason: 'not_an_object' } }
        isDeterministic = true
        pending.settle(answer, isDeterministic)
        sendJson(res, answer.status, answer.body)
        releaseWaiter()
        return
      }
      const bodyRequestId = (parsedBody as { requestId?: unknown }).requestId
      if (bodyRequestId !== requestId) {
        // Not stored: the id itself has not been used successfully, so a
        // corrected body with the same id may still be processed.
        answer = { status: 400, body: { error: 'invalid_payload', reason: 'request_id_mismatch' } }
        isDeterministic = false
      } else {
        const disconnect = new AbortController()
        const stopWatching = watchClientDisconnect(req, res, disconnect, () => {
          // Another client is waiting on the same in-flight request: closing
          // this socket must not cancel the shared ingest for everyone.
          return (activeTransferWaiters.get(key) || 0) > 1
        })
        const startedAt = Date.now()
        const isAuthorized = () => manager.isProfileRevoked?.(profileId) !== true
        let outcome: SelectorIngestResult
        try {
          const ingest = await getIngest()
          outcome = disconnect.signal.aborted
            ? { status: 'cancelled' }
            : await ingestAuthorization.run(isAuthorized, () =>
                ingest(parsedBody, { signal: disconnect.signal })
              )
        } finally {
          stopWatching()
        }
        Logger.debug(
          `[NativeMessaging] Selector transfer ${outcome.status} in ${Math.max(
            0,
            Date.now() - startedAt
          )}ms`
        )
        if (manager.isProfileRevoked?.(profileId) === true) {
          // The removal may have been committed while the pick was validated or
          // saved. Never answer with success for it; a retry after an explicit
          // re-pair is a new request.
          answer = {
            status: 403,
            body: { error: PROFILE_REVOKED_ERROR, retryable: false }
          }
          isDeterministic = false
        } else {
          switch (outcome.status) {
            case 'saved':
              answer = {
                status: 200,
                body: {
                  status: 'saved',
                  saved: true,
                  hostname: outcome.hostname,
                  field: outcome.field,
                  staged: outcome.staged
                }
              }
              isDeterministic = true
              break
            case 'invalid_payload':
              answer =
                outcome.reason === 'hostname_url_mismatch'
                  ? { status: 403, body: { error: 'host_mismatch' } }
                  : {
                      status: 400,
                      body: { error: 'invalid_payload', reason: outcome.reason }
                    }
              isDeterministic = true
              break
            case 'unknown_site':
              answer = { status: 403, body: { error: 'unknown_site' } }
              isDeterministic = true
              break
            case 'ambiguous_site':
              answer = { status: 403, body: { error: 'ambiguous_site', retryable: false } }
              isDeterministic = true
              break
            case 'cancelled':
              // The client went away before the write started. Nothing is
              // committed (a completed save returns `saved` instead), and the
              // request id is not remembered so a reconnect can retry.
              answer = { status: 499, body: { error: 'cancelled', retryable: false } }
              isDeterministic = false
              break
            case 'save_failed':
              // The config write lost its CAS race or failed. Never answer with
              // success; the same pick may be retried under the same request id.
              answer = { status: 500, body: { error: 'save_failed', retryable: true } }
              isDeterministic = false
              break
          }
        }
      }
    } catch (error) {
      // A dynamic import, a config read or the ingest itself can throw. The
      // request still has to end with an answer; a hung socket looks like a
      // network failure to the extension and hides the real cause.
      Logger.error('[NativeMessaging] Failed to handle the selector transfer:', error)
      answer = { status: 500, body: { error: 'internal_error' } }
      isDeterministic = false
    }
    pending.settle(answer, isDeterministic)
    sendJson(res, answer.status, answer.body)
    releaseWaiter()
  } catch (error) {
    // The signature was valid, so this is our own failure (a profile write, a
    // destroyed renderer). Never leave the request unanswered.
    Logger.error('[NativeMessaging] Selector transfer failed after authentication:', error)
    sendJson(res, 500, { error: 'internal_error' })
  }
}

/**
 * Routes the selector endpoints.
 *
 * Called after the bridge's origin and environment checks; returns false when
 * the request is not a selector one, so the cookie router keeps its own paths.
 * The answers are written asynchronously, so the flag is returned immediately.
 */
function normalizeRequestPath(url: string | undefined): string {
  const withoutFragment = (url || '').split('#')[0] ?? ''
  const pathname = withoutFragment.split('?')[0] ?? ''
  const trimmed = pathname.replace(/\/+$/, '')
  return trimmed || '/'
}

export function handleSelectorBridgeRequest(
  req: IncomingMessage,
  res: ServerResponse,
  manager: unknown,
  profile: RequestProfile
): boolean {
  const pathname = normalizeRequestPath(req.url)
  if (pathname !== SELECTOR_SITES_PATH && pathname !== SELECTOR_TRANSFER_PATH) return false
  const bridgeManager = manager as SelectorBridgeManager

  if (pathname === SELECTOR_SITES_PATH) {
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'Method not allowed' })
      return true
    }
    void handleSelectorSites(req, res, bridgeManager, profile).catch((error: unknown) => {
      Logger.error('[NativeMessaging] Unhandled selector site list failure:', error)
      sendJson(res, 500, { error: 'Internal error' })
    })
    return true
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' })
    return true
  }
  void handleSelectorTransfer(req, res, bridgeManager, profile).catch((error: unknown) => {
    Logger.error('[NativeMessaging] Unhandled selector transfer failure:', error)
    sendJson(res, 500, { error: 'Internal error' })
  })
  return true
}
