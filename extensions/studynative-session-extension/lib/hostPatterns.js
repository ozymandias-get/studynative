/**
 * Host-permission helpers shared by the service worker and the side panel.
 *
 * Loaded as a classic script: `importScripts('lib/hostPatterns.js')` in the
 * service worker and a `<script>` tag before `sidepanel.js` in the panel. Both
 * contexts need the same answer to "which schemes may I read a host's cookies
 * under?", so the logic lives here once instead of in two drifting copies.
 */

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

/**
 * The URL schemes the manifest declares for a host.
 *
 * The cookies API filters every cookie by the permission held for the URL the
 * cookie would be sent to: a `Secure` cookie is read under https, a plain one
 * under http. Google's session cookies (`SID`, `HSID`, `APISID`, `SIDCC`) are
 * plain, so a manifest that declares only the https pattern can never see them
 * and the packet would be silently incomplete. The schemes are read from the
 * manifest instead of a table here, so a site that needs http access declares
 * it where its host permissions live. A site requested through the optional
 * wildcard has no manifest pattern of its own; it is read under https like
 * every other site.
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
  if (schemes.size === 0) schemes.add('https')
  return [...schemes]
}

/** The wildcard origins a host has to be granted under, one per declared scheme. */
function hostPermissionPatterns(host) {
  const normalized = typeof host === 'string' ? host.trim().toLowerCase().replace(/^\.+/, '') : ''
  if (!normalized) return []
  return declaredSchemes(normalized).map((scheme) => `${scheme}://*.${normalized}/*`)
}

/**
 * Whether the extension may read one host under every scheme it declares.
 *
 * A missing permissions API means the manifest host permissions are the answer,
 * and they are granted when the extension is installed. A check that fails is
 * a check that did not pass: a throwing permissions API means that the
 * permission could not be proven, not that it is there.
 */
async function hasHostPermission(host, logPrefix = '[StudyNative Bridge]') {
  if (!chrome.permissions || typeof chrome.permissions.contains !== 'function') {
    return true
  }
  for (const pattern of hostPermissionPatterns(host)) {
    try {
      if (!(await chrome.permissions.contains({ origins: [pattern] }))) return false
    } catch (error) {
      console.warn(
        logPrefix,
        'The permission of',
        pattern,
        'could not be read:',
        errorMessage(error)
      )
      return false
    }
  }
  return true
}
