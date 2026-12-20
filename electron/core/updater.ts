import { app, net } from 'electron'

import { failure, success } from '../../shared/lib/typedIpc.js'
import type { UpdateCheckResult } from '../../shared/types/system.js'
import { APP_CONFIG } from '../app/constants.js'
import { hasTrustedIpcSender } from './ipcSecurity.js'
import { Logger } from './logger.js'
import { registerIpcHandler } from './typedIpcMain.js'

type LatestRelease = {
  version: string
  body: string
  htmlUrl?: string
  releaseName?: string
}

type LatestReleaseResult = LatestRelease | { error: string }

let updateInfo: LatestRelease | null = null
/**
 * The check that is currently running.
 *
 * A second request while the network call is in flight joins this promise
 * instead of receiving an early `{ available: false, cached: true }`, which
 * the UI would treat as a completed negative result.
 */
let pendingCheck: Promise<UpdateCheckResult> | null = null
let lastCheckTime: number | null = null
const CHECK_DEBOUNCE_MS = 5000

/**
 * Semver comparison helper (including prerelease precedence).
 */
function parseSemver(version: string): { core: number[]; prerelease: string[] } | null {
  if (!version) return null
  const withoutPrefix = version.trim().replace(/^v/i, '').split('+')[0]
  if (!withoutPrefix) return null
  const dashIndex = withoutPrefix.indexOf('-')
  const corePart = dashIndex === -1 ? withoutPrefix : withoutPrefix.slice(0, dashIndex)
  const prereleasePart = dashIndex === -1 ? '' : withoutPrefix.slice(dashIndex + 1)
  return {
    core: corePart.split('.').map((part) => {
      const parsed = Number.parseInt(part, 10)
      return Number.isNaN(parsed) ? 0 : parsed
    }),
    prerelease: prereleasePart ? prereleasePart.split('.') : []
  }
}

function comparePrereleaseIdentifiers(remote: string, current: string): number {
  const isRemoteNumeric = /^\d+$/.test(remote)
  const isCurrentNumeric = /^\d+$/.test(current)
  if (isRemoteNumeric && isCurrentNumeric) {
    const r = Number.parseInt(remote, 10)
    const c = Number.parseInt(current, 10)
    return r === c ? 0 : r > c ? 1 : -1
  }
  if (isRemoteNumeric !== isCurrentNumeric) {
    // Semver: numeric identifiers always have lower precedence than non-numeric.
    return isRemoteNumeric ? -1 : 1
  }
  return remote === current ? 0 : remote > current ? 1 : -1
}

function isNewer(remote: string, current: string): boolean {
  const r = parseSemver(remote)
  const c = parseSemver(current)
  if (!r || !c) return false

  for (let i = 0; i < Math.max(r.core.length, c.core.length); i++) {
    const rVal = r.core[i] ?? 0
    const cVal = c.core[i] ?? 0

    if (rVal > cVal) return true
    if (rVal < cVal) return false
  }

  // Same core version: a stable release is newer than any prerelease of it.
  if (r.prerelease.length === 0 && c.prerelease.length === 0) return false
  if (r.prerelease.length === 0) return true
  if (c.prerelease.length === 0) return false

  const length = Math.max(r.prerelease.length, c.prerelease.length)
  for (let i = 0; i < length; i++) {
    const rId = r.prerelease[i]
    const cId = c.prerelease[i]
    if (rId === undefined) return false
    if (cId === undefined) return true
    const compared = comparePrereleaseIdentifiers(rId, cId)
    if (compared !== 0) return compared > 0
  }
  return false
}

type ReleasePayload = {
  tag_name?: string
  name?: string
  body?: string
  html_url?: string
}

function parseReleasePayload(raw: unknown): LatestReleaseResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { error: 'Invalid release data' }
  }
  const release = raw as ReleasePayload
  if (typeof release.tag_name !== 'string' || !release.tag_name.trim()) {
    return { error: 'Invalid release data' }
  }
  if (release.name !== undefined && typeof release.name !== 'string') {
    return { error: 'Invalid release data' }
  }
  if (release.body !== undefined && typeof release.body !== 'string') {
    return { error: 'Invalid release data' }
  }
  let parsedHtmlUrl: string | undefined
  if (release.html_url !== undefined) {
    if (typeof release.html_url !== 'string') return { error: 'Invalid release data' }
    try {
      const parsedUrl = new URL(release.html_url)
      const { OWNER, REPO } = APP_CONFIG.GITHUB
      const expectedPath = `/${OWNER}/${REPO}`
      const normalizedPath = parsedUrl.pathname.toLowerCase()
      const expectedPathLower = expectedPath.toLowerCase()
      const hasExpectedRepoPath =
        normalizedPath === expectedPathLower || normalizedPath.startsWith(`${expectedPathLower}/`)
      if (
        parsedUrl.protocol !== 'https:' ||
        parsedUrl.hostname !== 'github.com' ||
        parsedUrl.port !== '' ||
        parsedUrl.username !== '' ||
        parsedUrl.password !== '' ||
        !hasExpectedRepoPath
      ) {
        return { error: 'Invalid release data' }
      }
      parsedHtmlUrl = release.html_url
    } catch {
      return { error: 'Invalid release data' }
    }
  }
  return {
    version: release.tag_name,
    releaseName: release.name || release.tag_name,
    body: release.body || 'New version available.',
    ...(parsedHtmlUrl ? { htmlUrl: parsedHtmlUrl } : {})
  }
}

async function getLatestRelease(): Promise<LatestReleaseResult> {
  const { OWNER, REPO } = APP_CONFIG.GITHUB
  const url = `https://api.github.com/repos/${OWNER}/${REPO}/releases/latest`
  const MAX_RELEASE_RESPONSE_BYTES = 2 * 1024 * 1024

  let response: globalThis.Response
  try {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 12000)
    if (typeof timeoutId.unref === 'function') timeoutId.unref()
    try {
      response = await globalThis.fetch(url, {
        headers: {
          'User-Agent': `Electron-App/${app.getVersion()}`, // Generic UA to avoid GitHub blocking
          Accept: 'application/vnd.github.v3+json'
        },
        signal: controller.signal
      })
    } finally {
      clearTimeout(timeoutId)
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    Logger.warn(`[Updater] Network error:`, message)

    // Fallback path must be time-bounded too: an unbounded request that
    // neither responds nor errors would leave the IPC handler (and the
    // `isChecking` guard) stuck forever, disabling update checks.
    return new Promise((resolve) => {
      let isSettled = false
      const settle = (result: LatestReleaseResult) => {
        if (isSettled) return
        isSettled = true
        clearTimeout(fallbackTimeoutId)
        resolve(result)
      }

      const request = net.request(url)
      const fallbackTimeoutId = setTimeout(() => {
        try {
          request.abort()
        } catch {
          // Request may already be destroyed.
        }
        settle({ error: 'Fallback request timed out' })
      }, 12000)
      if (typeof fallbackTimeoutId.unref === 'function') fallbackTimeoutId.unref()

      request.setHeader('Accept', 'application/vnd.github.v3+json')
      request.setHeader('User-Agent', `Electron-App/${app.getVersion()}`)
      request.on('response', (response) => {
        const chunks: Buffer[] = []
        let receivedBytes = 0
        let isBodyTooLarge = false
        response.on('data', (chunk: Buffer | Uint8Array | string) => {
          if (isSettled || isBodyTooLarge) return
          const bytes = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : Buffer.from(chunk)
          receivedBytes += bytes.length
          if (receivedBytes > MAX_RELEASE_RESPONSE_BYTES) {
            isBodyTooLarge = true
            chunks.length = 0
            try {
              request.abort()
            } catch {
              // Request may already be destroyed.
            }
            settle({ error: 'Fallback response too large' })
            return
          }
          chunks.push(bytes)
        })
        response.on('error', (error) => {
          settle({ error: error.message })
        })
        response.on('aborted', () => {
          settle({ error: 'Fallback response aborted' })
        })
        response.on('end', () => {
          if (isSettled) return
          try {
            if (response.statusCode !== 200) {
              settle({ error: `HTTP ${response.statusCode}` })
            } else {
              const contentType = response.headers?.['content-type']
              const contentTypeValue = Array.isArray(contentType)
                ? contentType.join(',')
                : contentType
              if (
                typeof contentTypeValue !== 'string' ||
                !/(application\/json|application\/vnd\.github|\+json)/i.test(contentTypeValue)
              ) {
                settle({ error: 'Unexpected content type' })
                return
              }
              // Decode after concatenating bytes so a multi-byte UTF-8 character
              // split across chunks is not corrupted by string concatenation.
              const data = Buffer.concat(chunks).toString('utf8')
              settle(parseReleasePayload(JSON.parse(data)))
            }
          } catch {
            settle({ error: 'Parse error' })
          }
        })
      })
      request.on('error', (error) => {
        settle({ error: error.message })
      })
      request.end()
    })
  }

  if (!response.ok) {
    Logger.warn(`[Updater] Fetch failed: ${response.status} ${response.statusText}`)
    return { error: `HTTP ${response.status}` }
  }

  try {
    return parseReleasePayload(await response.json())
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    Logger.warn('[Updater] Invalid release JSON:', message)
    return { error: 'Parse error' }
  }
}

async function runUpdateCheck(): Promise<UpdateCheckResult> {
  try {
    const latest = await getLatestRelease()

    if ('error' in latest) {
      Logger.warn('[Updater] Check failed:', latest.error)
      return { available: false, error: latest.error }
    }

    const currentVersion = app.getVersion()
    if (isNewer(latest.version, currentVersion)) {
      updateInfo = latest
      return {
        available: true,
        version: latest.version,
        releaseNotes: latest.body || ''
      }
    }

    updateInfo = null
    return { available: false }
  } catch (catastrophicError) {
    const message =
      catastrophicError instanceof Error ? catastrophicError.message : String(catastrophicError)
    Logger.error('[Updater] Catastrophic error:', message)
    return { available: false, error: message }
  }
}

export function initUpdater() {
  const { IPC_CHANNELS } = APP_CONFIG

  registerIpcHandler(
    IPC_CHANNELS.CHECK_FOR_UPDATES,
    async (_event) => {
      const now = Date.now()
      const elapsed = lastCheckTime === null ? null : now - lastCheckTime
      if (!pendingCheck && elapsed !== null && elapsed >= 0 && elapsed < CHECK_DEBOUNCE_MS) {
        return success(
          updateInfo
            ? {
                available: true,
                version: updateInfo.version,
                releaseNotes: updateInfo.body,
                cached: true
              }
            : { available: false, cached: true }
        )
      }

      if (!pendingCheck) {
        pendingCheck = runUpdateCheck()
          .then((result) => {
            // Only a completed check may arm the debounce: a network/HTTP/parse
            // failure must be retryable right away, not cached as "no update".
            if (result.error === undefined) lastCheckTime = Date.now()
            return result
          })
          .finally(() => {
            pendingCheck = null
          })
      }

      const check = pendingCheck
      return success(await check)
    },
    hasTrustedIpcSender,
    failure('unauthorized', 'Unauthorized')
  )

  registerIpcHandler(
    IPC_CHANNELS.GET_APP_VERSION,
    () => {
      return success(app.getVersion())
    },
    hasTrustedIpcSender,
    failure('unauthorized', 'Not authorized')
  )
}
