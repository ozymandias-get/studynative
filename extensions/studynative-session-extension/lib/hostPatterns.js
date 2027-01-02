/**
 * Host-permission helpers shared by the service worker and the side panel.
 *
 * Loaded as a classic script: `importScripts('lib/hostPatterns.js')` in the
 * service worker and a `<script>` tag before `sidepanel.js` in the panel. Both
 * contexts need the same answer to "which schemes may I read a host's cookies
 * under?", so the logic lives here once instead of in two drifting copies.
 */

/** Loopback hosts that may be picked/synced over plain HTTP as well as HTTPS. */
function isLoopbackHost(host) {
  const normalized = typeof host === 'string' ? host.trim().toLowerCase() : ''
  return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(normalized)
}

/** The host patterns the extension manifest declares. */
function manifestHostPatterns() {
  try {
    const manifest = chrome.runtime && chrome.runtime.getManifest()
    const patterns = manifest && manifest.host_permissions
    return Array.isArray(patterns) ? patterns : []
  } catch {
    return []
  }
}

/**
 * Parses a Chrome match pattern without going through `new URL()`.
 *
 * Chrome's wildcard scheme (`*://example.com/*`) is valid for an extension but
 * is not a valid WHATWG URL, so it has to be split as a match pattern. `*`
 * stands for both http and https.
 */
function parseMatchPattern(pattern) {
  if (typeof pattern !== 'string') return null
  const match = /^(\*|[a-zA-Z][a-zA-Z0-9+.-]*):\/\/([^/]*)(\/.*)?$/.exec(pattern.trim())
  if (!match) return null
  const scheme = match[1].toLowerCase()
  if (
    scheme !== '*' &&
    scheme !== 'http' &&
    scheme !== 'https' &&
    scheme !== 'ftp' &&
    scheme !== 'file'
  ) {
    return null
  }
  return {
    scheme,
    host: match[2].trim().toLowerCase(),
    path: match[3] || '/'
  }
}

/** Whether a host is the pattern host itself or one of its subdomains. */
function hostIsCovered(host, patternHost) {
  if (patternHost === '*') return Boolean(host)
  return host === patternHost || host.endsWith(`.${patternHost}`)
}

/** Whether a host is an IPv4/IPv6 literal (bracketed IPv6 included). */
function isIpLiteralHost(host) {
  if (typeof host !== 'string') return false
  if (host.includes(':')) return true
  const octets = host.split('.')
  return (
    octets.length === 4 && octets.every((octet) => /^\d{1,3}$/.test(octet) && Number(octet) <= 255)
  )
}

/**
 * The URL schemes the manifest declares for a host.
 *
 * The cookies API filters every cookie by the permission held for the URL the
 * cookie would be sent to: a `Secure` cookie is read under https, a plain one
 * under http. Google's session cookies (`SID`, `HSID`, `APISID`, `SIDCC`) are
 * plain, so a manifest that declares only the https pattern can never see them
 * and the packet would be silently incomplete. The schemes are read from the
 * manifest instead of a table here, so a site that needs http access declares
 * it where its host permissions live.
 *
 * A site requested through the optional wildcard has no manifest pattern of
 * its own. Its optional host permissions grant both the http and https
 * wildcards, so both schemes are required: an https-only grant would hide its
 * plain cookies and the packet would be silently partial.
 */
function declaredSchemes(host) {
  const schemes = new Set()
  for (const pattern of manifestHostPatterns()) {
    const parsed = parseMatchPattern(pattern)
    if (!parsed || !parsed.host) continue
    const coveredHost =
      parsed.host === '*' ? '*' : parsed.host.startsWith('*.') ? parsed.host.slice(2) : parsed.host
    if (!coveredHost || !hostIsCovered(host, coveredHost)) continue
    for (const scheme of parsed.scheme === '*' ? ['http', 'https'] : [parsed.scheme]) {
      if (scheme) schemes.add(scheme)
    }
  }
  if (schemes.size === 0) return ['https', 'http']
  return [...schemes]
}

/**
 * The origins a host has to be granted under, one per declared scheme.
 *
 * Normal domains use the wildcard host pattern so their subdomains are
 * covered. IP literals and localhost have no subdomains to match, and manifest
 * host permissions spell the exact host (`http://127.0.0.1/*`); a `*.` pattern
 * is not contained by that grant, so those use the exact host instead. An
 * unbracketed IPv6 host is wrapped in brackets for the URL pattern (`[::1]`).
 */
function hostPermissionPatterns(host) {
  const normalized = typeof host === 'string' ? host.trim().toLowerCase().replace(/^\.+/, '') : ''
  if (!normalized) return []
  const patternHost =
    normalized.includes(':') && !normalized.startsWith('[') ? `[${normalized}]` : normalized
  const isExact =
    patternHost === 'localhost' || isLoopbackHost(patternHost) || isIpLiteralHost(patternHost)
  return declaredSchemes(patternHost).map((scheme) =>
    isExact ? `${scheme}://${patternHost}/*` : `${scheme}://*.${patternHost}/*`
  )
}

/**
 * Checks a list of origin patterns against `chrome.permissions.contains`.
 *
 * A missing permissions API means the manifest permissions are the answer and
 * they are granted when the extension is installed. A throwing permissions
 * API means the permission could not be proven, not that it is there.
 */
async function checkOriginPatterns(patterns, mode = 'all', logPrefix = null) {
  const list = Array.isArray(patterns) ? patterns : []
  if (!chrome.permissions || typeof chrome.permissions.contains !== 'function') {
    return true
  }
  if (mode === 'any') {
    for (const pattern of list) {
      try {
        if (await chrome.permissions.contains({ origins: [pattern] })) return true
      } catch (error) {
        if (logPrefix) {
          console.warn(
            logPrefix,
            'The permission of',
            pattern,
            'could not be read:',
            errorMessage(error)
          )
        }
        return false
      }
    }
    return false
  }
  for (const pattern of list) {
    try {
      if (!(await chrome.permissions.contains({ origins: [pattern] }))) return false
    } catch (error) {
      if (logPrefix) {
        console.warn(
          logPrefix,
          'The permission of',
          pattern,
          'could not be read:',
          errorMessage(error)
        )
      }
      return false
    }
  }
  return true
}

/**
 * Whether the extension may read one host under every scheme it declares.
 */
async function hasHostPermission(host, logPrefix = '[StudyNative Bridge]') {
  const patterns = hostPermissionPatterns(host)
  // A host without a pattern is not a host the extension may read.
  if (patterns.length === 0) return false
  return checkOriginPatterns(patterns, 'all', logPrefix)
}
