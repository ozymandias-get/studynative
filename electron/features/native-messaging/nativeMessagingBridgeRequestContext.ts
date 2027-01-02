import type { IncomingMessage, ServerResponse } from 'http'

import type { StudyNativeEnvironment } from '../../../shared/constants/extensionRelease.js'
import {
  PROFILE_NAME_PATH,
  PROFILE_REPAIR_PATH,
  PROFILE_REVOKED_ERROR
} from '../../../shared/constants/siteSessionProtocol.js'
import { DEV_SERVER_ORIGIN } from '../../app/window/environment.js'
import { Logger } from '../../core/logger.js'
import {
  type BridgeRequestManager,
  readBoundedHttpBody,
  sendJson
} from './nativeMessagingBridgeIo.js'
import type { BridgeOriginPolicy } from './nativeMessagingOrigin.js'
import { isProfileId, normalizeProfileName } from './nativeMessagingProfiles.js'

export { doesSignatureMatch, requireManagerSignature, sendJson } from './nativeMessagingBridgeIo.js'

/** The headers that identify the Chrome profile an extension instance runs in. */
export const PROFILE_ID_HEADER = 'x-studynative-profile-id'
export const PROFILE_NAME_HEADER = 'x-studynative-profile-name'

/**
 * The header an extension uses to name its own build.
 *
 * The port range and the environment-specific userData folder already separate
 * the apps; the pinned origin is the same unified extension for both. This
 * header is a third, independent check: a request that says it comes from the
 * other environment is refused even if the origin check were ever
 * misconfigured. Legacy extensions without the header are accepted in both
 * environments for backward compatibility (the missing header skips this
 * check).
 */
export const ENVIRONMENT_HEADER = 'x-studynative-environment'

export function getOriginPolicy(manager: BridgeRequestManager): BridgeOriginPolicy {
  const environment = readManagerEnvironment(manager)
  const isDevEnvironment = environment === 'dev'
  return {
    expectedExtensionOrigin: manager.expectedExtensionOrigin ?? null,
    // The Vite origin is only needed while the renderer runs from the dev
    // server, and it stays the exact configured origin: "any localhost port"
    // is never allowed.
    allowedDevOrigins: isDevEnvironment && DEV_SERVER_ORIGIN ? [DEV_SERVER_ORIGIN] : [],
    isDev: isDevEnvironment
  }
}

/**
 * Which app this bridge belongs to.
 *
 * The manager resolves it from the process. A test double that does not carry
 * the field is the release bridge, which keeps the pinned-origin behaviour.
 */
export function readManagerEnvironment(manager: BridgeRequestManager): StudyNativeEnvironment {
  return manager.environment === 'dev' ? 'dev' : 'prod'
}

/** The build the extension says it is, or null when it says nothing. */
export function readDeclaredEnvironment(req: IncomingMessage): string | null {
  const raw = req.headers[ENVIRONMENT_HEADER as never]
  const value = Array.isArray(raw) ? raw[0] : raw
  if (typeof value !== 'string') return null
  const normalized = value.trim().toLowerCase()
  return normalized || null
}

export function rejectDisallowedOrigin(res: ServerResponse, origin: string | undefined): void {
  const safeOrigin = sanitizeLogText(origin || '(none)')
  Logger.warn(`[NativeMessaging] Rejected request from disallowed origin: ${safeOrigin}`)
  sendJson(res, 403, { error: 'Forbidden' })
}

/** Removes control characters and line breaks from untrusted log values. */
export function sanitizeLogText(value: string, maxLength = 256): string {
  let sanitized = ''
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0
    if (code < 0x20 || code === 0x7f || (code >= 0x80 && code <= 0x9f)) {
      sanitized += '?'
    } else {
      sanitized += character
    }
  }
  return sanitized.length > maxLength ? `${sanitized.slice(0, maxLength)}...` : sanitized
}

/**
 * The protocol version the extension names in its requests.
 *
 * The header is the extension's own answer to "which protocol do you speak?".
 * A request without it comes from an extension that predates the handshake.
 */
const MAX_PROTOCOL_VERSION = 1000

function readProtocolVersion(header: string | string[] | undefined): number | null {
  const raw = Array.isArray(header) ? header[0] : header
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!/^[0-9]+$/.test(trimmed)) return null
  const parsed = Number(trimmed)
  if (!Number.isSafeInteger(parsed) || parsed <= 0 || parsed > MAX_PROTOCOL_VERSION) return null
  return parsed
}

export interface RequestProfile {
  id: string | undefined
  name: string
}

/**
 * The Chrome profile that made the request.
 *
 * The id is generated and persisted by the extension itself; Chrome gives each
 * profile its own `chrome.storage.local`, so two profiles never share one. The
 * name is display data the user typed in the popup and is URL-encoded because
 * it may contain Turkish characters.
 */
const MAX_PROFILE_NAME_HEADER_LENGTH = 1024

export function readRequestProfile(req: IncomingMessage): RequestProfile {
  const rawId = req.headers[PROFILE_ID_HEADER as never]
  const idValue = Array.isArray(rawId) ? rawId[0] : rawId
  const id = isProfileId(idValue) ? idValue.trim() : undefined

  const rawName = req.headers[PROFILE_NAME_HEADER as never]
  const nameValue = Array.isArray(rawName) ? rawName[0] : rawName
  let name = ''
  if (
    typeof nameValue === 'string' &&
    nameValue.length > 0 &&
    nameValue.length <= MAX_PROFILE_NAME_HEADER_LENGTH
  ) {
    try {
      name = normalizeProfileName(decodeURIComponent(nameValue))
    } catch {
      name = ''
    }
  }
  return { id, name }
}

/**
 * What the extension signs.
 *
 * The profile id is part of the signed payload, so a captured request cannot
 * be relabelled as another profile without the pairing secret. This is not a
 * cryptographic identity between profiles: every paired copy holds the same
 * secret, which is why the selection check is enforced by the app.
 */
export function signingPayload(profileId: string, payload: string): string {
  return `${profileId}\n${payload}`
}

/**
 * Remembers the protocol version the extension reported.
 *
 * The manager holds it, so that the settings page can tell an extension that
 * is too old from one that is not there at all.
 */
function recordProtocolVersion(
  manager: BridgeRequestManager,
  req: IncomingMessage,
  profileId: string | undefined
): void {
  const version = readProtocolVersion(req.headers['x-protocol-version' as never])
  if (version === null) return
  manager.recordExtensionProtocolVersion?.(profileId, version)
}

/**
 * The signed-profile registration every bridge route runs once its signature
 * and revoked checks have passed, in this fixed order: liveness, protocol
 * version, then paired. The order is the contract — paired is the proof the
 * caller holds the pairing code, so it is recorded last, after the profile
 * may register itself.
 */
export async function markSignedProfileSeen(
  manager: BridgeRequestManager,
  req: IncomingMessage,
  profile: RequestProfile
): Promise<void> {
  // A request from the paired extension is the proof that the extension is
  // alive, so liveness is recorded before the protocol version and pairing.
  manager.markExtensionSeen?.(profile.id)
  recordProtocolVersion(manager, req, profile.id)
  await manager.markExtensionPaired?.(profile.id)
}

/** How often one revoked profile may write a warning to the log. */
const REVOKED_WARNING_INTERVAL_MS = 10 * 60 * 1000
const MAX_REVOKED_WARNING_ENTRIES = 128
const revokedWarningAt = new Map<string, number>()

/**
 * Refuses a signed request of a profile the user removed.
 *
 * This runs after the HMAC check, so the caller really is an extension copy
 * that holds the pairing code. It runs before any profile registration or
 * presence write, so a revoked id neither consumes a number nor becomes
 * connected again. An old extension that does not understand `profile_revoked`
 * keeps polling; the warning is throttled per profile so that retry loop cannot
 * fill the log.
 */
export function rejectRevokedProfile(
  manager: BridgeRequestManager,
  profile: RequestProfile,
  res: ServerResponse
): boolean {
  if (!profile.id || manager.isProfileRevoked?.(profile.id) !== true) return false
  const now = Date.now()
  const lastWarned = revokedWarningAt.get(profile.id) ?? 0
  if (now < lastWarned || now - lastWarned >= REVOKED_WARNING_INTERVAL_MS) {
    if (!revokedWarningAt.has(profile.id) && revokedWarningAt.size >= MAX_REVOKED_WARNING_ENTRIES) {
      const oldest = revokedWarningAt.entries().next().value
      if (oldest) revokedWarningAt.delete(oldest[0])
    }
    revokedWarningAt.delete(profile.id)
    revokedWarningAt.set(profile.id, now)
    Logger.warn('[NativeMessaging] Refused a request from a revoked Chrome profile')
  }
  sendJson(res, 403, { error: PROFILE_REVOKED_ERROR, retryable: false })
  return true
}

/** What a profile signs when it gives itself a custom name (or clears it). */
export function profileNameSigningPayload(profileId: string, body: string): string {
  return `${profileId}\n${PROFILE_NAME_PATH}\n${body}`
}

/** What a profile signs when it asks to be re-registered after a removal. */
export function profileRepairSigningPayload(
  profileId: string,
  challenge: string,
  body: string
): string {
  return `${profileId}\n${PROFILE_REPAIR_PATH}\n${challenge}\n${body}`
}

/** The largest body the small profile endpoints read. */
const MAX_PROFILE_BODY_SIZE = 16 * 1024

/** How long a small profile body may take to arrive. */
const PROFILE_BODY_TIMEOUT_MS = 10_000

/**
 * Reads one small JSON body.
 *
 * The profile endpoints carry a name or a challenge, never a cookie packet, so
 * a tiny limit is enough. The answer is already written when the body does not
 * fit or the client goes away; the caller only has to stop. Timers and
 * listeners are torn down on every path so a stalled or oversized request
 * cannot leak a socket listener or hang the handler.
 */
export async function readSmallBody(
  req: IncomingMessage,
  res: ServerResponse
): Promise<{ body: string } | { failed: true }> {
  const result = await readBoundedHttpBody(req, res, {
    maxBodySize: MAX_PROFILE_BODY_SIZE,
    timeoutMs: PROFILE_BODY_TIMEOUT_MS,
    destroyAfterOverflow: true
  })
  return 'body' in result ? { body: result.body } : { failed: true }
}

/** The number and name the site list answers for the requesting profile. */
export function readProfileIdentity(
  manager: BridgeRequestManager,
  profile: RequestProfile
): { profileNumber: number | null; profileName: string | null } {
  if (!profile.id) return { profileNumber: null, profileName: null }
  return {
    profileNumber: manager.getProfileNumber?.(profile.id) ?? null,
    profileName: manager.getProfileCustomName?.(profile.id) ?? null
  }
}

/** Exports the path constants, so the handler and the tests share one source. */
export { PROFILE_NAME_PATH, PROFILE_REPAIR_PATH, PROFILE_REVOKED_ERROR }
