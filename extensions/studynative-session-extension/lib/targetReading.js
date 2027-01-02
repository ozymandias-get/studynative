/**
 * How one site's cookies and allowlisted storage entries are read: cookie
 * identity and normalization, the host-permission proof, and the bounded
 * localStorage read (including its temporary tab).
 *
 * Loaded by `background.js` with `importScripts` at the exact point this code
 * used to sit inline (after the pairing helpers, before the packet builder),
 * so declaration order is unchanged. Both files share one global lexical
 * scope in the worker: the only names this file borrows from `background.js`
 * are the `errorMessage` logger helper, and `hasHostPermission` comes from
 * `lib/hostPatterns.js`, which `background.js` loads first. This file must not
 * gain top-level executable statements beyond its constants. The `vm` contract
 * tests evaluate the files in the same order.
 */
/**
 * The identity of a cookie: host, name, path and scope.
 *
 * Encoded as one JSON array, like the app's cookie key: a cookie name or path
 * may contain the delimiter, and two different cookies must never produce the
 * same identity.
 */
function cookieIdentity(cookie) {
  const domain = typeof cookie.domain === 'string' ? cookie.domain.trim().toLowerCase() : ''
  const host = domain.replace(/^\.+/, '')
  const scope = domain.startsWith('.') ? 'domain' : 'host'
  const name = typeof cookie.name === 'string' ? cookie.name : ''
  const path = typeof cookie.path === 'string' && cookie.path ? cookie.path : '/'
  return JSON.stringify([host, name, path, scope])
}

/**
 * The spellings a domain has to be queried with.
 *
 * Chrome matches the domain attribute of a cookie exactly: a query for
 * `.chatgpt.com` returns the domain-wide cookies of the site and nothing else.
 * The host-only cookies of the same site only come back when the host is
 * queried without the leading dot. Both spellings are therefore always asked
 * for — a domain that is written without a leading dot still has a
 * domain-wide spelling.
 */
function domainSpellings(domain) {
  const trimmed = typeof domain === 'string' ? domain.trim().toLowerCase() : ''
  const host = trimmed.replace(/^\.+/, '')
  if (!host) return []
  return trimmed.startsWith('.') ? [trimmed, host] : [host, `.${host}`]
}

async function readCookies(domain) {
  try {
    const found = await chrome.cookies.getAll({ domain })
    return Array.isArray(found) ? found : []
  } catch (error) {
    console.warn(
      '[StudyNative Bridge] The cookies of',
      domain,
      'could not be read:',
      errorMessage(error)
    )
    throw error
  }
}

/**
 * Whether the extension may read the site.
 *
 * A site the extension may not read is reported as such, so that the app can
 * tell it apart from a site the browser simply holds no session for.
 *
 * Every scheme declared for a domain has to be granted. The cookie query
 * includes subdomains, so an exact-host grant is not enough; and a scheme that
 * is missing would hide its cookies rather than fail the read, so a partial
 * grant is treated as no grant.
 */
async function hasPermission(domains) {
  for (const domain of domains) {
    const host = typeof domain === 'string' ? domain.trim().toLowerCase().replace(/^\.+/, '') : ''
    if (!host) continue
    if (!(await hasHostPermission(host))) return false
  }
  return true
}

/** The SameSite values Chrome reports and the app accepts. */
const SAME_SITE_VALUES = new Set(['unspecified', 'no_restriction', 'lax', 'strict'])

/** The cookie character rules the app packet parser/builder refuses. */
const INVALID_COOKIE_NAME_PATTERN = /[\x00-\x1f\x7f;=]/
const INVALID_COOKIE_VALUE_PATTERN = /[\x00-\x1f\x7f;]/
const INVALID_COOKIE_DOMAIN_PATTERN = /[\x00-\x20\x7f@/?#:\\]/
const INVALID_COOKIE_PATH_PATTERN = /[\x00-\x1f\x7f?#]/

/** The normalized path of a cookie the app accepts, or null when it is invalid. */
function normalizeSendableCookiePath(path) {
  if (path === undefined || path === null || path === '') return '/'
  if (typeof path !== 'string' || !path.startsWith('/')) return null
  if (INVALID_COOKIE_PATH_PATTERN.test(path)) return null
  return path
}

/**
 * Whether one browser cookie fits the app's packet contract.
 *
 * The app refuses a whole packet when a single cookie does not fit, so one
 * unusual cookie (a name with `=`, a path with a query, an insecure
 * `SameSite=None`) would block every cookie of the site. Such cookies are
 * dropped here instead of poisoning the packet.
 */
function isSendableCookie(cookie) {
  if (!cookie || typeof cookie !== 'object') return false
  const { name, value } = cookie
  if (typeof name !== 'string' || typeof value !== 'string') return false
  if (INVALID_COOKIE_NAME_PATTERN.test(name)) return false
  if (INVALID_COOKIE_VALUE_PATTERN.test(value)) return false
  const hasNamedCookie = name.trim().length > 0
  const hasAnonymousValue = value.length > 0 && !value.includes('=')
  if (!hasNamedCookie && !hasAnonymousValue) return false
  if (typeof cookie.domain !== 'string') return false
  const domain = cookie.domain.trim().toLowerCase()
  if (!domain || INVALID_COOKIE_DOMAIN_PATTERN.test(domain)) return false
  if (domain.includes('..') || domain.endsWith('.')) return false
  if (normalizeSendableCookiePath(cookie.path) === null) return false
  const sameSite = SAME_SITE_VALUES.has(cookie.sameSite) ? cookie.sameSite : 'unspecified'
  if (sameSite === 'no_restriction' && cookie.secure !== true) return false
  return true
}

/**
 * A cookie in the shape the app reads it.
 *
 * The app refuses a whole packet when one of its cookies does not fit, so
 * every field falls back to a value the app knows instead of travelling as
 * `undefined`.
 */
function normalizeCookie(cookie) {
  const sameSite = typeof cookie.sameSite === 'string' ? cookie.sameSite : ''
  return {
    name: typeof cookie.name === 'string' ? cookie.name : '',
    value: typeof cookie.value === 'string' ? cookie.value : '',
    domain: typeof cookie.domain === 'string' ? cookie.domain : '',
    path: normalizeSendableCookiePath(cookie.path) || '/',
    secure: cookie.secure === true,
    httpOnly: cookie.httpOnly === true,
    sameSite: SAME_SITE_VALUES.has(sameSite) ? sameSite : 'unspecified',
    expires:
      typeof cookie.expirationDate === 'number' &&
      Number.isFinite(cookie.expirationDate) &&
      cookie.expirationDate >= 0
        ? Math.floor(cookie.expirationDate)
        : undefined
  }
}

/** The storage limits shared with the app's packet parser, in UTF-8 bytes. */
const MAX_STORAGE_KEY_LENGTH = 128
const MAX_STORAGE_VALUE_LENGTH = 32 * 1024
/** The largest combined key + value size of one site's storage payload. */
const MAX_STORAGE_TOTAL_LENGTH = 48 * 1024
const MAX_STORAGE_KEYS = 16
const PROHIBITED_STORAGE_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
/** How long a temporary storage tab gets to finish loading. */
const STORAGE_TAB_TIMEOUT_MS = 10_000
/** How long the page may take to answer the storage read. */
const STORAGE_READ_TIMEOUT_MS = 5_000
const storageByteLength = (value) => new TextEncoder().encode(value).length

/** Rejects a promise that does not settle within the given time. */
function withTimeout(promise, timeoutMs, message) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), timeoutMs)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        clearTimeout(timer)
        reject(error)
      }
    )
  })
}

/** Whether a tab URL still belongs to one of the target's exact origins. */
function urlMatchesTargetOrigins(rawUrl, origins) {
  if (typeof rawUrl !== 'string' || !rawUrl) return false
  let parsedUrl
  try {
    parsedUrl = new URL(rawUrl)
  } catch {
    return false
  }
  for (const origin of origins) {
    try {
      if (parsedUrl.origin === new URL(origin).origin) return true
    } catch {
      // Ignore malformed allowlist entries; the app already validated them.
    }
  }
  return false
}

/** Waits until a tab has finished loading, or reports that it did not. */
async function waitForTabComplete(tabId, timeoutMs = STORAGE_TAB_TIMEOUT_MS) {
  const startedAt = Date.now()
  while (true) {
    const elapsed = Date.now() - startedAt
    // A backward clock jump must not turn the bound into an endless wait.
    if (elapsed < 0 || elapsed >= timeoutMs) return false
    try {
      const tab = await chrome.tabs.get(tabId)
      if (!tab) return false
      if (tab.status === 'complete') return true
    } catch {
      return false
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
}

/**
 * Reads the allowlisted localStorage entries of a site.
 *
 * A site can only be read from a tab on its own origin. An already open tab is
 * reused; when none is open, an inactive temporary tab is opened and closed
 * again. The read is bounded by the site's key allowlist and the value size,
 * and a page that is not on the site's origin is never read.
 */
async function readTargetLocalStorage(target, allowTemporaryTab = false) {
  const keys = []
  let hasDroppedKey = false
  const rawKeys = Array.isArray(target.storageKeys) ? target.storageKeys : []
  for (const key of rawKeys) {
    if (typeof key !== 'string' || !key || keys.includes(key)) continue
    // A key the app refuses makes it refuse the whole packet, cookies included.
    if (
      keys.length >= MAX_STORAGE_KEYS ||
      PROHIBITED_STORAGE_KEYS.has(key) ||
      storageByteLength(key) > MAX_STORAGE_KEY_LENGTH
    ) {
      hasDroppedKey = true
      continue
    }
    keys.push(key)
  }
  const origins = Array.isArray(target.origins) ? target.origins : []
  if (keys.length === 0) {
    return hasDroppedKey
      ? { entries: [], tabOpen: false, incomplete: true }
      : { entries: [], tabOpen: false }
  }
  if (origins.length === 0) return { entries: [], tabOpen: false, incomplete: true }
  if (!chrome.tabs || !chrome.scripting) return { entries: [], tabOpen: false, incomplete: true }

  let tab = null
  let createdTabId = null
  try {
    const patterns = origins.map((origin) => `${origin}/*`)
    const tabs = await chrome.tabs.query({ url: patterns })
    tab = Array.isArray(tabs)
      ? tabs.find((candidate) => candidate && typeof candidate.id === 'number')
      : null
    if (!tab) {
      // A temporary tab is only opened for an explicit transfer. The automatic
      // cookie poll must not open the site behind the user's back; an already
      // open tab is still used, because the user already chose to have it.
      // Skipping the read on purpose is not an incomplete payload.
      if (!allowTemporaryTab) return { entries: [], tabOpen: false }
      tab = await chrome.tabs.create({ url: origins[0], active: false })
      createdTabId = tab?.id ?? null
    }
    if (!tab || typeof tab.id !== 'number') {
      return { entries: [], tabOpen: false, incomplete: true }
    }

    if (tab.status !== 'complete') {
      const complete = await waitForTabComplete(tab.id)
      if (!complete) return { entries: [], tabOpen: false, incomplete: true }
    }

    // Re-check the document origin after the wait: the tab may have navigated
    // away (redirect, user action) while it was loading, and executing on any
    // other origin would read storage for a site the app did not ask for.
    let currentTab
    try {
      currentTab = await chrome.tabs.get(tab.id)
    } catch {
      return { entries: [], tabOpen: false, incomplete: true }
    }
    if (!currentTab || !urlMatchesTargetOrigins(currentTab.url, origins)) {
      return { entries: [], tabOpen: false, incomplete: true }
    }

    const injection = await withTimeout(
      chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: (storageKeys) => {
          const entries = []
          for (const key of storageKeys) {
            try {
              const value = window.localStorage.getItem(key)
              if (typeof value === 'string') entries.push({ key, value })
            } catch {
              // A key the page refuses to read is skipped, not reported.
            }
          }
          return entries
        },
        args: [keys]
      }),
      STORAGE_READ_TIMEOUT_MS,
      'storage_read_timeout'
    )
    const result = Array.isArray(injection) ? injection[0] : null
    // No readable result is not proof that the allowlisted keys are empty.
    if (!result || !Array.isArray(result.result)) {
      return { entries: [], tabOpen: false, incomplete: true }
    }
    const rawEntries = result.result
    const entries = []
    let totalBytes = 0
    let hasIncomplete = hasDroppedKey
    for (const entry of rawEntries) {
      if (!entry || typeof entry !== 'object') continue
      if (!keys.includes(entry.key) || typeof entry.value !== 'string') continue
      const valueBytes = storageByteLength(entry.value)
      if (valueBytes > MAX_STORAGE_VALUE_LENGTH) {
        // Keep the entries that fit and report that the payload is partial;
        // dropping everything would hide the valid allowlisted keys too.
        hasIncomplete = true
        continue
      }
      const entryBytes = storageByteLength(entry.key) + valueBytes
      if (totalBytes + entryBytes > MAX_STORAGE_TOTAL_LENGTH) {
        hasIncomplete = true
        continue
      }
      totalBytes += entryBytes
      entries.push({ key: entry.key, value: entry.value })
    }
    return { entries, tabOpen: true, ...(hasIncomplete ? { incomplete: true } : {}) }
  } catch {
    // The raw error can carry a page URL. The site id and the outcome are
    // enough for the log; no storage key or value is ever logged.
    console.warn('[StudyNative Bridge] The browser storage of', target.siteId, 'could not be read.')
    return { entries: [], tabOpen: false, incomplete: true }
  } finally {
    if (createdTabId !== null) {
      try {
        await chrome.tabs.remove(createdTabId)
      } catch {
        // The tab may already be gone; nothing else to release.
        console.warn('[StudyNative Bridge] The temporary storage tab could not be closed.')
      }
    }
  }
}
