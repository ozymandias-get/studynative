import crypto, { createHmac, type BinaryLike, type BinaryToTextEncoding } from 'node:crypto'
import { EventEmitter } from 'node:events'
import http from 'node:http'
import type { AddressInfo } from 'node:net'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const SECRET = 'bridge-secret-for-the-test'
const EXTENSION_ORIGIN = 'chrome-extension://studynative-test-extension'
const PROFILE_ID = 'test-profile-1234'
const PROFILE_NAME = 'Test%20Chrome'
const SITE_LIST_PATH = '/api/sites'
const COOKIE_PATH = '/api/cookies'

const recordOversizedSiteSessionPacket = vi.hoisted(() => vi.fn(async () => {}))
const acceptPacket = vi.hoisted(() =>
  vi.fn(async (): Promise<Record<string, unknown>> => ({ accepted: true, imported: 1 }))
)
const handleSelectorBridgeRequest = vi.hoisted(() =>
  vi.fn((_request?: unknown, _response?: unknown) => false)
)

vi.mock('../../../features/native-messaging/selectorBridge.js', () => ({
  handleSelectorBridgeRequest
}))

vi.mock('electron', () => ({
  app: { isPackaged: false, getPath: vi.fn(() => '/tmp/studynative-userdata') },
  BrowserWindow: { getAllWindows: vi.fn(() => []) }
}))

vi.mock('../../../features/web-session/siteSessionBridge.js', () => ({
  SITE_SESSION_PROTOCOL_VERSION: 3,
  PACKET_TOO_LARGE: 'packet_too_large',
  listEnabledSiteSessionTargets: vi.fn(async () => ({
    protocolVersion: 3,
    configVersion: 1,
    targets: []
  })),
  openSiteSessionRound: vi.fn(async () => ({ targets: [], accept: acceptPacket })),
  parseSiteSessionPacket: vi.fn((body: string) => JSON.parse(body) as unknown),
  recordOversizedSiteSessionPacket
}))

import {
  PROFILE_NAME_PATH,
  PROFILE_REPAIR_PATH,
  PROFILE_REVOKED_ERROR
} from '../../../../shared/constants/siteSessionProtocol.js'
import { createBridgeRequestHandler } from '../../../features/native-messaging/nativeMessagingBridgeHandler.js'
import {
  MAX_COOKIE_BODY_SIZE,
  MAX_COOKIE_READ_SIZE
} from '../../../features/native-messaging/nativeMessagingTypes.js'
import { openSiteSessionRound } from '../../../features/web-session/siteSessionBridge.js'

/** The manager the bridge talks to. */
function createManager() {
  return {
    _sharedSecret: SECRET,
    getPairingCode: () => SECRET,
    _extensionLastSeenAt: 0,
    _extensionProtocolVersion: null,
    expectedExtensionOrigin: EXTENSION_ORIGIN,
    instanceId: 'test-bridge',
    getSelectedProfileId: (): string | null => PROFILE_ID,
    getSelectionVersion: () => 4,
    getProfileNumber: (): number | null => 1,
    getProfileCustomName: (): string | null => null,
    isProfileRevoked: (): boolean => false,
    issueRepairChallenge: (): string | null => null,
    recordExtensionProtocolVersion: vi.fn(),
    renameProfile: vi.fn(async () => 'ok' as const),
    repairProfile: vi.fn(async () => ({ success: true as const, profileNumber: 2 })),
    isSelectionChanging: () => false,
    markExtensionReachable: vi.fn(),
    markExtensionSeen: vi.fn(),
    markExtensionPaired: vi.fn()
  }
}

/** The signature the app expects for a body. */
function sign(body: string): string {
  return createHmac('sha256', SECRET).update(`${PROFILE_ID}\n${body}`).digest('hex')
}

/** The signature the app expects for an oversized packet's target id. */
function signTarget(targetId: string): string {
  return createHmac('sha256', SECRET).update(`${PROFILE_ID}\n${targetId}`).digest('hex')
}

/** The signature an extension with request ids sends for a cookie body. */
function signWithRequestId(body: string, requestId: string): string {
  return createHmac('sha256', SECRET).update(`${PROFILE_ID}\n${requestId}\n${body}`).digest('hex')
}

/** The headers every request of the extension carries for its profile. */
function profileHeaders(): Record<string, string> {
  return {
    Origin: EXTENSION_ORIGIN,
    'x-studynative-profile-id': PROFILE_ID,
    'x-studynative-profile-name': PROFILE_NAME
  }
}

/** A cookie packet whose single cookie value is as long as asked. */
function packetBody(valueLength: number): string {
  return JSON.stringify({
    targetId: 'chatgpt',
    status: 'ok',
    cookies: [{ name: 'session', value: 'x'.repeat(valueLength), domain: '.chatgpt.com' }]
  })
}

/** The canonical short-valued packet body the signature tests post. */
const OK_BODY = JSON.stringify({
  targetId: 'chatgpt',
  status: 'ok',
  cookies: [{ name: 'session', value: 'v', domain: '.chatgpt.com' }]
})

/** A request as the HTTP server hands it to the handler. */
function createRequestDouble(
  signature: string,
  options: { targetId?: string | null; targetSignature?: string | null } = {}
) {
  const headers: Record<string, string> = {
    origin: EXTENSION_ORIGIN,
    'x-studynative-profile-id': PROFILE_ID,
    'x-studynative-profile-name': PROFILE_NAME,
    'x-hmac-signature': signature
  }
  const targetId = options.targetId === undefined ? 'chatgpt' : options.targetId
  if (targetId !== null) {
    headers['x-studynative-target-id'] = targetId
    headers['x-studynative-target-signature'] =
      options.targetSignature === undefined ? signTarget(targetId) : (options.targetSignature ?? '')
  }
  return Object.assign(new EventEmitter(), {
    method: 'POST',
    url: COOKIE_PATH,
    headers,
    socket: { end: vi.fn() }
  })
}

/** A response the handler writes to. */
function createResponseDouble() {
  return Object.assign(new EventEmitter(), {
    setHeader: vi.fn(),
    writeHead: vi.fn(),
    end: vi.fn((chunkOrCallback?: unknown, callback?: () => void) => {
      if (typeof chunkOrCallback === 'function') chunkOrCallback()
      else callback?.()
    })
  })
}

describe('the bridge of the site session', () => {
  let server: http.Server
  let port: number
  let manager: ReturnType<typeof createManager>

  beforeEach(async () => {
    recordOversizedSiteSessionPacket.mockClear()
    acceptPacket.mockClear()
    handleSelectorBridgeRequest.mockClear()
    vi.mocked(openSiteSessionRound).mockClear()
    manager = createManager()
    server = http.createServer(createBridgeRequestHandler(manager))
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    port = (server.address() as AddressInfo).port
  })

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  })

  /** Posts a body to the bridge the way the extension does. */
  async function post(body: string, signature?: string): Promise<Response> {
    return fetch(`http://127.0.0.1:${port}${COOKIE_PATH}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...profileHeaders(),
        'x-hmac-signature': signature ?? sign(body)
      },
      body,
      // A request that is answered with a broken connection never ends: the
      // test fails fast instead of waiting for the timeout of the runner.
      signal: AbortSignal.timeout(2000)
    })
  }

  /** Posts a body signed with the request-id payload. */
  async function postWithRequestId(body: string, requestId: string): Promise<Response> {
    return fetch(`http://127.0.0.1:${port}${COOKIE_PATH}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...profileHeaders(),
        'x-studynative-request-id': requestId,
        'x-hmac-signature': signWithRequestId(body, requestId)
      },
      body,
      signal: AbortSignal.timeout(2000)
    })
  }

  /** Posts a body as another profile, signed with that profile's id. */
  async function postAs(profileId: string, body: string): Promise<Response> {
    const signature = createHmac('sha256', SECRET).update(`${profileId}\n${body}`).digest('hex')
    return fetch(`http://127.0.0.1:${port}${COOKIE_PATH}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: EXTENSION_ORIGIN,
        'x-studynative-profile-id': profileId,
        'x-studynative-profile-name': PROFILE_NAME,
        'x-hmac-signature': signature
      },
      body,
      signal: AbortSignal.timeout(2000)
    })
  }

  /** A packet whose body does not fit into the bridge. */
  function oversizedBody(): string {
    return packetBody(MAX_COOKIE_BODY_SIZE)
  }

  /**
   * What one raw upload saw.
   *
   * `bytesWrittenAtResponse` is how much of the body the client had handed to
   * the socket when the answer arrived: it is the observable difference
   * between "the bridge reads the whole upload" and "the bridge stops at its
   * own limit".
   */
  function upload(
    body: string,
    options: { chunkSize?: number; delayMs?: number } = {}
  ): Promise<{
    status: number
    text: string
    bytesWrittenAtResponse: number
    bytesSent: number
  }> {
    const payload = Buffer.from(body)
    const chunkSize = options.chunkSize ?? 64 * 1024
    const delayMs = options.delayMs ?? 0

    return new Promise((resolve, reject) => {
      let written = 0
      let responded = false
      let settled = false
      let status = 0
      let bytesWrittenAtResponse = -1
      let text = ''

      const finish = (): void => {
        if (settled) return
        settled = true
        resolve({ status, text, bytesWrittenAtResponse, bytesSent: written })
      }

      const request = http.request({
        host: '127.0.0.1',
        port,
        path: COOKIE_PATH,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...profileHeaders(),
          'Content-Length': payload.byteLength,
          'x-hmac-signature': sign(body),
          'x-studynative-target-id': 'chatgpt',
          'x-studynative-target-signature': signTarget('chatgpt')
        }
      })
      request.setTimeout(5000, () => request.destroy(new Error('upload timeout')))

      request.on('response', (response) => {
        responded = true
        status = response.statusCode ?? 0
        bytesWrittenAtResponse = written
        response.setEncoding('utf8')
        response.on('data', (chunk: string) => {
          text += chunk
        })
        response.on('end', finish)
        response.on('close', finish)
      })
      request.on('error', (error: Error) => {
        // An answer that arrived before the connection broke is still the
        // answer: the client read it out of its own buffer.
        if (responded) finish()
        else reject(error)
      })

      const pump = (): void => {
        if (settled) {
          request.destroy()
          return
        }
        while (written < payload.byteLength) {
          const chunk = payload.subarray(written, Math.min(written + chunkSize, payload.byteLength))
          written += chunk.byteLength
          if (!request.write(chunk)) {
            request.once('drain', pump)
            return
          }
          if (delayMs > 0) {
            setTimeout(pump, delayMs)
            return
          }
        }
        request.end()
      }
      pump()
    })
  }

  it('answers a packet that does not fit with 413 and not with a broken connection', async () => {
    const body = oversizedBody()
    expect(body.length).toBeGreaterThan(MAX_COOKIE_BODY_SIZE)

    const response = await post(body)

    // The extension has to be able to tell "too large" from "the network is
    // down": a broken connection looks like a network that is down.
    expect(response.status).toBe(413)
    await expect(response.json()).resolves.toEqual({ error: 'packet_too_large' })
  })

  it('records the site of a packet that does not fit as a failed import', async () => {
    await post(oversizedBody())

    expect(recordOversizedSiteSessionPacket).toHaveBeenCalledWith('chatgpt')
  })

  it('reads the top-level targetId of an oversized packet even after cookie values with a decoy', async () => {
    const body = JSON.stringify({
      status: 'ok',
      cookies: [
        {
          name: 'session',
          value: `${'x'.repeat(MAX_COOKIE_BODY_SIZE - 32)}"targetId":"decoy"`,
          domain: '.chatgpt.com'
        }
      ],
      targetId: 'chatgpt'
    })
    expect(Buffer.byteLength(body)).toBeGreaterThan(MAX_COOKIE_BODY_SIZE)
    expect(Buffer.byteLength(body)).toBeLessThan(MAX_COOKIE_READ_SIZE)

    const response = await post(body)

    expect(response.status).toBe(413)
    expect(recordOversizedSiteSessionPacket).toHaveBeenCalledWith('chatgpt')
    expect(recordOversizedSiteSessionPacket).not.toHaveBeenCalledWith('decoy')
  })

  it('retains the packet prefix when a single chunk exceeds the size limit', async () => {
    const body = oversizedBody()
    const request = createRequestDouble(sign(body))
    const response = createResponseDouble()
    createBridgeRequestHandler(createManager())(request as never, response as never)
    request.emit('data', Buffer.from(body))
    request.emit('end')
    await vi.waitFor(() => expect(response.end).toHaveBeenCalled())
    expect(recordOversizedSiteSessionPacket).toHaveBeenCalledWith('chatgpt')
    expect(response.writeHead).toHaveBeenCalledWith(413, expect.anything())
  })

  it('imports nothing when a packet does not fit', async () => {
    await post(oversizedBody())

    expect(acceptPacket).not.toHaveBeenCalled()
  })

  it('imports a packet that is just under the size limit', async () => {
    const body = packetBody(MAX_COOKIE_BODY_SIZE - 4096)
    expect(Buffer.byteLength(body)).toBeLessThan(MAX_COOKIE_BODY_SIZE)

    const response = await post(body)

    expect(response.status).toBe(200)
    expect(acceptPacket).toHaveBeenCalledTimes(1)
    expect(recordOversizedSiteSessionPacket).not.toHaveBeenCalled()
  })

  it('stops reading and hashing a body that is past the read limit', async () => {
    // Sixteen times the most the bridge ever reads.
    const body = packetBody(8 * 1024 * 1024)
    const hashed: number[] = []
    const realCreateHmac = crypto.createHmac
    const hmacSpy = vi.spyOn(crypto, 'createHmac').mockImplementation(((
      algorithm: string,
      key: BinaryLike
    ) => {
      const hmac = realCreateHmac(algorithm, key)
      const realUpdate = hmac.update.bind(hmac)
      hmac.update = ((data: BinaryLike, encoding?: BinaryToTextEncoding) => {
        hashed.push(
          typeof data === 'string' ? Buffer.byteLength(data) : (data as Uint8Array).byteLength
        )
        return realUpdate(data as never, encoding as never)
      }) as typeof hmac.update
      return hmac
    }) as typeof crypto.createHmac)

    try {
      const result = await upload(body)

      expect(result.status).toBe(413)
      expect(JSON.parse(result.text)).toEqual({ error: 'packet_too_large' })
      // The answer arrives before the whole body is uploaded.
      expect(result.bytesWrittenAtResponse).toBeLessThan(Buffer.byteLength(body))

      // Only the bytes the bridge reads are signed. The rest is never hashed,
      // so an upload that never ends cannot burn CPU.
      const hashedBytes = hashed.reduce((total, value) => total + value, 0)
      expect(hashedBytes).toBeGreaterThan(0)
      expect(hashedBytes).toBeLessThanOrEqual(MAX_COOKIE_READ_SIZE + 64)
      // The retained prefix still names the packet's top-level site, so the
      // row records packet_too_large instead of keeping an older result.
      expect(recordOversizedSiteSessionPacket).toHaveBeenCalledWith('chatgpt')
    } finally {
      hmacSpy.mockRestore()
    }
  })

  it('records the site of a single huge chunk when its retained prefix names it', async () => {
    const body = packetBody(2 * 1024 * 1024)
    const request = createRequestDouble(sign(body))
    const response = createResponseDouble()
    createBridgeRequestHandler(createManager())(request as never, response as never)

    request.emit('data', Buffer.from(body))

    expect(response.writeHead).toHaveBeenCalledWith(413, expect.anything())
    expect(recordOversizedSiteSessionPacket).toHaveBeenCalledWith('chatgpt')
  })

  it('does not record an oversized packet without a valid signed target header', async () => {
    const body = packetBody(2 * 1024 * 1024)

    const forged = createRequestDouble('a'.repeat(64), { targetId: null })
    const forgedResponse = createResponseDouble()
    createBridgeRequestHandler(createManager())(forged as never, forgedResponse as never)
    forged.emit('data', Buffer.from(body))
    expect(forgedResponse.writeHead).toHaveBeenCalledWith(413, expect.anything())

    const badTargetSignature = createRequestDouble(sign(body), {
      targetSignature: 'b'.repeat(64)
    })
    const badResponse = createResponseDouble()
    createBridgeRequestHandler(createManager())(badTargetSignature as never, badResponse as never)
    badTargetSignature.emit('data', Buffer.from(body))
    expect(badResponse.writeHead).toHaveBeenCalledWith(413, expect.anything())

    expect(recordOversizedSiteSessionPacket).not.toHaveBeenCalled()
  })

  it('does not record an oversized packet for a profile that may not write', async () => {
    const body = packetBody(2 * 1024 * 1024)
    for (const mutate of [
      (m: ReturnType<typeof createManager>) => {
        m.isProfileRevoked = () => true
      },
      (m: ReturnType<typeof createManager>) => {
        m.getSelectedProfileId = () => 'other-profile-1234'
      },
      (m: ReturnType<typeof createManager>) => {
        m.isSelectionChanging = () => true
      }
    ]) {
      const manager = createManager()
      mutate(manager)
      const request = createRequestDouble(sign(body))
      const response = createResponseDouble()
      createBridgeRequestHandler(manager)(request as never, response as never)
      request.emit('data', Buffer.from(body))
      expect(response.writeHead).toHaveBeenCalledWith(413, expect.anything())
    }
    expect(recordOversizedSiteSessionPacket).not.toHaveBeenCalled()
  })

  it('times out and cleans up a cookie body that never finishes', () => {
    vi.useFakeTimers()
    const request = createRequestDouble('a'.repeat(64))
    const response = createResponseDouble()
    createBridgeRequestHandler(createManager())(request as never, response as never)
    expect(request.listenerCount('data')).toBe(1)

    vi.advanceTimersByTime(10_001)

    expect(response.writeHead).toHaveBeenCalledWith(408, expect.anything())
    expect(response.end).toHaveBeenCalled()
    expect(JSON.parse(String(response.end.mock.calls[0]?.[0]))).toEqual({
      error: 'request_timeout',
      retryable: true
    })
    expect(request.listenerCount('data')).toBe(0)
    expect(request.listenerCount('aborted')).toBe(0)
    expect(request.listenerCount('error')).toBe(0)
    expect(request.listenerCount('end')).toBe(0)
  })

  it('answers a body of huge chunks once and closes the socket after it', async () => {
    const request = createRequestDouble('a'.repeat(64))
    const response = createResponseDouble()
    createBridgeRequestHandler(createManager())(request as never, response as never)

    request.emit('data', Buffer.alloc(2 * 1024 * 1024, 0x20))

    // The body is past every byte the bridge reads: the answer does not wait
    // for the rest of the upload.
    expect(response.writeHead).toHaveBeenCalledTimes(1)
    expect(response.writeHead).toHaveBeenCalledWith(413, expect.anything())
    expect(response.end).toHaveBeenCalledTimes(1)
    // The socket is ended gracefully, so the client reads the answer instead of
    // a reset that would look like a network failure and trigger a retry.
    expect(request.socket.end).toHaveBeenCalledTimes(1)

    // The rest of the upload neither answers a second time nor is imported.
    request.emit('data', Buffer.alloc(2 * 1024 * 1024, 0x20))
    request.emit('end')
    await Promise.resolve()

    expect(response.writeHead).toHaveBeenCalledTimes(1)
    expect(response.end).toHaveBeenCalledTimes(1)
    expect(recordOversizedSiteSessionPacket).not.toHaveBeenCalled()
    expect(acceptPacket).not.toHaveBeenCalled()
  })

  it('answers a slow upload that crosses the read limit without waiting for its end', async () => {
    const body = packetBody(2 * 1024 * 1024)

    const result = await upload(body, { chunkSize: 32 * 1024, delayMs: 4 })

    expect(result.status).toBe(413)
    expect(JSON.parse(result.text)).toEqual({ error: 'packet_too_large' })
    // A slow uploader must not keep the bridge reading until it decides to
    // stop: the answer comes when the bridge has read its own limit.
    expect(result.bytesWrittenAtResponse).toBeLessThan(Buffer.byteLength(body))
  })

  it('survives a client that hangs up in the middle of a body', async () => {
    const request = createRequestDouble('a'.repeat(64))
    const response = createResponseDouble()
    createBridgeRequestHandler(createManager())(request as never, response as never)

    request.emit('data', Buffer.from(packetBody(64)))
    // An unhandled `error` on the request would become an uncaught exception.
    expect(() => request.emit('error', new Error('read ECONNRESET'))).not.toThrow()
    request.emit('end')
    await Promise.resolve()

    expect(response.writeHead).not.toHaveBeenCalled()
    expect(response.end).not.toHaveBeenCalled()
    expect(acceptPacket).not.toHaveBeenCalled()
  })

  it('keeps the bridge working after a client aborts a large upload', async () => {
    const body = packetBody(1024 * 1024)
    const payload = Buffer.from(body)
    const aborted = http.request({
      host: '127.0.0.1',
      port,
      path: COOKIE_PATH,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...profileHeaders(),
        'Content-Length': payload.byteLength,
        'x-hmac-signature': sign(body)
      }
    })
    aborted.on('error', () => undefined)
    aborted.write(payload.subarray(0, 256 * 1024))
    await new Promise<void>((resolve) => setTimeout(resolve, 20))
    aborted.destroy()

    const response = await post(packetBody(64))

    expect(response.status).toBe(200)
    expect(acceptPacket).toHaveBeenCalledTimes(1)
  })

  it('does not record a site for a packet that is not signed', async () => {
    const response = await post(oversizedBody(), 'a'.repeat(64))

    expect(response.status).toBe(401)
    expect(recordOversizedSiteSessionPacket).not.toHaveBeenCalled()
  })

  it('never registers a profile for an unsigned request', async () => {
    const body = OK_BODY

    const response = await post(body, 'a'.repeat(64))

    expect(response.status).toBe(401)
    // The Origin header is forgeable; an unsigned request must not touch
    // presence at all. Only a signed request may register or mark seen a
    // profile the settings page offers as a source.
    expect(manager.markExtensionReachable).not.toHaveBeenCalled()
    expect(manager.markExtensionSeen).not.toHaveBeenCalled()
    expect(manager.markExtensionPaired).not.toHaveBeenCalled()
    expect(acceptPacket).not.toHaveBeenCalled()
  })

  it('registers the profile only after a valid signature', async () => {
    const body = OK_BODY

    const response = await post(body)

    expect(response.status).toBe(200)
    expect(manager.markExtensionSeen).toHaveBeenCalledWith(PROFILE_ID)
    expect(manager.markExtensionPaired).toHaveBeenCalled()
  })

  it('does not register a profile or version from an unsigned health request', async () => {
    const response = await fetch(`http://127.0.0.1:${port}/api/health`, {
      headers: {
        Origin: EXTENSION_ORIGIN,
        'x-studynative-profile-id': PROFILE_ID,
        'x-studynative-profile-name': 'Forged',
        'x-protocol-version': '1'
      }
    })

    expect(response.status).toBe(200)
    expect(manager.markExtensionReachable).not.toHaveBeenCalled()
    expect(manager.markExtensionSeen).not.toHaveBeenCalled()
    expect(manager.recordExtensionProtocolVersion).not.toHaveBeenCalled()
  })

  it('records the protocol version only from signed requests', async () => {
    const unsigned = await fetch(`http://127.0.0.1:${port}/api/health`, {
      headers: { ...profileHeaders(), 'x-protocol-version': '1' }
    })
    expect(unsigned.status).toBe(200)
    expect(manager.recordExtensionProtocolVersion).not.toHaveBeenCalled()

    const signed = await fetch(`http://127.0.0.1:${port}${SITE_LIST_PATH}`, {
      headers: {
        ...profileHeaders(),
        'x-hmac-signature': sign(SITE_LIST_PATH),
        'x-protocol-version': '4'
      }
    })
    expect(signed.status).toBe(200)
    expect(manager.recordExtensionProtocolVersion).toHaveBeenCalledWith(PROFILE_ID, 4)

    manager.recordExtensionProtocolVersion.mockClear()
    const invalid = await fetch(`http://127.0.0.1:${port}${SITE_LIST_PATH}`, {
      headers: {
        ...profileHeaders(),
        'x-hmac-signature': sign(SITE_LIST_PATH),
        'x-protocol-version': 'two'
      }
    })
    expect(invalid.status).toBe(200)
    expect(manager.recordExtensionProtocolVersion).not.toHaveBeenCalled()
  })

  it('refuses a valid packet from a Chrome profile the user did not select', async () => {
    const body = OK_BODY

    const response = await postAs('other-profile-1234', body)

    expect(response.status).toBe(403)
    await expect(response.json()).resolves.toEqual({
      error: 'not_selected',
      retryable: false
    })
    expect(acceptPacket).not.toHaveBeenCalled()
  })

  it('still imports a packet that fits', async () => {
    const body = OK_BODY

    const response = await post(body)

    expect(response.status).toBe(200)
    expect(acceptPacket).toHaveBeenCalledTimes(1)
    expect(recordOversizedSiteSessionPacket).not.toHaveBeenCalled()
  })

  it('accepts a cookie packet signed with a request id', async () => {
    const response = await postWithRequestId(OK_BODY, 'cookie-request-00000001')

    expect(response.status).toBe(200)
    expect(acceptPacket).toHaveBeenCalledTimes(1)
  })

  it('replays the cached answer of a repeated cookie request without importing twice', async () => {
    const requestId = 'cookie-replay-00000001'
    const first = await postWithRequestId(OK_BODY, requestId)
    expect(first.status).toBe(200)
    const firstBody = await first.json()

    const second = await postWithRequestId(OK_BODY, requestId)

    expect(second.status).toBe(200)
    await expect(second.json()).resolves.toEqual(firstBody)
    expect(acceptPacket).toHaveBeenCalledTimes(1)
  })

  it('refuses the same request id with a different cookie body', async () => {
    const requestId = 'cookie-conflict-00000001'
    await postWithRequestId(OK_BODY, requestId)

    const second = await postWithRequestId(packetBody(64), requestId)

    expect(second.status).toBe(409)
    await expect(second.json()).resolves.toEqual({
      error: 'request_id_reuse',
      retryable: false
    })
    expect(acceptPacket).toHaveBeenCalledTimes(1)
  })

  it('rejects a malformed cookie request id header', async () => {
    for (const requestId of ['short', '']) {
      const response = await postWithRequestId(OK_BODY, requestId)

      expect(response.status).toBe(400)
      await expect(response.json()).resolves.toEqual({ error: 'invalid_request_id' })
    }
    expect(acceptPacket).not.toHaveBeenCalled()
  })

  it('does not report a failed import as a successful transfer', async () => {
    acceptPacket.mockResolvedValueOnce({
      accepted: true,
      imported: 0,
      failed: 1,
      importSucceeded: false,
      rolledBack: true,
      rollbackFailed: false,
      retryable: true
    })
    const body = OK_BODY

    const response = await post(body)

    expect(response.status).toBe(200)
    // The envelope was accepted, the import was not: the two answers are
    // separate fields instead of one optimistic `success`.
    await expect(response.json()).resolves.toEqual({
      success: false,
      accepted: true,
      importSucceeded: false,
      rolledBack: true,
      rollbackFailed: false,
      retryable: true,
      imported: 0,
      failed: 1
    })
  })

  it('reports a failed rollback as not retryable', async () => {
    acceptPacket.mockResolvedValueOnce({
      accepted: true,
      imported: 0,
      failed: 1,
      importSucceeded: false,
      rolledBack: true,
      rollbackFailed: true,
      retryable: false
    })
    const body = OK_BODY

    const response = await post(body)

    await expect(response.json()).resolves.toMatchObject({
      success: false,
      accepted: true,
      importSucceeded: false,
      rollbackFailed: true,
      retryable: false
    })
  })

  it('waits for the pairing write before it processes the first packet', async () => {
    let release!: () => void
    const pairing = new Promise<void>((resolve) => {
      release = resolve
    })
    const manager = createManager()
    manager.markExtensionPaired = vi.fn(() => pairing)
    const ownServer = http.createServer(createBridgeRequestHandler(manager))
    await new Promise<void>((resolve) => ownServer.listen(0, '127.0.0.1', resolve))
    const ownPort = (ownServer.address() as AddressInfo).port
    const body = OK_BODY

    try {
      const responsePromise = fetch(`http://127.0.0.1:${ownPort}${COOKIE_PATH}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...profileHeaders(),
          'x-hmac-signature': sign(body)
        },
        body,
        signal: AbortSignal.timeout(2000)
      })

      await vi.waitFor(() => expect(manager.markExtensionPaired).toHaveBeenCalled())
      // The first profile selection may still be writing to disk: the packet
      // must not run against a selection that is not committed yet.
      expect(acceptPacket).not.toHaveBeenCalled()

      release()
      const response = await responsePromise
      expect(response.status).toBe(200)
      expect(acceptPacket).toHaveBeenCalledTimes(1)
    } finally {
      await new Promise<void>((resolve) => ownServer.close(() => resolve()))
    }
  })

  it('answers the health check of the extension', async () => {
    const response = await fetch(`http://127.0.0.1:${port}/api/health`, {
      headers: { Origin: EXTENSION_ORIGIN }
    })

    expect(response.status).toBe(200)
    const body = (await response.json()) as Record<string, unknown>
    // The extension uses the environment to tell the two running apps apart.
    expect(body).toMatchObject({ status: 'ok', environment: 'prod' })
    expect(body.secret).toBeUndefined()
  })

  it('refuses a request that names the other environment', async () => {
    const response = await fetch(`http://127.0.0.1:${port}/api/health`, {
      headers: { Origin: EXTENSION_ORIGIN, 'x-studynative-environment': 'dev' }
    })

    expect(response.status).toBe(403)
  })

  it('answers a request that names its own environment', async () => {
    const response = await fetch(`http://127.0.0.1:${port}/api/health`, {
      headers: { Origin: EXTENSION_ORIGIN, 'x-studynative-environment': 'prod' }
    })

    expect(response.status).toBe(200)
  })

  it('applies the origin check to the selector endpoints before routing them', async () => {
    const response = await fetch(`http://127.0.0.1:${port}/api/selectors`, {
      method: 'POST',
      headers: { Origin: 'https://evil.example', 'x-studynative-profile-id': PROFILE_ID },
      body: '{}'
    })

    expect(response.status).toBe(403)
    expect(handleSelectorBridgeRequest).not.toHaveBeenCalled()
  })

  it('refuses a selector request that names the other environment', async () => {
    const response = await fetch(`http://127.0.0.1:${port}/api/selectors/sites`, {
      headers: { ...profileHeaders(), 'x-studynative-environment': 'dev' }
    })

    expect(response.status).toBe(403)
    expect(handleSelectorBridgeRequest).not.toHaveBeenCalled()
  })

  it('hands a selector request of this environment to the selector router', async () => {
    handleSelectorBridgeRequest.mockImplementationOnce((_request, response) => {
      const res = response as {
        writeHead: (status: number, headers?: Record<string, string>) => void
        end: (body?: string) => void
      }
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ status: 'saved' }))
      return true
    })

    const response = await fetch(`http://127.0.0.1:${port}/api/selectors`, {
      method: 'POST',
      headers: { ...profileHeaders(), 'x-studynative-environment': 'prod' },
      body: '{}'
    })

    expect(response.status).toBe(200)
    expect(handleSelectorBridgeRequest).toHaveBeenCalledTimes(1)
  })

  it('answers the signed site list request', async () => {
    const response = await fetch(`http://127.0.0.1:${port}${SITE_LIST_PATH}`, {
      headers: {
        ...profileHeaders(),
        'x-hmac-signature': sign(SITE_LIST_PATH)
      }
    })

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toMatchObject({
      selectedProfileId: PROFILE_ID,
      selectionVersion: 4
    })
  })

  it('matches bridge routes regardless of a query string', async () => {
    const health = await fetch(`http://127.0.0.1:${port}/api/health?probe=1`, {
      headers: { Origin: EXTENSION_ORIGIN }
    })
    expect(health.status).toBe(200)

    const sites = await fetch(`http://127.0.0.1:${port}${SITE_LIST_PATH}?probe=1`, {
      headers: { ...profileHeaders(), 'x-hmac-signature': sign(SITE_LIST_PATH) }
    })
    expect(sites.status).toBe(200)
  })

  it('opens one round for overlapping site list requests of one profile', async () => {
    let release!: (round: unknown) => void
    vi.mocked(openSiteSessionRound).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve as (round: unknown) => void
        }) as never
    )

    const siteList = () =>
      fetch(`http://127.0.0.1:${port}${SITE_LIST_PATH}`, {
        headers: { ...profileHeaders(), 'x-hmac-signature': sign(SITE_LIST_PATH) }
      })

    // The first request opens the round; the second arrives while it is still
    // being built and joins it instead of replacing the target list the first
    // request's packets are prepared against.
    const responses = Promise.all([siteList(), siteList()])
    await vi.waitFor(() => expect(openSiteSessionRound).toHaveBeenCalledTimes(1))
    release({ targets: [], accept: acceptPacket })

    const resolved = await responses
    expect(resolved.map((response) => response.status)).toEqual([200, 200])
    expect(vi.mocked(openSiteSessionRound)).toHaveBeenCalledTimes(1)
  })

  it('refuses a packet while the source is being switched', async () => {
    manager.isSelectionChanging = () => true
    const body = OK_BODY

    const response = await post(body)

    expect(response.status).toBe(409)
    await expect(response.json()).resolves.toEqual({
      error: 'selection_changing',
      retryable: true
    })
    expect(acceptPacket).not.toHaveBeenCalled()

    // The old source is still the selected one while it is wiped, so its
    // packet waits for the switch — and a packet of the new source is not
    // selected yet.
    const other = await postAs('other-profile-1234', body)
    expect(other.status).toBe(403)
    await expect(other.json()).resolves.toEqual({ error: 'not_selected', retryable: false })
    expect(acceptPacket).not.toHaveBeenCalled()
  })

  it('refuses a packet while no profile is selected', async () => {
    // The first pairing writes the source; when that write fails there is no
    // answer to "whose session is this?", and importing it could mix two
    // Chrome profiles in one session.
    manager.getSelectedProfileId = () => null
    const body = OK_BODY

    const response = await post(body)

    expect(response.status).toBe(409)
    await expect(response.json()).resolves.toEqual({
      error: 'selection_unavailable',
      retryable: true
    })
    expect(acceptPacket).not.toHaveBeenCalled()
  })

  it('reports a source change under the packet as retryable', async () => {
    const body = OK_BODY
    acceptPacket.mockResolvedValueOnce({ accepted: false, reason: 'source_changed' })

    const response = await post(body)

    expect(response.status).toBe(409)
    await expect(response.json()).resolves.toEqual({
      error: 'source_changed',
      retryable: true
    })
  })

  it('marks a stale round as retryable and a disabled site as final', async () => {
    const body = OK_BODY

    acceptPacket.mockResolvedValueOnce({ accepted: false, reason: 'stale_round' })
    const stale = await post(body)
    expect(stale.status).toBe(409)
    await expect(stale.json()).resolves.toEqual({ error: 'stale_round', retryable: true })

    acceptPacket.mockResolvedValueOnce({ accepted: false, reason: 'target_disabled' })
    const disabled = await post(body)
    expect(disabled.status).toBe(403)
    await expect(disabled.json()).resolves.toEqual({
      error: 'target_disabled',
      retryable: false
    })
  })

  it('refuses the signed site list of a revoked profile before it registers again', async () => {
    manager.isProfileRevoked = () => true
    const response = await fetch(`http://127.0.0.1:${port}${SITE_LIST_PATH}`, {
      headers: { ...profileHeaders(), 'x-hmac-signature': sign(SITE_LIST_PATH) }
    })

    expect(response.status).toBe(403)
    await expect(response.json()).resolves.toEqual({
      error: PROFILE_REVOKED_ERROR,
      retryable: false
    })
    expect(manager.markExtensionSeen).not.toHaveBeenCalled()
    expect(manager.markExtensionPaired).not.toHaveBeenCalled()
  })

  it('refuses a signed cookie packet of a revoked profile', async () => {
    manager.isProfileRevoked = () => true
    const body = OK_BODY

    const response = await post(body)

    expect(response.status).toBe(403)
    await expect(response.json()).resolves.toEqual({
      error: PROFILE_REVOKED_ERROR,
      retryable: false
    })
    expect(acceptPacket).not.toHaveBeenCalled()
    expect(manager.markExtensionSeen).not.toHaveBeenCalled()
  })

  it('tells a revoked profile why in the health answer and issues a repair challenge', async () => {
    manager.isProfileRevoked = () => true
    manager.issueRepairChallenge = () => 'challenge-abc'

    const response = await fetch(`http://127.0.0.1:${port}/api/health`, {
      headers: profileHeaders()
    })

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toMatchObject({
      [PROFILE_REVOKED_ERROR]: true,
      repairChallenge: 'challenge-abc'
    })
    expect(manager.markExtensionSeen).not.toHaveBeenCalled()
  })

  it('gives a profile a signed custom name', async () => {
    const body = JSON.stringify({ name: '  Kişisel   Chrome ' })
    const signature = createHmac('sha256', SECRET)
      .update(`${PROFILE_ID}\n${PROFILE_NAME_PATH}\n${body}`)
      .digest('hex')

    const response = await fetch(`http://127.0.0.1:${port}${PROFILE_NAME_PATH}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...profileHeaders(),
        'x-hmac-signature': signature
      },
      body
    })

    expect(response.status).toBe(200)
    expect(manager.renameProfile).toHaveBeenCalledWith(PROFILE_ID, '  Kişisel   Chrome ')
    await expect(response.json()).resolves.toEqual({
      success: true,
      profileNumber: 1,
      profileName: null
    })
  })

  it('rejects a name change signed with another body', async () => {
    const body = JSON.stringify({ name: 'Yeni' })
    const signature = createHmac('sha256', SECRET)
      .update(`${PROFILE_ID}\n${PROFILE_NAME_PATH}\n${JSON.stringify({ name: 'Eski' })}`)
      .digest('hex')

    const response = await fetch(`http://127.0.0.1:${port}${PROFILE_NAME_PATH}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...profileHeaders(),
        'x-hmac-signature': signature
      },
      body
    })

    expect(response.status).toBe(401)
    expect(manager.renameProfile).not.toHaveBeenCalled()
  })

  it('repairs a revoked profile with the signed one-time challenge and marks it seen', async () => {
    manager.isProfileRevoked = () => true
    const body = JSON.stringify({ challenge: 'challenge-abc' })
    const signature = createHmac('sha256', SECRET)
      .update(`${PROFILE_ID}\n${PROFILE_REPAIR_PATH}\nchallenge-abc\n${body}`)
      .digest('hex')

    const response = await fetch(`http://127.0.0.1:${port}${PROFILE_REPAIR_PATH}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...profileHeaders(),
        'x-hmac-signature': signature,
        'x-protocol-version': '4'
      },
      body
    })

    expect(response.status).toBe(200)
    expect(manager.repairProfile).toHaveBeenCalledWith(PROFILE_ID, 'challenge-abc')
    expect(manager.markExtensionSeen).toHaveBeenCalledWith(PROFILE_ID)
    expect(manager.recordExtensionProtocolVersion).toHaveBeenCalledWith(PROFILE_ID, 4)
    expect(manager.markExtensionPaired).toHaveBeenCalledWith(PROFILE_ID)
    await expect(response.json()).resolves.toMatchObject({
      success: true,
      profileNumber: 2
    })
  })

  it('does not let an unauthenticated repair request clear the challenge throttle', async () => {
    manager.isProfileRevoked = () => true
    const issueRepairChallenge = vi.fn(() => 'challenge-abc')
    manager.issueRepairChallenge = issueRepairChallenge

    const first = await fetch(`http://127.0.0.1:${port}/api/health`, {
      headers: profileHeaders()
    })
    await expect(first.json()).resolves.toMatchObject({ repairChallenge: 'challenge-abc' })
    expect(issueRepairChallenge).toHaveBeenCalledTimes(1)

    const refused = await fetch(`http://127.0.0.1:${port}${PROFILE_REPAIR_PATH}`, {
      method: 'GET',
      headers: profileHeaders()
    })
    expect(refused.status).toBe(405)

    const unsigned = await fetch(`http://127.0.0.1:${port}${PROFILE_REPAIR_PATH}`, {
      method: 'POST',
      headers: { ...profileHeaders(), 'x-hmac-signature': 'a'.repeat(64) },
      body: JSON.stringify({ challenge: 'challenge-abc' })
    })
    expect(unsigned.status).toBe(401)

    const malformed = await fetch(`http://127.0.0.1:${port}${PROFILE_REPAIR_PATH}`, {
      method: 'POST',
      headers: profileHeaders(),
      body: '{'
    })
    expect(malformed.status).toBe(400)

    const second = await fetch(`http://127.0.0.1:${port}/api/health`, {
      headers: profileHeaders()
    })
    await expect(second.json()).resolves.toMatchObject({ repairChallenge: 'challenge-abc' })
    expect(issueRepairChallenge).toHaveBeenCalledTimes(1)

    manager.isProfileRevoked = () => false
    const healthy = await fetch(`http://127.0.0.1:${port}/api/health`, {
      headers: profileHeaders()
    })
    expect(healthy.status).toBe(200)

    manager.isProfileRevoked = () => true
    const third = await fetch(`http://127.0.0.1:${port}/api/health`, {
      headers: profileHeaders()
    })
    await expect(third.json()).resolves.toMatchObject({ repairChallenge: 'challenge-abc' })
    expect(issueRepairChallenge).toHaveBeenCalledTimes(1)
  })

  it('does not repair a revoked profile with an unsigned challenge', async () => {
    manager.isProfileRevoked = () => true
    const body = JSON.stringify({ challenge: 'challenge-abc' })

    const response = await fetch(`http://127.0.0.1:${port}${PROFILE_REPAIR_PATH}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...profileHeaders(),
        'x-hmac-signature': 'a'.repeat(64)
      },
      body
    })

    expect(response.status).toBe(401)
    expect(manager.repairProfile).not.toHaveBeenCalled()
  })

  it('answers a legacy extension with protocol 1 so it reports itself outdated', async () => {
    const signature = createHmac('sha256', SECRET).update(SITE_LIST_PATH).digest('hex')
    const response = await fetch(`http://127.0.0.1:${port}${SITE_LIST_PATH}`, {
      headers: { Origin: EXTENSION_ORIGIN, 'x-hmac-signature': signature }
    })

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toMatchObject({
      protocolVersion: 1,
      selectedProfileId: null
    })
  })
})
