/**
 * The packet the Chrome extension sends, as the bridge sees it.
 *
 * The packet arrives as untrusted JSON over the loopback bridge, so its shape
 * is checked here before any other module reads it: a packet has to name
 * exactly one site and carry a status the app knows, or it is refused whole.
 * The cookies inside it are spelled the way Chrome spells them; the one place
 * that difference is translated is this boundary, so neither the extension nor
 * the importer has to know the other's vocabulary.
 */
import type { ChromeExtensionCookie } from '@shared-core/types'

import {
  MAX_SITE_SESSION_STORAGE_ENTRIES,
  MAX_SITE_SESSION_STORAGE_KEY_LENGTH,
  MAX_SITE_SESSION_STORAGE_TOTAL_LENGTH,
  MAX_SITE_SESSION_STORAGE_VALUE_LENGTH
} from '../../../shared/constants/siteSessionStorage.js'
import type {
  CookiePacket,
  CookiePacketRejection,
  CookiePacketStatus,
  SiteSessionStoragePacket
} from './siteSessionCookieRouter.js'
import { normalizeCookieDomain } from './siteSessionCookies.js'
import type { ExternalBrowserCookie } from './siteSessionImporter.js'

/**
 * The wire vocabulary of the extension and the one of the importer differ.
 *
 * Chrome names the SameSite attribute in lower case (`no_restriction`), the
 * importer names it the way Electron does (`None`). The difference is
 * translated here, at the boundary, so that neither side has to know about
 * the other's spelling — and so that a cookie that arrives with an unknown
 * attribute keeps its default instead of silently changing meaning.
 */
const SAME_SITE_FROM_CHROME: Record<string, ExternalBrowserCookie['sameSite']> = {
  strict: 'Strict',
  lax: 'Lax',
  no_restriction: 'None',
  unspecified: 'Unspecified'
}

/** The importer's shape of a cookie the extension sent. */
export function toImporterCookie(cookie: ChromeExtensionCookie): ExternalBrowserCookie {
  const sameSite =
    cookie.sameSite && Object.hasOwn(SAME_SITE_FROM_CHROME, cookie.sameSite)
      ? SAME_SITE_FROM_CHROME[cookie.sameSite]
      : undefined
  return {
    name: cookie.name,
    value: cookie.value,
    domain: cookie.domain,
    path: cookie.path || '/',
    secure: !!cookie.secure,
    httpOnly: !!cookie.httpOnly,
    sameSite,
    expires: cookie.expires,
    // The Chrome cookies API reports `expirationDate` in seconds since epoch.
    ...(typeof cookie.expires === 'number' ? { expiresUnit: 'seconds' as const } : {})
  }
}

/** The outcome of a packet the extension sent. */
export interface SiteSessionPacketOutcome {
  /** Whether the app took the packet. A taken packet can still fail to import. */
  accepted: boolean
  reason?: CookiePacketRejection
  imported?: number
  failed?: number
  /**
   * Whether the import actually wrote a verified session.
   *
   * `accepted` says the packet passed the routing checks; this says the
   * session was written and flushed. The HTTP layer reports them separately so
   * a failed import is not mistaken for a successful transfer.
   */
  importSucceeded?: boolean
  /** Whether a partial import was rolled back. */
  rolledBack?: boolean
  /** Whether the rollback itself failed and the session is now quarantined. */
  rollbackFailed?: boolean
  /** How many allowlisted storage entries were written. */
  storageWritten?: number
  /** Whether the storage part of the packet failed. */
  storageFailed?: boolean
  /** Whether the storage result could not be proven. */
  storageUncertain?: boolean
  /** Whether a failed storage rollback left the partition unverified. */
  storageRollbackFailed?: boolean
  /** Whether sending the same packet again could reasonably succeed. */
  retryable?: boolean
  /** Stale cookies kept because the removal API could not target them safely. */
  staleCookiesKept?: number
}

const COOKIE_PACKET_STATUSES: ReadonlySet<string> = new Set([
  'ok',
  'no_cookies',
  'permission_missing'
])

/** The SameSite values Chrome reports. */
const SAME_SITE_VALUES: ReadonlySet<string> = new Set([
  'strict',
  'lax',
  'no_restriction',
  'unspecified'
])

/**
 * The largest number of cookies one packet may carry.
 *
 * The bridge already bounds the request body (512 KB). A shared site domain
 * (for example `.google.com`) can hold well over 500 cookies in a real browser
 * profile, so this bound stays above realistic jars while still limiting a
 * packet of tiny cookies; the body limit remains the hard memory bound.
 */
const MAX_COOKIES_PER_PACKET = 5000

/**
 * CTLs and the delimiters Chromium's ParsedCookie::IsValidCookieName rejects.
 * Spaces, commas and brackets are legal cookie-name octets.
 */
const INVALID_COOKIE_NAME_PATTERN = /[\x00-\x1f\x7f;=]/
/** Control characters and separators forbidden in a cookie value. */
const INVALID_COOKIE_VALUE_PATTERN = /[\x00-\x1f\x7f;]/

/**
 * Whether an empty cookie name is unambiguous.
 *
 * Chromium accepts an empty name for a non-empty `=value` cookie, but an
 * empty name whose value is empty or contains `=` cannot be told apart from a
 * malformed pair safely. The payload builder trims the name, so a name that is
 * blank after trimming follows the same rule.
 */
function hasValidCookieNameAndValue(name: string, value: string): boolean {
  if (INVALID_COOKIE_NAME_PATTERN.test(name)) return false
  if (name.trim().length > 0) return true
  return value.length > 0 && !value.includes('=')
}

/** A cookie of the shape the extension sends. */
function isBrowserCookie(value: unknown): value is ChromeExtensionCookie {
  if (typeof value !== 'object' || value === null) return false
  const cookie = value as Partial<ChromeExtensionCookie>
  if (typeof cookie.name !== 'string' || typeof cookie.value !== 'string') return false
  if (!hasValidCookieNameAndValue(cookie.name, cookie.value)) return false
  if (INVALID_COOKIE_VALUE_PATTERN.test(cookie.value)) return false
  if (typeof cookie.domain !== 'string' || normalizeCookieDomain(cookie.domain) === null) {
    return false
  }
  if (
    cookie.path !== undefined &&
    (typeof cookie.path !== 'string' ||
      !cookie.path.startsWith('/') ||
      /[\x00-\x1f\x7f?#]/.test(cookie.path))
  ) {
    return false
  }
  if (cookie.secure !== undefined && typeof cookie.secure !== 'boolean') return false
  if (cookie.httpOnly !== undefined && typeof cookie.httpOnly !== 'boolean') return false
  if (
    cookie.expires !== undefined &&
    (typeof cookie.expires !== 'number' || !Number.isFinite(cookie.expires) || cookie.expires < 0)
  ) {
    return false
  }
  if (cookie.sameSite !== undefined && !SAME_SITE_VALUES.has(cookie.sameSite)) return false
  // SameSite=None cookies must carry Secure; Electron refuses the write and
  // the import would roll back the whole packet otherwise.
  if (cookie.sameSite === 'no_restriction' && cookie.secure !== true) return false
  return true
}

/**
 * Reads the optional storage payload of a packet.
 *
 * The extension is not trusted with the shape of this data: a malformed or
 * oversized entry refuses the whole packet. The per-site key allowlist is
 * applied later, where the target is known; this layer only bounds the data so
 * an oversized body cannot reach the storage writer.
 */
function parseStoragePayload(value: unknown): SiteSessionStoragePacket | null | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'object' || value === null) return null
  const candidate = value as { local?: unknown; incomplete?: unknown }
  if (!Array.isArray(candidate.local)) return null
  if (candidate.incomplete !== undefined && typeof candidate.incomplete !== 'boolean') return null
  if (candidate.local.length > MAX_SITE_SESSION_STORAGE_ENTRIES) return null

  const prohibited = new Set(['__proto__', 'constructor', 'prototype'])
  const seen = new Set<string>()
  const local: SiteSessionStoragePacket['local'] = []
  let totalBytes = 0
  for (const entry of candidate.local) {
    if (typeof entry !== 'object' || entry === null) return null
    const key = (entry as { key?: unknown }).key
    const entryValue = (entry as { value?: unknown }).value
    if (typeof key !== 'string' || typeof entryValue !== 'string') return null
    if (!key || prohibited.has(key) || seen.has(key)) return null
    const keyBytes = Buffer.byteLength(key, 'utf8')
    const valueBytes = Buffer.byteLength(entryValue, 'utf8')
    if (keyBytes > MAX_SITE_SESSION_STORAGE_KEY_LENGTH) return null
    if (valueBytes > MAX_SITE_SESSION_STORAGE_VALUE_LENGTH) return null
    totalBytes += keyBytes + valueBytes
    if (totalBytes > MAX_SITE_SESSION_STORAGE_TOTAL_LENGTH) return null
    seen.add(key)
    local.push({ key, value: entryValue })
  }

  return { local, ...(candidate.incomplete === true ? { incomplete: true } : {}) }
}

/**
 * Reads a cookie packet out of an untrusted body.
 *
 * Every field is checked before it reaches the rest of the app: a packet has
 * to name exactly one site and carry a status the app knows. A packet that
 * does not is refused here rather than deeper in.
 */
export function parseSiteSessionPacket(body: string): CookiePacket | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(body)
  } catch {
    return null
  }

  if (typeof parsed !== 'object' || parsed === null) return null
  const candidate = parsed as {
    targetId?: unknown
    status?: unknown
    cookies?: unknown
  }
  if (typeof candidate.targetId !== 'string' || candidate.targetId.length === 0) return null
  if (typeof candidate.status !== 'string' || !COOKIE_PACKET_STATUSES.has(candidate.status)) {
    return null
  }
  if (!Array.isArray(candidate.cookies)) return null
  if (candidate.cookies.length > MAX_COOKIES_PER_PACKET) return null

  const cookies = candidate.cookies.filter(isBrowserCookie)
  if (cookies.length !== candidate.cookies.length) return null

  const storage = parseStoragePayload((candidate as { storage?: unknown }).storage)
  if (storage === null) return null

  return {
    targetId: candidate.targetId,
    status: candidate.status as CookiePacketStatus,
    cookies,
    ...(storage ? { storage } : {})
  }
}
