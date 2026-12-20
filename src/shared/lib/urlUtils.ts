/**
 * Single source of truth for URL parsing and protocol allow-listing.
 * Security-relevant: every user/remote supplied URL must pass through one of
 * these helpers before being opened or rendered.
 */

const HTTP_PROTOCOLS: readonly string[] = ['http:', 'https:']

type UrlValidationResult = 'ok' | 'invalid_format' | 'protocol_not_allowed'

/** Longest URL input accepted before parsing starts. */
const MAX_URL_LENGTH = 8192
/** Control/whitespace characters that may not appear in the scheme portion. */
const FORBIDDEN_SCHEME_PATTERN =
  /[\u0000-\u0020\u007f-\u00a0\u00ad\u2000-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/

interface UrlParseOutcome {
  status: UrlValidationResult
  url: URL | null
}

/**
 * Shared input guard for every URL parser here.
 *
 * WHATWG URL strips ASCII tab/LF/CR before parsing, so `"jav\tascript:..."` would
 * otherwise normalize to `"javascript:..."` and rely solely on the protocol
 * check below. Reject any control/whitespace inside the scheme portion and cap
 * the input length so validation and parsing classify the same way.
 */
function normalizeUrlInput(rawUrl: string): string | null {
  if (typeof rawUrl !== 'string') return null
  const trimmed = rawUrl.trim()
  if (trimmed.length === 0 || trimmed.length > MAX_URL_LENGTH) return null
  if (FORBIDDEN_SCHEME_PATTERN.test(trimmed.split(':')[0])) return null
  return trimmed
}

/** Parses once and classifies the result against the allow-list. */
function parseUrlWithStatus(rawUrl: string, allowedProtocols: readonly string[]): UrlParseOutcome {
  const trimmed = normalizeUrlInput(rawUrl)
  if (trimmed === null) return { status: 'invalid_format', url: null }
  try {
    const parsed = new URL(trimmed)
    if (!allowedProtocols.includes(parsed.protocol)) {
      return { status: 'protocol_not_allowed', url: null }
    }
    return { status: 'ok', url: parsed }
  } catch {
    return { status: 'invalid_format', url: null }
  }
}

/** Parses `rawUrl` and returns it only when its protocol is allow-listed. */
export function parseUrlWithAllowedProtocols(
  rawUrl: string,
  allowedProtocols: readonly string[]
): URL | null {
  return parseUrlWithStatus(rawUrl, allowedProtocols).url
}

/** Parses an HTTP(S) URL; returns null for malformed or non-HTTP(S) input. */
export function parseHttpUrl(rawUrl: string): URL | null {
  return parseUrlWithAllowedProtocols(rawUrl, HTTP_PROTOCOLS)
}

/**
 * Classifies a URL for form validation without throwing.
 * - `'ok'` — well-formed and HTTP(S)
 * - `'protocol_not_allowed'` — well-formed but not HTTP(S)
 * - `'invalid_format'` — not parseable as a URL at all
 */
export function validateHttpUrl(
  rawUrl: string,
  allowedProtocols: readonly string[] = HTTP_PROTOCOLS
): UrlValidationResult {
  return parseUrlWithStatus(rawUrl, allowedProtocols).status
}

/** Classifies and returns the parsed URL in a single parse for form validation. */
export function validateAndParseUrl(
  rawUrl: string,
  allowedProtocols: readonly string[] = HTTP_PROTOCOLS
): { status: UrlValidationResult; url: URL | null } {
  return parseUrlWithStatus(rawUrl, allowedProtocols)
}
