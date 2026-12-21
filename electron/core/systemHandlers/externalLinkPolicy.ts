/**
 * Which URLs the app is willing to hand to the operating system.
 *
 * `shell.openExternal` is a one-way door: whatever it accepts, the OS will open
 * with the user's default handler. The renderer is therefore not trusted to
 * have filtered the URL, and every rejection rule lives here as a pure decision
 * so it can be unit-tested without booting Electron.
 *
 * Rules, in order:
 *   1. no control characters, no protocol-relative `//host` (inherits our scheme)
 *   2. no embedded credentials
 *   3. only `https:` and `mailto:`
 *   4. `https:` must name a real public-looking host — a bare IPv4 literal, a
 *      loopback name or a TLD-less host is refused, because those are the shapes
 *      a redirect to a local service arrives in.
 */

import { getErrorMessage } from '../../core/coreHelpers.js'

const FORBIDDEN_PATTERN =
  /[\x00-\x1f\x7f-\x9f\u00ad\u061c\u200b-\u200f\u2028\u2029\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/
const IPV4_LITERAL = /^(?:\d{1,3}\.){3}\d{1,3}$/
const ALLOWED_PROTOCOLS = ['https:', 'mailto:'] as const

/**
 * `rejected` is an ordinary policy denial and is silent. `unparsable` means the
 * URL constructor itself refused the string; the caller reports that as an
 * error, because it is a caller bug rather than a hostile input.
 */
export type ExternalLinkDecision =
  | { allowed: true; url: string }
  | { allowed: false; reason: 'rejected' | 'unparsable'; parseError?: string }

const REJECTED: ExternalLinkDecision = { allowed: false, reason: 'rejected' }

/** Matches the `scheme://authority` shape closely enough to spot userinfo syntax
 *  even when the URL parser refuses the whole string (e.g. an embedded space). */
function hasEmbeddedCredentialsSyntax(rawUrl: string): boolean {
  const authorityMatch = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/([^/?#]*)/.exec(rawUrl)
  if (!authorityMatch) return false
  return authorityMatch[1].lastIndexOf('@') > 0
}

/** Exact loopback hosts accepted as the local app's dev-server exception. */
export function isLoopbackHostname(hostname: string): boolean {
  const host = hostname.replaceAll(/^\[|\]$/g, '').toLowerCase()
  return host === 'localhost' || host === '127.0.0.1' || host === '::1'
}

export function resolveExternalLink(rawUrl: unknown): ExternalLinkDecision {
  if (!rawUrl || typeof rawUrl !== 'string') return REJECTED

  if (FORBIDDEN_PATTERN.test(rawUrl)) return REJECTED
  const trimmedUrl = rawUrl.trim()
  if (!trimmedUrl) return REJECTED
  if (trimmedUrl.startsWith('//')) return REJECTED
  const normalizedPrefix = trimmedUrl.toLowerCase()

  let parsedUrl: URL
  try {
    parsedUrl = new URL(trimmedUrl)
  } catch (error) {
    if (!normalizedPrefix.startsWith('mailto:') && hasEmbeddedCredentialsSyntax(trimmedUrl)) {
      return REJECTED
    }
    return {
      allowed: false,
      reason: 'unparsable',
      parseError: getErrorMessage(error)
    }
  }

  if (parsedUrl.protocol !== 'mailto:' && (parsedUrl.username || parsedUrl.password)) {
    return REJECTED
  }
  if (!(ALLOWED_PROTOCOLS as readonly string[]).includes(parsedUrl.protocol)) return REJECTED

  // The parsed protocol is authoritative for `HTTP:`-style casing; the raw prefix
  // check additionally refuses anything the parser was lenient about. Compare the
  // trimmed prefix case-insensitively so valid `HTTPS://...` / `MAILTO:...` and
  // leading whitespace are not rejected.
  const hasRawProtocolMatch = ALLOWED_PROTOCOLS.some((protocol) =>
    normalizedPrefix.startsWith(protocol)
  )
  if (!hasRawProtocolMatch) return REJECTED

  if (parsedUrl.protocol === 'https:') {
    const host = parsedUrl.hostname.toLowerCase().replace(/\.+$/, '')
    if (!host) return REJECTED
    // URL.hostname keeps brackets for IPv6 literals ("[::1]", "[::ffff:127.0.0.1]").
    if (host.startsWith('[')) return REJECTED
    if (IPV4_LITERAL.test(host)) return REJECTED
    if (isLoopbackHostname(host) || host.endsWith('.localhost')) {
      return REJECTED
    }
    if (!host.includes('.')) return REJECTED
  }

  return { allowed: true, url: parsedUrl.toString() }
}
