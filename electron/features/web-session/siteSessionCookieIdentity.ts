/**
 * What a cookie is, on the way between the browser and a session.
 *
 * The importer, the stale cleanup and the rollback all have to agree on when
 * two cookies are the same one. That answer is here: a cookie's identity is
 * its host, its name, its path and its scope (host-only or domain-wide), and
 * the two sides of the transfer spell some of those differently. The payload a
 * cookie is written as — the scheme, the domain and the expiry — is built here
 * too, because getting it wrong is what turns a host-only cookie into a
 * domain-wide one.
 */
import { domainHost, isCookieDomainAllowed, normalizeCookieDomain } from './siteSessionCookies.js'

/** A cookie as the Chrome extension reports it. */
export interface ExternalBrowserCookie {
  name: string
  value: string
  domain: string
  path?: string
  secure?: boolean
  httpOnly?: boolean
  sameSite?: 'Strict' | 'Lax' | 'None' | 'Unspecified'
  expires?: number
  /**
   * Unit of `expires`.
   *
   * The protocol (Chrome cookies API and Electron cookies API) uses Unix
   * seconds. Callers that hand over a legacy millisecond value can say so
   * explicitly; an untagged value keeps the compatibility heuristic.
   */
  expiresUnit?: 'seconds' | 'milliseconds'
}

/**
 * The scope of a cookie: a host-only cookie or a domain-wide one.
 *
 * The scope is part of the identity of a cookie: a host-only cookie and a
 * domain-wide cookie of the same name and path are two different cookies, and
 * Chromium sends both of them.
 */
type CookieScope = 'host' | 'domain'

/**
 * The scope of a cookie the browser sends.
 *
 * The browser marks a domain-wide cookie with a leading dot in its domain; a
 * host-only cookie carries the bare host.
 */
export function packetScope(domain: string): CookieScope {
  return domain.startsWith('.') ? 'domain' : 'host'
}

/**
 * The scope of a cookie the session holds.
 *
 * Electron reports the scope in `hostOnly`. When the flag is missing the two
 * scopes cannot be told apart, and the caller keeps the cookie rather than
 * deleting a session the user may still need.
 */
export function sessionScope(cookie: Electron.Cookie): CookieScope | 'unknown' {
  if (cookie.hostOnly === true) return 'host'
  if (cookie.hostOnly === false) return 'domain'
  return 'unknown'
}

/**
 * The identity of a cookie inside a session: host, name and path.
 *
 * The host drops the leading dot of the domain, because the scope carries that
 * difference on its own and the two sides of the transfer do not have to
 * agree on how they spell it.
 */
/**
 * The identity of a cookie including its scope.
 *
 * The fields are encoded as one JSON array so a delimiter inside a name or
 * path cannot make two different cookies produce the same key.
 */
export function cookieKey(
  host: string,
  name: string | undefined,
  path: string | undefined,
  scope: CookieScope
): string {
  return JSON.stringify([host, (name ?? '').trim(), path || '/', scope])
}

/** The identity of a browser-reported cookie. */
export function externalCookieKey(cookie: ExternalBrowserCookie): string {
  const domain = normalizeCookieDomain(cookie.domain) ?? ''
  return cookieKey(domainHost(domain), cookie.name, cookie.path, packetScope(domain))
}

/** The identity of a cookie already in the target session. */
export function electronCookieKey(cookie: Electron.Cookie): string | null {
  const host = domainHost(normalizeCookieDomain(cookie.domain) ?? '')
  const scope = sessionScope(cookie)
  if (!host || scope === 'unknown') return null
  return cookieKey(host, cookie.name, cookie.path, scope)
}

/** The domain of an Electron cookie with its original scope preserved. */
function externalCookieDomain(cookie: Electron.Cookie): string {
  const domain = cookie.domain ?? ''
  if (cookie.hostOnly === true) return domainHost(domain)
  if (cookie.hostOnly === false) return domain ? `.${domainHost(domain)}` : ''
  // The session did not report the scope: keep the domain (including a leading
  // dot) exactly as reported instead of narrowing a domain cookie to host-only.
  return domain
}

/** Rewrites an Electron cookie as the browser-shaped cookie the importer reads. */
export function toExternalCookie(cookie: Electron.Cookie): ExternalBrowserCookie {
  return {
    name: cookie.name,
    value: cookie.value,
    domain: externalCookieDomain(cookie),
    path: cookie.path,
    secure: cookie.secure,
    httpOnly: cookie.httpOnly,
    sameSite:
      cookie.sameSite === 'lax'
        ? 'Lax'
        : cookie.sameSite === 'strict'
          ? 'Strict'
          : cookie.sameSite === 'no_restriction'
            ? 'None'
            : 'Unspecified',
    expires: cookie.expirationDate,
    // Electron's `expirationDate` is seconds since the Unix epoch.
    ...(typeof cookie.expirationDate === 'number' ? { expiresUnit: 'seconds' as const } : {})
  }
}

function normalizeSameSite(
  sameSite: ExternalBrowserCookie['sameSite']
): Electron.CookiesSetDetails['sameSite'] {
  if (sameSite === 'Lax') return 'lax'
  if (sameSite === 'Strict') return 'strict'
  if (sameSite === 'None') return 'no_restriction'
  return 'unspecified'
}

/**
 * One spelling for both SameSite vocabularies.
 *
 * An import writes with the browser's word (`None`) while the session reports
 * Electron's (`no_restriction`). Comparing the raw values makes every
 * `SameSite=None` cookie look unrestored, so a rollback verification has to
 * fold both sides into this vocabulary first.
 */
export function canonicalSameSite(value: unknown): 'none' | 'lax' | 'strict' | 'unspecified' {
  const raw = String(value ?? 'unspecified').toLowerCase()
  if (raw === 'none' || raw === 'no_restriction') return 'none'
  if (raw === 'lax') return 'lax'
  if (raw === 'strict') return 'strict'
  return 'unspecified'
}

/** Whether a SameSite value is one the packet parser or Electron reports. */
function isKnownSameSite(value: unknown): boolean {
  return (
    value === 'Strict' ||
    value === 'Lax' ||
    value === 'None' ||
    value === 'Unspecified' ||
    value === 'strict' ||
    value === 'lax' ||
    value === 'no_restriction' ||
    value === 'unspecified'
  )
}

/**
 * The Electron payload of a browser cookie, or null when the cookie cannot be
 * written.
 *
 * A null payload is a refusal: the cookie carries no usable name, or it is
 * not one of the site's own cookies.
 */
export function buildElectronCookiePayload(
  cookie: ExternalBrowserCookie,
  allowedDomains: readonly string[]
): Electron.CookiesSetDetails | null {
  const domain = normalizeCookieDomain(cookie.domain)
  if (typeof cookie.name !== 'string') return null
  if (/[\x00-\x1f\x7f;=]/.test(cookie.name)) return null
  const name = cookie.name.trim()
  if (!domain) return null
  if (!isCookieDomainAllowed(domain, allowedDomains)) return null
  if (typeof cookie.value !== 'string') return null
  if (/[\x00-\x1f\x7f;]/.test(cookie.value)) return null
  if (cookie.secure !== undefined && typeof cookie.secure !== 'boolean') return null
  if (cookie.httpOnly !== undefined && typeof cookie.httpOnly !== 'boolean') return null
  if (
    cookie.expires !== undefined &&
    (typeof cookie.expires !== 'number' || !Number.isFinite(cookie.expires) || cookie.expires < 0)
  ) {
    return null
  }
  if (cookie.sameSite !== undefined && !isKnownSameSite(cookie.sameSite)) return null
  // Chromium allows an empty cookie name for a non-empty value, but an empty
  // value or a value containing '=' cannot be represented without ambiguity.
  if (name.length === 0 && (cookie.value.length === 0 || cookie.value.includes('='))) return null
  if (canonicalSameSite(cookie.sameSite) === 'none' && cookie.secure !== true) return null

  const host = domainHost(domain)
  if (!host) return null
  if (
    cookie.path !== undefined &&
    (typeof cookie.path !== 'string' ||
      !cookie.path.startsWith('/') ||
      /[\x00-\x1f\x7f?#]/.test(cookie.path))
  ) {
    return null
  }
  const cookiePath = cookie.path || '/'
  const payload: Electron.CookiesSetDetails = {
    url: `${cookie.secure ? 'https' : 'http'}://${host}${cookiePath}`,
    name,
    value: cookie.value,
    path: cookiePath,
    secure: !!cookie.secure,
    httpOnly: !!cookie.httpOnly,
    sameSite: normalizeSameSite(cookie.sameSite)
  }

  // Electron normalises an explicit domain with a leading dot, which turns
  // host-only cookies into domain cookies. Preserve host-only cookies by
  // omitting `domain` unless the source cookie was already scoped broadly.
  if (domain.startsWith('.')) {
    payload.domain = domain
  }

  if (typeof cookie.expires === 'number' && Number.isFinite(cookie.expires) && cookie.expires > 0) {
    // The protocol carries Unix seconds (Chrome and Electron cookies APIs both
    // use seconds). Legacy untagged millisecond values are only converted inside
    // a plausible millisecond range, and never above the largest representable
    // seconds timestamp, so a very far-future seconds value is not shrunk 1000x.
    const maxSecondsTimestamp = 8_640_000_000_000
    const isLegacyMilliseconds =
      cookie.expiresUnit !== 'seconds' &&
      cookie.expiresUnit !== 'milliseconds' &&
      cookie.expires > 1e12 &&
      cookie.expires <= maxSecondsTimestamp
    const expires =
      cookie.expiresUnit === 'milliseconds' || isLegacyMilliseconds
        ? Math.floor(cookie.expires / 1000)
        : Math.floor(cookie.expires)
    payload.expirationDate = expires
  }

  return payload
}
