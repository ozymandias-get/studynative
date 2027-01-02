/**
 * The magic-selector transfer half of the service worker: pick sessions, the
 * signed transfer to the app, and the side-panel state answers.
 *
 * Loaded by `background.js` with `importScripts` at the exact point this code
 * used to sit inline (after the cookie bridge, before the listener
 * registrations), so declaration and registration order are unchanged. Both
 * files share one global lexical scope in the worker: the mutable bridge
 * state (`bridgePort`, `bridgeSecret`, `profileId`, ...) and helpers such as
 * `computeHmac` / `persistState` / `stateReady` stay declared in
 * `background.js`; this file only adds declarations and must not gain
 * top-level executable statements that run before those are initialized.
 * The `vm` contract tests evaluate the files in the same order.
 */
/* -------------------------------------------------------------------------
 * Magic selector
 *
 * The popup drives this section; the page-side work happens in the injected
 * `content/picker.js`. Three rules shape it:
 *
 *   1. The transfer never touches the cookie queue or the cookie alarm loop.
 *      It has its own signed path, its own port discovery and its own state.
 *   2. A pick is bound to one tab, one document and one session id, so two
 *      tabs (or two picks) can never deliver into each other.
 *   3. The worker may die between the confirm and the POST. The session is
 *      therefore in the session store, the request id is stable, and the app
 *      deduplicates a retried request instead of writing twice.
 * ---------------------------------------------------------------------- */

/** The transfer went through and the app stored the selector candidates. */
const SELECTOR_SAVED = 'saved'
/** The local bridge accepted the request but could not finish it in time. */
const SELECTOR_TIMEOUT = 'timeout'
/** The app does not accept this build's pairing code. */
const SELECTOR_UNPAIRED = 'unpaired'
/** The user removed this Chrome profile in StudyNative; only pairing revives it. */
const SELECTOR_REVOKED = 'revoked'
/** The app refused the request for good (payload, site or request id). */
const SELECTOR_REJECTED = 'rejected'
/** The config store refused the write; nothing was committed. */
const SELECTOR_SAVE_FAILED = 'save_failed'
/** The app accepted the request but failed while processing it. */
const SELECTOR_INTERNAL_ERROR = 'internal_error'
/** The bridge did not answer. */
const SELECTOR_UNREACHABLE = 'unreachable'
/** The app predates the selector feature. */
const SELECTOR_UNSUPPORTED = 'unsupported'

/** The selector states an outcome may have. */
const SELECTOR_SESSION_STATES = ['active', 'sending', 'saved', 'cancelled', 'retryable', 'failed']

function normalizeSelectorSites(value) {
  if (!Array.isArray(value)) return []
  const sites = []
  const seenSiteIds = new Set()
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue
    const siteId = typeof entry.siteId === 'string' ? entry.siteId.trim() : ''
    const hostname = typeof entry.hostname === 'string' ? entry.hostname.trim().toLowerCase() : ''
    if (!siteId || !hostname) continue
    // Two different sites may share one hostname and path prefix (for example
    // two custom AI entries). They must both survive normalization so the
    // matcher can report the storage conflict instead of silently picking the
    // first one; only duplicate ids are collapsed.
    if (seenSiteIds.has(siteId)) continue
    seenSiteIds.add(siteId)
    const pathPrefix =
      typeof entry.pathPrefix === 'string' && entry.pathPrefix.trim()
        ? entry.pathPrefix.trim().replace(/\/+$/, '')
        : ''
    const hosts = []
    if (Array.isArray(entry.hosts)) {
      for (const host of entry.hosts) {
        if (typeof host !== 'string') continue
        const normalized = host
          .trim()
          .toLowerCase()
          .replace(/^\*?\./, '')
        if (normalized && !hosts.includes(normalized)) hosts.push(normalized)
      }
    }
    if (!hosts.includes(hostname)) hosts.unshift(hostname)
    const fields = Array.isArray(entry.fields)
      ? entry.fields.filter((field) => field === 'input' || field === 'button')
      : []
    const displayName =
      typeof entry.displayName === 'string' && entry.displayName.trim()
        ? entry.displayName.trim().slice(0, 120)
        : siteId
    const status = normalizeSelectorStatusPair(entry.status)
    const canonicalStatus = normalizeSelectorStatusPair(entry.canonicalStatus)
    let hostStatuses = null
    if (entry.hostStatuses && typeof entry.hostStatuses === 'object') {
      const normalizedMap = {}
      for (const [hostKey, pair] of Object.entries(entry.hostStatuses)) {
        const normalizedHost = typeof hostKey === 'string' ? hostKey.trim().toLowerCase() : ''
        const normalizedPair = normalizeSelectorStatusPair(pair)
        if (normalizedHost && normalizedPair) normalizedMap[normalizedHost] = normalizedPair
      }
      if (Object.keys(normalizedMap).length > 0) hostStatuses = normalizedMap
    }
    sites.push({
      siteId,
      displayName,
      hostname,
      hosts,
      ...(pathPrefix ? { pathPrefix } : {}),
      fields: fields.length > 0 ? fields : ['input', 'button'],
      ...(status ? { status } : {}),
      ...(canonicalStatus ? { canonicalStatus } : {}),
      ...(hostStatuses ? { hostStatuses } : {})
    })
  }
  return sites
}

function normalizeSelectorStatus(value) {
  if (
    value === 'ready' ||
    value === 'migrated' ||
    value === 'repaired' ||
    value === 'candidate' ||
    value === 'needs_repick' ||
    value === 'missing' ||
    value === 'unknown'
  ) {
    return value
  }
  return 'missing'
}

function normalizeSelectorStatusPair(value) {
  if (!value || typeof value !== 'object') return null
  return {
    input: normalizeSelectorStatus(value.input),
    button: normalizeSelectorStatus(value.button)
  }
}

function isSelectorSessionExpired(session, now = Date.now()) {
  const elapsed = now - session.startedAt
  return elapsed < 0 || elapsed > SELECTOR_SESSION_TTL_MS
}

function normalizeSelectorSessionMode(value) {
  if (value === 'learning') return 'learn'
  if (value === 'single' || value === 'guided' || value === 'auto' || value === 'learn') {
    return value
  }
  return null
}

function normalizeSelectorSessions(value) {
  if (!Array.isArray(value)) return []
  const now = Date.now()
  const sessions = []
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue
    if (typeof entry.sessionId !== 'string' || !entry.sessionId) continue
    if (!Number.isInteger(entry.tabId)) continue
    if (typeof entry.hostname !== 'string' || !entry.hostname) continue
    if (entry.field !== 'input' && entry.field !== 'button' && entry.field !== 'pair') continue
    const startedAt = typeof entry.startedAt === 'number' ? entry.startedAt : 0
    if (!startedAt || isSelectorSessionExpired({ startedAt }, now)) continue
    const mode = normalizeSelectorSessionMode(entry.mode)
    sessions.push({
      sessionId: entry.sessionId,
      requestId: typeof entry.requestId === 'string' ? entry.requestId : '',
      tabId: entry.tabId,
      frameId: Number.isInteger(entry.frameId) ? entry.frameId : 0,
      documentId: typeof entry.documentId === 'string' ? entry.documentId : '',
      hostname: entry.hostname.trim().toLowerCase(),
      siteId: typeof entry.siteId === 'string' ? entry.siteId : '',
      field: entry.field,
      ...(mode ? { mode } : {}),
      startHref: typeof entry.startHref === 'string' ? entry.startHref : '',
      startedAt,
      state: SELECTOR_SESSION_STATES.includes(entry.state) ? entry.state : 'active',
      outcome: typeof entry.outcome === 'string' ? entry.outcome : null,
      lastSelector: typeof entry.lastSelector === 'string' ? entry.lastSelector : null,
      lastPayloadDigest:
        typeof entry.lastPayloadDigest === 'string' ? entry.lastPayloadDigest : null
    })
  }
  return sessions.slice(-MAX_SELECTOR_SESSIONS)
}

/** Pages that are never a pick target (login, account, OAuth). */
const EXCLUDED_SELECTOR_PATH_PATTERNS =
  /^\/(?:auth|login|signin|sign-in|signup|sign-up|register|account|accounts|oauth|sso|session)(?:\/|$)/i

function pathBelongsToSelectorSite(pathname, site) {
  const path = typeof pathname === 'string' && pathname ? pathname : '/'
  if (EXCLUDED_SELECTOR_PATH_PATTERNS.test(path)) return false
  if (!site.pathPrefix) return true
  return path === site.pathPrefix || path.startsWith(`${site.pathPrefix}/`)
}

/**
 * The site a hostname (and page path) belongs to.
 *
 * The same ranking as the app: exact host first, then the longest host suffix,
 * then the most specific entry path. A tie between different sites is
 * ambiguous and is refused instead of being decided by list order.
 */
function findSelectorSiteMatch(host, pathname) {
  const normalized = typeof host === 'string' ? host.trim().toLowerCase() : ''
  if (!normalized) return null
  const ranked = []
  for (const site of selectorSites) {
    if (!pathBelongsToSelectorSite(pathname, site)) continue
    let tier = -1
    let hostLength = 0
    for (const allowed of site.hosts) {
      if (normalized === allowed) {
        const candidateTier = normalized === site.hostname ? 0 : 1
        if (tier === -1 || candidateTier < tier) {
          tier = candidateTier
          hostLength = allowed.length
        }
        continue
      }
      if (normalized.endsWith(`.${allowed}`)) {
        if (tier === -1 || 2 < tier) {
          tier = 2
          hostLength = allowed.length
        } else if (tier === 2 && allowed.length > hostLength) {
          hostLength = allowed.length
        }
      }
    }
    if (tier < 0) continue
    ranked.push({
      site,
      tier,
      hostLength,
      pathLength: site.pathPrefix ? site.pathPrefix.length : 0
    })
  }
  if (ranked.length === 0) return null
  ranked.sort((left, right) => {
    if (left.tier !== right.tier) return left.tier - right.tier
    if (left.hostLength !== right.hostLength) return right.hostLength - left.hostLength
    return right.pathLength - left.pathLength
  })
  const best = ranked[0]
  const hasStorageConflict = selectorSites.some(
    (other) =>
      other.siteId !== best.site.siteId &&
      other.hostname === best.site.hostname &&
      (other.pathPrefix || '') === (best.site.pathPrefix || '')
  )
  const isAmbiguous =
    hasStorageConflict ||
    ranked.some(
      (entry) =>
        entry.tier === best.tier &&
        entry.hostLength === best.hostLength &&
        entry.pathLength === best.pathLength &&
        entry.site.siteId !== best.site.siteId
    )
  return { site: best.site, ambiguous: isAmbiguous }
}

/** What the extension signs when it asks for the selector sites. */
function selectorSitesSigningPayload() {
  return `${profileId}\n${SELECTOR_SITES_PATH}`
}

/** What the extension signs when it sends a pick. */
function selectorTransferSigningPayload(requestId, body) {
  return `${profileId}\n${SELECTOR_TRANSFER_PATH}\n${requestId}\n${body}`
}

/**
 * Writes the pick list, one write at a time.
 *
 * The snapshot is built when the write runs, so a pick that finishes while an
 * earlier write is on its way is never overwritten by the older list.
 */
function persistSelectorSessions() {
  selectorSessions = selectorSessions.slice(-MAX_SELECTOR_SESSIONS)
  selectorSessionsWrite = selectorSessionsWrite
    .catch(() => undefined)
    .then(() => persistState({ [SELECTOR_SESSIONS_KEY]: selectorSessions }))
  return selectorSessionsWrite
}

/** Forgets the picks whose content script is gone. */
function pruneSelectorSessions() {
  const now = Date.now()
  selectorSessions = selectorSessions.filter((session) => !isSelectorSessionExpired(session, now))
}

async function openSelectorSession(session) {
  const existing = selectorSessions.findIndex((entry) => entry.sessionId === session.sessionId)
  if (existing >= 0) selectorSessions[existing] = session
  else selectorSessions.push(session)
  pruneSelectorSessions()
  await persistSelectorSessions()
}

async function updateSelectorSession(sessionId, patch) {
  const index = selectorSessions.findIndex((entry) => entry.sessionId === sessionId)
  if (index < 0) return
  selectorSessions[index] = { ...selectorSessions[index], ...patch }
  await persistSelectorSessions()
}

/** Asks the bridge for the selector sites on one port. */
async function fetchSelectorSites(port, secret) {
  try {
    const headers = baseHeaders()
    headers['x-hmac-signature'] = await computeHmac(selectorSitesSigningPayload(), secret)
    const response = await fetch(`http://${BRIDGE_HOST}:${port}${SELECTOR_SITES_PATH}`, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(2500)
    })
    const authRefusal = await classifyBridgeAuthRefusal(response)
    if (authRefusal === 'unauthorized') return { outcome: SELECTOR_UNPAIRED }
    // The caller applies the revoked tombstone only for the bridge it selects:
    // concurrent port probes must not mutate the profile from a runner-up.
    if (authRefusal === 'revoked') return { outcome: SELECTOR_REVOKED }
    if (response.status === 404) {
      // The app is there but predates the feature. The popup says so instead of
      // pretending the extension is broken.
      return { outcome: SELECTOR_UNSUPPORTED }
    }
    if (!response.ok) return { outcome: 'error', status: response.status }
    const data = await response.json()
    if (!data || typeof data !== 'object') return { outcome: 'error' }
    const instanceId =
      typeof data.instanceId === 'string' && data.instanceId ? data.instanceId : null
    const version = typeof data.version === 'number' ? data.version : 0
    if (version < SELECTOR_TRANSFER_VERSION) {
      return { outcome: SELECTOR_UNSUPPORTED, instanceId }
    }
    return {
      outcome: 'ok',
      sites: normalizeSelectorSites(data.sites),
      instanceId
    }
  } catch {
    return { outcome: 'unreachable' }
  }
}

/**
 * Finds the bridge without disturbing the cookie side of it.
 *
 * The remembered port is tried first; a stale one falls back to the range of
 * this build. Nothing here pushes cookies, touches the alarms or advances the
 * site-session rounds.
 */
async function resolveSelectorBridge() {
  await stateReady
  const bridgeContext = captureBridgeContext()
  if (!isBridgeContextCurrent(bridgeContext)) return { state: SELECTOR_UNREACHABLE }
  if (isProfileRevoked) return { state: SELECTOR_REVOKED }
  const secret = bridgeContext.secret
  if (!secret) return { state: SELECTOR_UNPAIRED }
  pruneSelectorSessions()

  const applyBridgeResult = async (port, result) => {
    if (!result) return null
    if (!isBridgeContextCurrent(bridgeContext)) return { state: SELECTOR_UNREACHABLE }
    if (result.outcome === SELECTOR_REVOKED) {
      await setProfileRevoked(true, bridgeContext)
      if (!isBridgeContextCurrent(bridgeContext)) return { state: SELECTOR_UNREACHABLE }
      return { state: SELECTOR_REVOKED }
    }
    if (result.outcome === SELECTOR_UNPAIRED) return { state: SELECTOR_UNPAIRED }
    if (result.outcome !== 'ok' && result.outcome !== SELECTOR_UNSUPPORTED) return null
    if (!isBridgeContextCurrent(bridgeContext)) return { state: SELECTOR_UNREACHABLE }
    const nextInstanceId =
      typeof result.instanceId === 'string' && result.instanceId ? result.instanceId : null
    const hasNewInstance = Boolean(nextInstanceId) && nextInstanceId !== bridgeInstanceId
    if (bridgePort !== port || hasNewInstance) {
      bridgePort = port
      if (nextInstanceId) bridgeInstanceId = nextInstanceId
      if (hasNewInstance) {
        // A new bridge instance may have lost its sessions. Tell the cookie
        // side that its last pushed state belongs to the old instance so the
        // next poll pushes the sessions again, as a reconnect scan does.
        lastConfigVersion = null
        lastPush = null
      }
      await persistState({
        bridgePort,
        bridgeInstanceId,
        ...(hasNewInstance ? { lastConfigVersion: null } : {})
      })
      if (!isBridgeContextCurrent(bridgeContext)) return { state: SELECTOR_UNREACHABLE }
    }
    if (result.outcome === 'ok') {
      if (!isBridgeContextCurrent(bridgeContext)) return { state: SELECTOR_UNREACHABLE }
      selectorSupported = true
      selectorSites = result.sites
      await persistState({ [SELECTOR_SITES_KEY]: selectorSites })
      if (!isBridgeContextCurrent(bridgeContext)) return { state: SELECTOR_UNREACHABLE }
      return { state: 'ok' }
    }
    if (!isBridgeContextCurrent(bridgeContext)) return { state: SELECTOR_UNREACHABLE }
    selectorSupported = false
    if (selectorSites.length > 0) {
      selectorSites = []
      await persistState({ [SELECTOR_SITES_KEY]: [] })
      if (!isBridgeContextCurrent(bridgeContext)) return { state: SELECTOR_UNREACHABLE }
    }
    return { state: SELECTOR_UNSUPPORTED }
  }

  // Prefer the remembered port when it still answers, so an app restart on a
  // known port never races with another listener. Only if it is unreachable do
  // we scan the rest of the range concurrently.
  if (typeof bridgePort === 'number') {
    if (!isBridgeContextCurrent(bridgeContext)) return { state: SELECTOR_UNREACHABLE }
    const remembered = await fetchSelectorSites(bridgePort, secret)
    if (!isBridgeContextCurrent(bridgeContext)) return { state: SELECTOR_UNREACHABLE }
    const rememberedState = await applyBridgeResult(bridgePort, remembered)
    if (rememberedState) return rememberedState
  }

  if (!isBridgeContextCurrent(bridgeContext)) return { state: SELECTOR_UNREACHABLE }
  const range = portRangeForEnvironment(bridgeContext.environment)
  const ports = []
  for (let port = range.start; port <= range.end; port++) {
    if (port !== bridgePort) ports.push(port)
  }
  if (ports.length > 0) {
    const probes = ports.map((port) =>
      fetchSelectorSites(port, secret).then((result) => ({ port, result }))
    )
    const winner = await new Promise((resolve) => {
      let remaining = probes.length
      let settled = false
      const finish = (value) => {
        if (settled) return
        settled = true
        resolve(value)
      }
      for (const probe of probes) {
        probe
          .then(({ port, result }) => {
            const outcome = result && result.outcome
            if (
              outcome === 'ok' ||
              outcome === SELECTOR_UNSUPPORTED ||
              outcome === SELECTOR_UNPAIRED ||
              outcome === SELECTOR_REVOKED
            ) {
              finish({ port, result })
              return
            }
            remaining -= 1
            if (remaining <= 0) finish(null)
          })
          .catch(() => {
            remaining -= 1
            if (remaining <= 0) finish(null)
          })
      }
    })
    if (!isBridgeContextCurrent(bridgeContext)) return { state: SELECTOR_UNREACHABLE }
    if (winner) {
      const winnerState = await applyBridgeResult(winner.port, winner.result)
      if (winnerState) return winnerState
    }
  }

  if (!isBridgeContextCurrent(bridgeContext)) return { state: SELECTOR_UNREACHABLE }
  if (typeof bridgePort === 'number') {
    // The remembered port did not answer. A restarted app may listen on another
    // port of the range; the worker's own reconnect finds it and the next
    // popup open uses it. The popup does not wait for a full scan here.
    void scanForBridge({})
  }
  return { state: SELECTOR_UNREACHABLE }
}

/** The tab's address, or null when the extension may not read it. */
async function readTabUrl(tabId) {
  if (!Number.isInteger(tabId)) return null
  try {
    const tab = await chrome.tabs.get(tabId)
    return typeof tab?.url === 'string' && tab.url ? tab.url : null
  } catch {
    return null
  }
}

/** The host of a URL, or null when the URL is not a web page. */
function hostOfUrl(url) {
  if (typeof url !== 'string' || !url) return null
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:') {
      const host = parsed.hostname.toLowerCase()
      if (parsed.protocol !== 'http:' || !isLoopbackHost(host)) {
        return null
      }
    }
    return parsed.hostname.toLowerCase()
  } catch {
    return null
  }
}

/** The path of a web page URL, or undefined. */
function pathOfUrl(url) {
  if (typeof url !== 'string' || !url) return undefined
  try {
    return new URL(url).pathname || '/'
  } catch {
    return undefined
  }
}

/** The origin patterns that let the extension inject a picker into a host. */
function selectorOriginPatterns(host) {
  const normalized = typeof host === 'string' ? host.trim().toLowerCase() : ''
  if (!normalized) return []
  // Both spellings are probed: depending on the Chrome version and the grant,
  // `contains` matches the exact host pattern and/or the wildcard one.
  const patterns = [`https://${normalized}/*`, `https://*.${normalized}/*`]
  if (isLoopbackHost(normalized)) {
    patterns.push(`http://${normalized}/*`, `http://*.${normalized}/*`)
  }
  return patterns
}

/** Whether the extension may inject the picker into this host. */
async function hasSelectorPermission(host) {
  const patterns = selectorOriginPatterns(host)
  if (patterns.length === 0) return false
  return checkOriginPatterns(patterns, 'any')
}

/** The site and field a tab may be picked on, or an error code. */
async function resolveSelectorTarget(tabId, field) {
  const url = await readTabUrl(tabId)
  const host = hostOfUrl(url)
  if (!host) return { error: 'unsupported_tab' }
  const match = findSelectorSiteMatch(host, pathOfUrl(url))
  if (!match) return { error: 'unsupported_site' }
  if (match.ambiguous) return { error: 'ambiguous_site' }
  const site = match.site
  const requested =
    field === 'pair' ? 'pair' : field === 'button' ? 'button' : field === 'input' ? 'input' : null
  if (!requested) return { error: 'invalid_field' }
  if (requested === 'pair') {
    if (!site.fields.includes('input') || !site.fields.includes('button')) {
      return { error: 'unsupported_field' }
    }
  } else if (!site.fields.includes(requested)) {
    return { error: 'unsupported_field' }
  }
  return { url, host, site, field: requested }
}

/**
 * The answer when the injected scripts could not be loaded into the tab.
 *
 * A missing host permission is told apart from a broken page, and the origin
 * patterns the user would have to grant are part of the answer.
 */
function selectorInjectionFailure(target, error) {
  const detail = errorMessage(error)
  const isPermissionDenied = /cannot access|permission|not allowed|extensions gallery/i.test(detail)
  return {
    success: false,
    error: isPermissionDenied ? 'permission_missing' : 'cannot_inject',
    hostname: target.host,
    origins: selectorOriginPatterns(target.host),
    detail
  }
}

/**
 * The session record both pick flows remember.
 *
 * The ids are generated by the caller: the pick consumes them before it
 * injects, the learner only after, and that order is kept.
 */
function createSelectorSession({
  sessionId,
  requestId,
  tabId,
  injectionResult,
  target,
  field,
  mode
}) {
  const normalizedMode = normalizeSelectorSessionMode(mode)
  return {
    sessionId,
    requestId,
    tabId,
    frameId: Number.isInteger(injectionResult.frameId) ? injectionResult.frameId : 0,
    documentId: typeof injectionResult.documentId === 'string' ? injectionResult.documentId : '',
    hostname: target.host,
    siteId: target.site.siteId,
    field,
    ...(normalizedMode ? { mode: normalizedMode } : {}),
    startHref: target.url,
    startedAt: Date.now(),
    state: 'active',
    outcome: null,
    lastSelector: null,
    lastPayloadDigest: null
  }
}

/**
 * Sends the init message to the document the injection landed in.
 *
 * Addressing the document keeps a navigation between the injection and the
 * message from delivering the init to another document, where no picker
 * exists.
 */
function sendSelectorInit(tabId, message, documentId) {
  return documentId
    ? chrome.tabs.sendMessage(tabId, message, { documentId })
    : chrome.tabs.sendMessage(tabId, message)
}

/** Starts one pick: injects the page-side scripts and remembers the session. */
async function startSelectorPick(tabId, field, auto = false) {
  const bridge = await resolveSelectorBridge()
  if (bridge.state !== 'ok') {
    return { success: false, error: bridge.state }
  }
  const startContext = captureBridgeContext()
  if (!isBridgeContextCurrent(startContext)) {
    return { success: false, error: SELECTOR_UNREACHABLE }
  }

  const target = await resolveSelectorTarget(tabId, field)
  if (target.error) return { success: false, error: target.error }
  if (!isBridgeContextCurrent(startContext)) {
    return { success: false, error: SELECTOR_UNREACHABLE }
  }

  const sessionId = crypto.randomUUID()
  const requestId = crypto.randomUUID()

  // `activeTab` may grant access even when `permissions.contains` says the host
  // is not granted (the user opened the panel from the toolbar button), so the
  // injection is attempted and its error is classified. A pre-check would
  // refuse a pick that Chrome would have allowed.
  let injection = null
  try {
    injection = await chrome.scripting.executeScript({
      target: { tabId, frameIds: [0] },
      files: ['content/contentHelpers.js', 'content/selector-engine.js', 'content/picker.js']
    })
  } catch (error) {
    console.warn('[StudyNative Bridge] The picker could not be injected:', errorMessage(error))
    return selectorInjectionFailure(target, error)
  }

  const result = Array.isArray(injection) ? injection[0] : null
  if (!result) return { success: false, error: 'cannot_inject', detail: 'no_injection_result' }

  const liveUrlAfterPickInject = await readTabUrl(tabId)
  if (!isBridgeContextCurrent(startContext)) {
    return { success: false, error: SELECTOR_UNREACHABLE }
  }
  const liveHostAfterPickInject = hostOfUrl(liveUrlAfterPickInject)
  if (!liveHostAfterPickInject || liveHostAfterPickInject !== target.host) {
    return { success: false, error: 'target_changed' }
  }

  // Only a successful injection may replace the previous session of this tab.
  if (!isBridgeContextCurrent(startContext)) {
    return { success: false, error: SELECTOR_UNREACHABLE }
  }
  const previous = selectorSessions.filter((session) => session.tabId === tabId)
  let hasCancelledPrevious = false
  for (const session of previous) {
    if (session.state !== 'saved' && session.state !== 'cancelled') {
      session.state = 'cancelled'
      hasCancelledPrevious = true
    }
  }
  if (hasCancelledPrevious) {
    await persistSelectorSessions()
  }
  if (!isBridgeContextCurrent(startContext)) {
    return { success: false, error: SELECTOR_UNREACHABLE }
  }

  const sessionMode = auto ? 'auto' : target.field === 'pair' ? 'guided' : 'single'
  const session = createSelectorSession({
    sessionId,
    requestId,
    tabId,
    injectionResult: result,
    target,
    field: target.field,
    mode: sessionMode
  })
  await openSelectorSession(session)
  if (!isBridgeContextCurrent(startContext)) {
    return { success: false, error: SELECTOR_UNREACHABLE }
  }

  const initMessage = {
    type: 'studynative_selector_init',
    sessionId,
    mode: sessionMode,
    field: target.field,
    startHref: target.url
  }
  try {
    const response = await sendSelectorInit(tabId, initMessage, session.documentId)
    if (response && response.ok === false) {
      const reason = typeof response.reason === 'string' ? response.reason : ''
      const outcome = reason === 'start_href_mismatch' ? 'target_changed' : 'cannot_inject'
      await updateSelectorSession(sessionId, { state: 'failed', outcome })
      return { success: false, error: outcome, ...(reason ? { detail: reason } : {}) }
    }
  } catch (error) {
    // Once a documentId is known, init is pinned to that exact document.
    // Falling back to a tab-wide broadcast could wake the picker in whatever
    // other document replaced it after a navigation.
    const detail = errorMessage(error)
    await updateSelectorSession(sessionId, { state: 'failed', outcome: 'cannot_inject' })
    console.warn('[StudyNative Bridge] The picker did not accept init:', detail)
    return { success: false, error: 'cannot_inject', detail }
  }

  return {
    success: true,
    sessionId,
    field: target.field,
    hostname: target.host,
    site: {
      siteId: target.site.siteId,
      displayName: target.site.displayName,
      hostname: target.site.hostname
    }
  }
}

/** Starts a bounded behavioral-learning session on the tab's current composer. */
async function startSelectorLearning(tabId) {
  const bridge = await resolveSelectorBridge()
  if (bridge.state !== 'ok') return { success: false, error: bridge.state }
  const startContext = captureBridgeContext()
  if (!isBridgeContextCurrent(startContext)) {
    return { success: false, error: SELECTOR_UNREACHABLE }
  }

  const target = await resolveSelectorTarget(tabId, 'pair')
  if (target.error) return { success: false, error: target.error }
  if (!isBridgeContextCurrent(startContext)) {
    return { success: false, error: SELECTOR_UNREACHABLE }
  }

  let injection = null
  try {
    injection = await chrome.scripting.executeScript({
      target: { tabId, frameIds: [0] },
      files: ['content/contentHelpers.js', 'content/selector-engine.js', 'content/learning.js']
    })
  } catch (error) {
    return selectorInjectionFailure(target, error)
  }

  const result = Array.isArray(injection) ? injection[0] : null
  if (!result) return { success: false, error: 'cannot_inject', detail: 'no_injection_result' }

  const liveUrlAfterLearnInject = await readTabUrl(tabId)
  if (!isBridgeContextCurrent(startContext)) {
    return { success: false, error: SELECTOR_UNREACHABLE }
  }
  const liveHostAfterLearnInject = hostOfUrl(liveUrlAfterLearnInject)
  if (!liveHostAfterLearnInject || liveHostAfterLearnInject !== target.host) {
    return { success: false, error: 'target_changed' }
  }

  // Only a successful injection may replace the previous session of this tab.
  if (!isBridgeContextCurrent(startContext)) {
    return { success: false, error: SELECTOR_UNREACHABLE }
  }
  const previous = selectorSessions.filter((session) => session.tabId === tabId)
  let hasCancelledPrevious = false
  for (const session of previous) {
    if (session.state !== 'saved' && session.state !== 'cancelled') {
      session.state = 'cancelled'
      hasCancelledPrevious = true
    }
  }
  if (hasCancelledPrevious) {
    await persistSelectorSessions()
  }
  if (!isBridgeContextCurrent(startContext)) {
    return { success: false, error: SELECTOR_UNREACHABLE }
  }

  const sessionId = crypto.randomUUID()
  const requestId = crypto.randomUUID()
  const session = createSelectorSession({
    sessionId,
    requestId,
    tabId,
    injectionResult: result,
    target,
    field: 'pair',
    mode: 'learn'
  })
  await openSelectorSession(session)
  if (!isBridgeContextCurrent(startContext)) {
    return { success: false, error: SELECTOR_UNREACHABLE }
  }

  const initMessage = {
    type: 'studynative_selector_learn',
    sessionId,
    startHref: target.url
  }
  try {
    const response = await sendSelectorInit(tabId, initMessage, session.documentId)
    if (response && response.ok === false) {
      const reason = typeof response.reason === 'string' ? response.reason : ''
      const outcome = reason === 'start_href_mismatch' ? 'target_changed' : 'cannot_inject'
      await updateSelectorSession(sessionId, { state: 'failed', outcome })
      return { success: false, error: outcome, ...(reason ? { detail: reason } : {}) }
    }
  } catch (error) {
    const detail = errorMessage(error)
    await updateSelectorSession(sessionId, { state: 'failed', outcome: 'cannot_inject' })
    return { success: false, error: 'cannot_inject', detail }
  }

  return { success: true, sessionId, hostname: target.host }
}

/** Sends one pick to the app and tells the panel what the app did with it. */
async function postSelectorPick(session, payload, allowReconnect = true) {
  if (isProfileRevoked) return { state: SELECTOR_REVOKED }
  const requestContext = captureBridgeContext()
  if (!isBridgeContextCurrent(requestContext)) {
    return { state: SELECTOR_REJECTED, message: 'Seçim oturumu iptal edildi.' }
  }
  const secret = requestContext.secret
  if (!secret) return { state: SELECTOR_UNPAIRED }

  if (!bridgePort || selectorSupported !== true) {
    const bridge = await resolveSelectorBridge()
    if (!isBridgeContextCurrent(requestContext)) {
      return { state: SELECTOR_REJECTED, message: 'Seçim oturumu iptal edildi.' }
    }
    if (bridge.state !== 'ok') {
      return {
        state: bridge.state === SELECTOR_UNSUPPORTED ? SELECTOR_REJECTED : bridge.state
      }
    }
  }
  // A pick belongs to the environment and the session it was started in:
  // an environment switch clears its session and must not let the pick land
  // in the other app.
  if (
    !isBridgeContextCurrent(requestContext) ||
    !selectorSessions.some((entry) => entry.sessionId === session.sessionId)
  ) {
    return { state: SELECTOR_REJECTED, message: 'Seçim oturumu iptal edildi.' }
  }

  const body = JSON.stringify(
    session.field === 'pair'
      ? {
          version: SELECTOR_TRANSFER_VERSION,
          requestId: session.requestId,
          hostname: session.hostname,
          ...(session.siteId ? { siteId: session.siteId } : {}),
          field: 'pair',
          input: payload.input,
          button: payload.button,
          sourceUrl: payload.sourceUrl,
          ...(payload.discovery && typeof payload.discovery === 'object'
            ? { discovery: payload.discovery }
            : {})
        }
      : {
          version: SELECTOR_TRANSFER_VERSION,
          requestId: session.requestId,
          hostname: session.hostname,
          ...(session.siteId ? { siteId: session.siteId } : {}),
          field: session.field,
          selector: payload.selector,
          candidates: payload.candidates,
          fingerprint: payload.fingerprint,
          sourceUrl: payload.sourceUrl
        }
  )
  const headers = {
    ...baseHeaders(),
    'Content-Type': 'application/json',
    [SELECTOR_REQUEST_ID_HEADER]: session.requestId
  }

  try {
    headers['x-hmac-signature'] = await computeHmac(
      selectorTransferSigningPayload(session.requestId, body),
      secret
    )
    if (!isBridgeContextCurrent(requestContext)) {
      return { state: SELECTOR_REJECTED, message: 'Seçim oturumu iptal edildi.' }
    }
    let response
    try {
      response = await fetch(`http://${BRIDGE_HOST}:${bridgePort}${SELECTOR_TRANSFER_PATH}`, {
        method: 'POST',
        headers,
        body,
        // The transfer is now only a signed HTTP hop plus one local config write.
        // Ten seconds is far above that path while still ending a stalled bridge;
        // it is deliberately not extended to cover work the app no longer does.
        signal: AbortSignal.timeout(10000)
      })
    } catch (fetchError) {
      if (!isBridgeContextCurrent(requestContext)) {
        return { state: SELECTOR_REJECTED, message: 'Seçim oturumu iptal edildi.' }
      }
      if (
        allowReconnect &&
        fetchError &&
        fetchError.name !== 'TimeoutError' &&
        typeof bridgePort === 'number'
      ) {
        // The cached port can be stale after StudyNative restarts on another
        // port. Forget it and rediscover the bridge once before giving up.
        bridgePort = null
        selectorSupported = false
        await persistState({ bridgePort: null, bridgeInstanceId: null, [SELECTOR_SITES_KEY]: [] })
        if (!isBridgeContextCurrent(requestContext)) {
          return { state: SELECTOR_REJECTED, message: 'Seçim oturumu iptal edildi.' }
        }
        const bridge = await resolveSelectorBridge()
        if (!isBridgeContextCurrent(requestContext)) {
          return { state: SELECTOR_REJECTED, message: 'Seçim oturumu iptal edildi.' }
        }
        if (bridge.state === 'ok') {
          return postSelectorPick(session, payload, false)
        }
        return {
          state: bridge.state === SELECTOR_UNSUPPORTED ? SELECTOR_REJECTED : bridge.state
        }
      }
      throw fetchError
    }

    let result = null
    try {
      result = await response.json()
    } catch {
      result = null
    }
    if (!isBridgeContextCurrent(requestContext)) {
      return { state: SELECTOR_REJECTED, message: 'Seçim oturumu iptal edildi.' }
    }
    const error = typeof result?.error === 'string' ? result.error : ''

    if (response.ok) {
      if (result?.status === 'saved' || result?.saved === true) {
        return {
          state: SELECTOR_SAVED,
          ...(typeof result?.hostname === 'string' && result.hostname
            ? { hostname: result.hostname }
            : {})
        }
      }
      return { state: SELECTOR_REJECTED, message: 'Aktarım kaydedilmedi.' }
    }
    const authRefusal = await classifyBridgeAuthRefusal(response, result)
    if (!isBridgeContextCurrent(requestContext)) {
      return { state: SELECTOR_REJECTED, message: 'Seçim oturumu iptal edildi.' }
    }
    if (authRefusal === 'unauthorized') return { state: SELECTOR_UNPAIRED }
    if (authRefusal === 'revoked') {
      if (!isBridgeContextCurrent(requestContext)) {
        return { state: SELECTOR_REJECTED, message: 'Seçim oturumu iptal edildi.' }
      }
      await setProfileRevoked(true, requestContext)
      if (!isBridgeContextCurrent(requestContext)) {
        return { state: SELECTOR_REJECTED, message: 'Seçim oturumu iptal edildi.' }
      }
      return { state: SELECTOR_REVOKED }
    }
    if (response.status === 409 && error === 'duplicate_request') {
      // An older bridge answers a retry with this and no outcome. Claiming the
      // pick was saved would be a false success, and reusing the id would hit
      // the same answer again. The user starts a fresh pick instead.
      return {
        state: SELECTOR_REJECTED,
        message: 'Bu seçim oturumu tamamlandı. Seçimi kapatıp yeniden başlatın.'
      }
    }
    if (response.status === 409 && error === 'request_id_reuse') {
      return {
        state: SELECTOR_REJECTED,
        message: 'Bu seçim isteği farklı bir seçimle çakıştı. Seçimi kapatıp yeniden başlatın.'
      }
    }
    if (response.status === 499 && error === 'cancelled') {
      return {
        state: SELECTOR_REJECTED,
        message: 'Aktarım yarıda kesildi. Lütfen seçimi yeniden deneyin.'
      }
    }
    if ((response.status === 408 || response.status === 504) && error === 'request_timeout') {
      return { state: SELECTOR_TIMEOUT }
    }
    if (error === 'save_failed') {
      // The payload was accepted but the config write did not commit. This is
      // not a connection failure and must not be shown as one.
      return { state: SELECTOR_SAVE_FAILED }
    }
    if (response.status >= 500 && error === 'internal_error') {
      // The app is reachable but its own processing failed. A retry can work,
      // and it is not the same user action as reconnecting to a closed app.
      return { state: SELECTOR_INTERNAL_ERROR }
    }
    if (response.status === 404) return { state: SELECTOR_REJECTED }
    if (response.status >= 500) return { state: SELECTOR_UNREACHABLE }
    return { state: SELECTOR_REJECTED, reason: error || `status_${response.status}` }
  } catch (error) {
    // AbortSignal.timeout rejects with a TimeoutError, not a network error.
    // Mixing the two told the user StudyNative was closed while it was still
    // working, and hid the one actionable difference: retry versus reconnect.
    if (error && error.name === 'TimeoutError') {
      console.warn('[StudyNative Bridge] The pick timed out')
      return { state: SELECTOR_TIMEOUT }
    }
    console.warn('[StudyNative Bridge] The pick could not be sent:', errorMessage(error))
    return { state: SELECTOR_UNREACHABLE }
  }
}

/**
 * Tells the open side panel that a pick produced a result.
 *
 * The panel no longer closes itself while the pick runs, so the result has to
 * reach it without a reload. Nobody listening (the panel is closed) is the
 * normal case and not an error.
 */
function broadcastSelectorOutcome(outcome) {
  try {
    chrome.runtime.sendMessage({ type: 'selector_outcome', outcome }, () => {
      void chrome.runtime.lastError
    })
  } catch {
    // A worker without a runtime page to answer keeps the stored outcome.
  }
}

function minimizeSelectorSourceUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl) return ''
  try {
    const parsed = new URL(rawUrl)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return ''
    return `${parsed.origin}${parsed.pathname || '/'}`
  } catch {
    return ''
  }
}

async function computeSelectorPayloadDigest(session, payload) {
  const canonical =
    session.field === 'pair'
      ? JSON.stringify({
          version: SELECTOR_TRANSFER_VERSION,
          hostname: session.hostname,
          siteId: session.siteId || '',
          field: 'pair',
          input: payload.input,
          button: payload.button,
          sourceUrl: payload.sourceUrl || '',
          ...(payload.discovery && typeof payload.discovery === 'object'
            ? { discovery: payload.discovery }
            : {})
        })
      : JSON.stringify({
          version: SELECTOR_TRANSFER_VERSION,
          hostname: session.hostname,
          siteId: session.siteId || '',
          field: session.field,
          selector: payload.selector,
          candidates: Array.isArray(payload.candidates) ? payload.candidates : [],
          fingerprint: payload.fingerprint || null,
          sourceUrl: payload.sourceUrl || ''
        })
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function stripInputFingerprintText(fingerprint) {
  if (!fingerprint || typeof fingerprint !== 'object') return fingerprint
  const copy = { ...fingerprint }
  delete copy.text
  return copy
}

/** A result from one tab, bound to its own session and document. */
async function handleSelectorPickResult(message, sender) {
  await stateReady
  const handlerContext = captureBridgeContext()
  if (!isBridgeContextCurrent(handlerContext)) {
    return { ok: false, state: SELECTOR_REJECTED, message: 'Seçim oturumu bulunamadı.' }
  }
  pruneSelectorSessions()

  if (sender?.id !== undefined && sender.id !== chrome.runtime?.id) {
    return { ok: false, state: SELECTOR_REJECTED, message: 'Seçim oturumu bulunamadı.' }
  }
  const tabId = sender?.tab?.id
  const sessionId = typeof message.sessionId === 'string' ? message.sessionId : ''
  if (!Number.isInteger(tabId) || !sessionId) {
    return { ok: false, state: SELECTOR_REJECTED, message: 'Seçim oturumu bulunamadı.' }
  }
  const session = selectorSessions.find((entry) => entry.sessionId === sessionId)
  if (!session || session.tabId !== tabId || isSelectorSessionExpired(session)) {
    return { ok: false, state: SELECTOR_REJECTED, message: 'Seçim oturumu bulunamadı.' }
  }
  // The document check keeps a result from a previous page (the tab navigated
  // and the new page injected its own script) out of this session.
  if (!Number.isInteger(sender.frameId) || sender.frameId !== session.frameId) {
    return { ok: false, state: SELECTOR_REJECTED, message: 'Seçim başka bir çerçeveden geldi.' }
  }
  if (session.documentId && sender.documentId !== session.documentId) {
    return { ok: false, state: SELECTOR_REJECTED, message: 'Seçim eski bir sayfadan geldi.' }
  }

  const payload = message.payload
  if (!payload || typeof payload !== 'object') {
    return { ok: false, state: SELECTOR_REJECTED, message: 'Seçim verisi eksik.' }
  }
  if (session.field !== message.field) {
    return { ok: false, state: SELECTOR_REJECTED, message: 'Hedef alan uyuşmuyor.' }
  }

  const minimizedSourceUrl = minimizeSelectorSourceUrl(payload.sourceUrl)
  let normalizedPayload
  let displaySelector
  if (session.field === 'pair') {
    const input = payload.input
    const button = payload.button
    if (
      !input ||
      typeof input !== 'object' ||
      typeof input.selector !== 'string' ||
      input.selector.length === 0 ||
      !button ||
      typeof button !== 'object' ||
      typeof button.selector !== 'string' ||
      button.selector.length === 0
    ) {
      return { ok: false, state: SELECTOR_REJECTED, message: 'Seçici eksik.' }
    }
    normalizedPayload = {
      input: {
        ...input,
        fingerprint: stripInputFingerprintText(input.fingerprint)
      },
      button: { ...button },
      sourceUrl: minimizedSourceUrl,
      ...(payload.discovery && typeof payload.discovery === 'object'
        ? { discovery: payload.discovery }
        : {})
    }
    displaySelector = `${input.selector} · ${button.selector}`
  } else {
    if (typeof payload.selector !== 'string' || payload.selector.length === 0) {
      return { ok: false, state: SELECTOR_REJECTED, message: 'Seçici eksik.' }
    }
    normalizedPayload = {
      ...payload,
      fingerprint:
        session.field === 'input'
          ? stripInputFingerprintText(payload.fingerprint)
          : payload.fingerprint,
      sourceUrl: minimizedSourceUrl
    }
    displaySelector = payload.selector
  }
  const payloadDigest = await computeSelectorPayloadDigest(session, normalizedPayload)

  if (session.state === 'cancelled') {
    return { ok: false, state: SELECTOR_REJECTED, message: 'Seçim oturumu iptal edildi.' }
  }
  if (session.state === 'failed') {
    return { ok: false, state: SELECTOR_REJECTED, message: 'Seçim oturumu geçersiz.' }
  }
  if (session.state === 'saved') {
    if (session.lastPayloadDigest && session.lastPayloadDigest === payloadDigest) {
      return { ok: true, state: SELECTOR_SAVED }
    }
    return {
      ok: false,
      state: SELECTOR_REJECTED,
      message: 'Bu oturum zaten farklı bir seçimle tamamlandı.'
    }
  }

  // Two confirms of the exact same payload share one write; a different
  // payload arriving while another send is in flight must never share it.
  const running = selectorSends.get(sessionId)
  if (running) {
    if (running.payloadDigest === payloadDigest) return running.promise
    return {
      ok: false,
      state: SELECTOR_REJECTED,
      message: 'Önceki seçim aktarımı devam ediyor.'
    }
  }

  let requestId = session.requestId
  const payloadChanged = session.lastPayloadDigest
    ? session.lastPayloadDigest !== payloadDigest
    : Boolean(session.lastSelector && session.lastSelector !== displaySelector)
  if (payloadChanged || !requestId) {
    // Any meaningful payload change (selector, candidates, fingerprint, or URL)
    // gets a fresh idempotency key so the bridge does not reject it as a conflict.
    requestId = crypto.randomUUID()
    session.requestId = requestId
  }
  session.lastSelector = displaySelector
  session.lastPayloadDigest = payloadDigest

  const run = (async () => {
    await updateSelectorSession(sessionId, {
      state: 'sending',
      requestId,
      lastSelector: displaySelector,
      lastPayloadDigest: payloadDigest
    })
    const outcome = await postSelectorPick(session, normalizedPayload)
    if (!isBridgeContextCurrent(handlerContext)) {
      return {
        ok: false,
        state: SELECTOR_REJECTED,
        retryable: false,
        message: 'Seçim oturumu iptal edildi.'
      }
    }

    const current = selectorSessions.find((entry) => entry.sessionId === sessionId)
    if (!current) {
      // The session was removed while the request was in flight (an
      // environment switch clears them). Report the real transfer result to
      // the caller but never write it into the new state or publish it.
      if (outcome.state === SELECTOR_SAVED) {
        return { ok: true, state: SELECTOR_SAVED, retryable: false }
      }
      const finalState =
        outcome.state === SELECTOR_REJECTED ||
        outcome.state === SELECTOR_UNPAIRED ||
        outcome.state === SELECTOR_REVOKED
          ? 'failed'
          : 'retryable'
      return {
        ok: false,
        state: outcome.state,
        retryable: finalState === 'retryable',
        ...(outcome.reason ? { reason: outcome.reason } : {}),
        ...(outcome.message ? { message: outcome.message } : {})
      }
    }
    const wasCancelled = current.state === 'cancelled'
    const hasNewerTabSession = selectorSessions.some(
      (entry) =>
        entry.tabId === session.tabId &&
        entry.sessionId !== sessionId &&
        entry.startedAt >= session.startedAt &&
        entry.state !== 'cancelled'
    )

    if (outcome.state === SELECTOR_SAVED) {
      await updateSelectorSession(sessionId, { state: 'saved', outcome: outcome.state })
      if (!isBridgeContextCurrent(handlerContext)) {
        return {
          ok: false,
          state: SELECTOR_REJECTED,
          retryable: false,
          message: 'Seçim oturumu iptal edildi.'
        }
      }
      if (!hasNewerTabSession) {
        const record = {
          state: outcome.state,
          tabId: session.tabId,
          hostname: outcome.hostname || session.hostname,
          field: session.field,
          selector: displaySelector,
          at: Date.now()
        }
        selectorLastOutcome = record
        await persistState({ [SELECTOR_LAST_OUTCOME_KEY]: record })
        broadcastSelectorOutcome(record)
      }
      return { ok: true, state: SELECTOR_SAVED, retryable: false }
    }

    if (wasCancelled) {
      // The cancel handler already announced the cancellation. Publishing a
      // second outcome here turned the user's cancel into a generic "retry"
      // error in the panel when the transfer failed afterwards; the caller
      // still gets the rejected answer below, so nothing is hidden from the
      // page that asked.
      return {
        ok: false,
        state: SELECTOR_REJECTED,
        retryable: false,
        message: 'Seçim oturumu iptal edildi.'
      }
    }

    const finalState =
      outcome.state === SELECTOR_REJECTED ||
      outcome.state === SELECTOR_UNPAIRED ||
      outcome.state === SELECTOR_REVOKED
        ? 'failed'
        : 'retryable'

    const record = {
      state: outcome.state,
      tabId: session.tabId,
      hostname: session.hostname,
      field: session.field,
      selector: displaySelector,
      at: Date.now(),
      ...(outcome.reason ? { reason: outcome.reason } : {}),
      ...(outcome.message ? { message: outcome.message } : {})
    }
    await updateSelectorSession(sessionId, { state: finalState, outcome: outcome.state })
    if (!isBridgeContextCurrent(handlerContext)) {
      return {
        ok: false,
        state: SELECTOR_REJECTED,
        retryable: false,
        message: 'Seçim oturumu iptal edildi.'
      }
    }
    if (!hasNewerTabSession) {
      selectorLastOutcome = record
      await persistState({ [SELECTOR_LAST_OUTCOME_KEY]: record })
      broadcastSelectorOutcome(record)
    }

    return {
      ok: false,
      state: outcome.state,
      retryable: finalState === 'retryable',
      ...(outcome.reason ? { reason: outcome.reason } : {}),
      ...(outcome.message ? { message: outcome.message } : {})
    }
  })()

  selectorSends.set(sessionId, { payloadDigest, promise: run })
  try {
    return await run
  } finally {
    if (selectorSends.get(sessionId)?.promise === run) selectorSends.delete(sessionId)
  }
}

/** What the panel shows: connection, the active tab's site, the last result. */
async function buildSelectorState(tabId) {
  const bridge = await resolveSelectorBridge()
  const url = await readTabUrl(tabId)
  const host = hostOfUrl(url)
  const match = host ? findSelectorSiteMatch(host, pathOfUrl(url)) : null
  const site = match && !match.ambiguous ? match.site : null
  const missingStatus = { input: 'missing', button: 'missing' }
  const status = site
    ? (host && site.hostStatuses && site.hostStatuses[host]) ||
      (host === site.hostname ? site.status : null) ||
      site.canonicalStatus ||
      missingStatus
    : null
  const capability =
    selectorSupported === null ? null : selectorSupported === true ? 'selectors' : 'none'
  const permission = host ? await hasSelectorPermission(host) : false
  const activeSession = selectorSessions.find(
    (entry) => entry.tabId === tabId && entry.state === 'active'
  )

  return {
    supported: capability,
    connection: bridge.state,
    host,
    permission,
    ambiguous: Boolean(match && match.ambiguous),
    site: site
      ? {
          siteId: site.siteId,
          displayName: site.displayName,
          hostname: site.hostname,
          pathPrefix: site.pathPrefix || null,
          fields: site.fields,
          status
        }
      : null,
    activeSession: activeSession
      ? {
          sessionId: activeSession.sessionId,
          field: activeSession.field,
          ...(activeSession.mode ? { mode: activeSession.mode } : {}),
          hostname: activeSession.hostname,
          startedAt: activeSession.startedAt
        }
      : null,
    lastOutcome: selectorLastOutcome
  }
}
