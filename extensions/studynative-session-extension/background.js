/**
 * The site session bridge of the StudyNative Chrome extension.
 *
 * The extension does not know which sites the app wants: it asks the app over
 * the loopback bridge, reads the cookies of the sites the app names and hands
 * them over — one packet per site.
 *
 * The bridge is a plain HTTP server in the app, so every request carries the
 * extension's origin and a signature over its own body. The app decides what
 * to do with a packet; this side only reads cookies and never writes them.
 *
 * MV3 service workers are killed after ~30s of inactivity and every module
 * level variable resets with them. Everything the worker has to remember
 * between two runs therefore lives in `chrome.storage.session`, and the
 * reconnect is driven by the alarm system rather than by a timer.
 */

// Helpers shared with the side panel (see lib/errorUtils.js,
// lib/hostPatterns.js, lib/extensionHelpers.js and lib/profileName.js).
importScripts(
  'lib/errorUtils.js',
  'lib/hostPatterns.js',
  'lib/extensionHelpers.js',
  'lib/profileName.js'
)

const BRIDGE_HOST = '127.0.0.1'
/**
 * The loopback port ranges of the two StudyNative app environments.
 *
 * One unified Chrome extension talks to both the installed release app (`prod`)
 * and the `npm run dev` app (`dev`). Keeping their port ranges disjoint lets
 * both apps run side by side while the extension targets one environment at a
 * time and keeps separate pairing codes for each.
 */
const PROD_PORT_RANGE = { start: 51999, end: 52009 }
const DEV_PORT_RANGE = { start: 52010, end: 52020 }
const TARGET_ENVIRONMENT_KEY = 'targetEnvironment'
/** Which StudyNative app environment this worker currently targets (`prod` or `dev`). */
let targetEnvironment = 'prod'
let PORT_START = PROD_PORT_RANGE.start
let PORT_END = PROD_PORT_RANGE.end
/**
 * Bumped whenever the active environment or committed pairing code changes.
 *
 * In-flight requests capture this context and must prove it is still current
 * before writing state, so a response from the old environment cannot mutate
 * the new one (even after an A -> B -> A switch with the same secret).
 */
let bridgeContextGeneration = 0

function captureBridgeContext() {
  return {
    generation: bridgeContextGeneration,
    environment: targetEnvironment,
    secret: bridgeSecret
  }
}

function isBridgeContextCurrent(context) {
  return (
    Boolean(context) &&
    context.generation === bridgeContextGeneration &&
    context.environment === targetEnvironment &&
    context.secret === bridgeSecret
  )
}

function normalizeEnvironment(value) {
  return value === 'dev' ? 'dev' : 'prod'
}

function otherEnvironment(env) {
  return env === 'dev' ? 'prod' : 'dev'
}

function portRangeForEnvironment(env) {
  return env === 'dev' ? DEV_PORT_RANGE : PROD_PORT_RANGE
}

function secretStorageKeyFor(env = targetEnvironment) {
  return env === 'dev' ? 'bridgeSecretDev' : 'bridgeSecret'
}

function revokedStorageKeyFor(env = targetEnvironment) {
  return env === 'dev' ? 'profileRevokedDev' : 'profileRevoked'
}

function applyTargetEnvironmentRange(env) {
  const normalized = normalizeEnvironment(env)
  targetEnvironment = normalized
  const range = portRangeForEnvironment(normalized)
  PORT_START = range.start
  PORT_END = range.end
}
const SCAN_INTERVAL_MS = 30000
const SCAN_ALARM = 'studynativeScan'
const HEARTBEAT_ALARM = 'studynativeHeartbeat'
/**
 * The app has to learn about a switch the user just flipped within 30 seconds,
 * and 30 seconds is the shortest period `chrome.alarms` accepts.
 */
const POLL_INTERVAL_MIN = 0.5
const PROTOCOL_VERSION = 4
const HEALTH_PATH = '/api/health'
const SITE_LIST_PATH = '/api/sites'
const COOKIE_PATH = '/api/cookies'
/**
 * The magic selector transfer.
 *
 * A picked element is not a cookie packet: it has its own path, its own signed
 * payload and its own body, so it works while the session sync is off and can
 * never enter the cookie queue. The values are pinned in
 * `shared/constants/selectorTransfer.ts`; the bridge contract test re-reads
 * them so the two cannot drift.
 */
const SELECTOR_TRANSFER_PATH = '/api/selectors'
const SELECTOR_SITES_PATH = '/api/selectors/sites'
const SELECTOR_TRANSFER_VERSION = 1
const SELECTOR_REQUEST_ID_HEADER = 'x-studynative-request-id'
const SELECTOR_SITES_KEY = 'selectorSites'
const SELECTOR_SESSIONS_KEY = 'selectorSessions'
const SELECTOR_LAST_OUTCOME_KEY = 'selectorLastOutcome'
/** A pick longer than this is forgotten; the content script is gone by then. */
const SELECTOR_SESSION_TTL_MS = 10 * 60 * 1000
/** How many live picks are remembered at once. */
const MAX_SELECTOR_SESSIONS = 8
const PROFILE_ID_KEY = 'profileId'
const PROFILE_NAME_KEY = 'profileName'
const PROFILE_NAME_PATH = '/api/profile/name'
const PROFILE_REPAIR_PATH = '/api/profile/repair'
const PROFILE_REVOKED_ERROR = 'profile_revoked'
/**
 * The cookie changes of one site are collected for this long, so that a login
 * writes one packet instead of a dozen. The queue is also written to the
 * session store: a service worker that is killed inside this window still
 * delivers the change when it is woken up again.
 */
const COOKIE_DEBOUNCE_MS = 2000
/** How soon a packet the app asked to retry is sent again. */
const RETRY_DELAY_MS = 1000
/**
 * The pairing code the user copies from the app's settings page.
 *
 * It is stored in `chrome.storage.local` by the popup and read by this worker.
 * The code is never fetched over HTTP: any local process can send an `Origin`
 * header, so the shared secret only travels by the user's copy/paste.
 */
const STORAGE_KEYS = [
  TARGET_ENVIRONMENT_KEY,
  'bridgeSecret',
  'lastConfigVersion',
  'knownTargets',
  'bridgePort',
  'bridgeInstanceId',
  'pendingSiteIds',
  'pendingChangedDomains',
  'pairingInvalid',
  'outdatedState',
  'tooLargeSiteIds',
  'lastSelectedProfileId',
  'lastSelectionVersion',
  'profileRevoked',
  SELECTOR_SITES_KEY,
  SELECTOR_SESSIONS_KEY,
  SELECTOR_LAST_OUTCOME_KEY
]

/** The sync with the app went through. */
const SYNC_OK = 'ok'
/** The bridge did not answer at all. */
const SYNC_UNREACHABLE = 'unreachable'
/** The bridge answered but refused a packet. */
const SYNC_REFUSED = 'refused'
/** This Chrome profile is not the cookie source the user selected. */
const SYNC_NOT_SELECTED = 'not_selected'
/** The user removed this profile in StudyNative; only an explicit pair revives it. */
const SYNC_REVOKED = 'revoked'
/** The app answered, but the pairing code it was signed with is not its own. */
const SYNC_UNAUTHORIZED = 'unauthorized'
/** The browser holds no session for the sites that were pushed. */
const SYNC_NO_COOKIES = 'no_cookies'
/** The extension may not read the sites that were pushed. */
const SYNC_PERMISSION_MISSING = 'permission_missing'
/** Some sessions were imported, some sites had nothing to import. */
const SYNC_PARTIAL = 'partial'
/** The cookies were taken, but the site storage part failed or is unknown. */
const SYNC_STORAGE_INCOMPLETE = 'storage_incomplete'

/** The app imported the packet (or took a packet that carried no cookies). */
const PACKET_SENT = 'sent'
/** The cookies were taken, but the site storage part was not confirmed. */
const PACKET_STORAGE_INCOMPLETE = 'storage_incomplete'
/** The app recorded the browser state; there was nothing to import. */
const PACKET_ACCEPTED = 'accepted'
/** The app refused the packet because it was too large to read. */
const PACKET_TOO_LARGE = 'too_large'
/** The app refused the packet for good; the same packet cannot succeed. */
const PACKET_REFUSED = 'refused'
/** The app refused the packet for now and asked for a fresh round. */
const PACKET_RETRY = 'retry'
/** The request never reached the app. */
const PACKET_UNREACHABLE = 'unreachable'

let isConnected = false
let cookieDebounceTimer = null
const changedDomains = new Set()
let bridgeSecret = null
/** The id of this Chrome profile's extension instance. */
let profileId = null
/** The name the user gave this Chrome profile. */
let profileName = DEFAULT_PROFILE_NAME
/** The permanent number StudyNative assigned to this profile, when it knows it. */
let profileNumber = null
/** Whether StudyNative removed this profile; only the pair action can clear it. */
let isProfileRevoked = false
/** Whether the app rejected the pairing code the worker currently holds. */
let isPairingInvalid = false
/** The profile the app last named as the cookie source. */
let lastSelectedProfileId = null
/** The app's selection revision this worker last saw. */
let lastSelectionVersion = null
/** The running bridge this worker last talked to (a restart changes it). */
let bridgeInstanceId = null
let lastConfigVersion = null
let knownTargets = []
/** The port the bridge was last seen on. */
let bridgePort = null
/** The sites whose packet the app refused; they are pushed again. */
let pendingSiteIds = new Set()
/** The sites whose packet did not fit into the app; they are not pushed again. */
let tooLargeSiteIds = new Set()
/** The state the app was last told about while it speaks an older protocol. */
let outdatedState = null
/** Whether the last answered site list named this profile as the source. */
let lastSelectionWasSource = null
let isAutoSyncEnabled = true
/** What the last push sent, so that the same state is not sent twice. */
let lastPush = null
let pendingSend = Promise.resolve(SYNC_OK)
/** The scan that is running, so that two callers share one connection state. */
let scanInFlight = null
/** The alarm transition that is running, so that two modes never coexist. */
let alarmSwitch = Promise.resolve()
/** The timer of a packet the app asked to retry. */
let retryTimer = null
/**
 * How many retries one site's packet has used up.
 *
 * In memory on purpose: the cap is reached within seconds of the first answer,
 * so a worker restart cannot resurrect an endless loop, and a persisted counter
 * would keep blocking a site the user has since fixed.
 */
let siteRetryAttempts = new Map()
/** Whether the pairing probe is running with a code the worker does not own yet. */
let isPairingInFlight = false
/** The pairing requests that are running, one at a time. */
let pairingQueue = Promise.resolve()
/** The last write of the changed-domain queue. */
let changedDomainsWrite = Promise.resolve()
/** The sites and fields the magic selector may target, as the app named them. */
let selectorSites = []
/** Whether the app understands the selector transfer (null: not asked yet). */
let selectorSupported = null
/** The picks this worker is driving; written to the session store. */
let selectorSessions = []
/** Serializes the session-store writes. */
let selectorSessionsWrite = Promise.resolve()
/** The last transfer result, so a reopened popup can show it. */
let selectorLastOutcome = null
/** The sends that are running, one per pick session. */
const selectorSends = new Map()

async function computeHmac(body, secret) {
  const encoder = new TextEncoder()
  const keyData = encoder.encode(secret)
  const bodyData = encoder.encode(body)
  const key = await crypto.subtle.importKey(
    'raw',
    keyData,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const signature = await crypto.subtle.sign('HMAC', key, bodyData)
  const hashArray = [...new Uint8Array(signature)]
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('')
}

function getExtensionOrigin() {
  try {
    return `chrome-extension://${chrome.runtime.id}`
  } catch {
    return ''
  }
}

/**
 * The automatic display name of a numbered profile.
 *
 * StudyNative owns the number; the extension only renders it. A custom name always
 * wins, and clearing the custom name falls back to this value.
 */
function defaultProfileName(number) {
  return Number.isInteger(number) && number > 0 ? `Profil ${number}` : DEFAULT_PROFILE_NAME
}

/** Writes the authoritative display name to both stores the popup reads. */
async function persistProfileName(name) {
  const normalized = normalizeProfileName(name) || DEFAULT_PROFILE_NAME
  profileName = normalized
  await persistState({ [PROFILE_NAME_KEY]: normalized })
  try {
    await chrome.storage.local.set({ [PROFILE_NAME_KEY]: normalized })
  } catch (error) {
    console.warn('[StudyNative Bridge] The profile name could not be saved:', errorMessage(error))
  }
  await applyActionIdentity()
}

/**
 * The headers every request to the bridge carries.
 *
 * Chrome gives every profile a separate extension storage, so `profileId` is
 * different in each profile even though the extension files are the same. The
 * name is URL-encoded because it may contain Turkish characters, and HTTP
 * header values are not Unicode.
 */
function baseHeaders(env = targetEnvironment) {
  const headers = {
    'x-protocol-version': String(PROTOCOL_VERSION),
    // Names the target app environment, so a bridge of the other environment
    // refuses the request even when both apps are running side by side.
    'x-studynative-environment': normalizeEnvironment(env)
  }
  const origin = getExtensionOrigin()
  if (origin) headers['Origin'] = origin
  if (profileId) headers['x-studynative-profile-id'] = profileId
  if (profileName) headers['x-studynative-profile-name'] = encodeURIComponent(profileName)
  return headers
}

/** The payload the HMAC covers: the profile id plus the request payload. */
function signingPayload(payload) {
  return `${profileId || ''}\n${payload}`
}

/**
 * Makes sure this profile has an id and a name.
 *
 * The id is created once and kept in `chrome.storage.local`, which is separate
 * per Chrome profile. It is what lets the app tell two installed copies of the
 * same extension apart.
 */
async function ensureProfileIdentity() {
  try {
    const stored = await chrome.storage.local.get([PROFILE_ID_KEY, PROFILE_NAME_KEY])
    let id = typeof stored[PROFILE_ID_KEY] === 'string' ? stored[PROFILE_ID_KEY].trim() : ''
    if (!id) {
      id = crypto.randomUUID()
      await chrome.storage.local.set({ [PROFILE_ID_KEY]: id })
    }
    profileId = id
    profileName = normalizeProfileName(stored[PROFILE_NAME_KEY]) || DEFAULT_PROFILE_NAME
    if (profileName !== stored[PROFILE_NAME_KEY]) {
      await chrome.storage.local.set({ [PROFILE_NAME_KEY]: profileName })
    }
    await applyActionIdentity()
  } catch (error) {
    console.warn(
      '[StudyNative Bridge] The profile identity could not be read:',
      errorMessage(error)
    )
  }
}

/** Shows the profile name on the toolbar button and in its tooltip. */
async function applyActionIdentity() {
  if (!chrome.action) return
  try {
    const build = targetEnvironment === 'dev' ? ' (Dev)' : ''
    const revoked = isProfileRevoked ? " — StudyNative'den kaldırıldı" : ''
    const title = profileName
      ? `StudyNative Site Sessions${build} — ${profileName}${revoked}`
      : `StudyNative Site Sessions${build}${revoked}`
    await chrome.action.setTitle({ title })
    const badge = [...profileName.replaceAll(/\s+/g, '')].slice(0, 4).join('').toUpperCase()
    await chrome.action.setBadgeText({ text: badge })
    if (chrome.action.setBadgeBackgroundColor) {
      // A different badge colour shows at a glance whether the extension is
      // currently targeting the release app or the development app.
      await chrome.action.setBadgeBackgroundColor({
        color: targetEnvironment === 'dev' ? '#0ea5e9' : '#4f46e5'
      })
    }
  } catch (error) {
    console.warn('[StudyNative Bridge] The profile name could not be shown:', errorMessage(error))
  }
}

const MAX_TARGET_STORAGE_KEYS = 16
const MAX_TARGET_STORAGE_KEY_BYTES = 128
const PROHIBITED_TARGET_STORAGE_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

/** Normalizes the allowlisted storage keys of one target like the packet parser. */
function normalizeTargetStorageKeys(value) {
  if (!Array.isArray(value)) return []
  const keys = []
  const seen = new Set()
  for (const rawKey of value) {
    if (typeof rawKey !== 'string') continue
    const key = rawKey.trim()
    if (!key || seen.has(key)) continue
    if (PROHIBITED_TARGET_STORAGE_KEYS.has(key)) continue
    if (new TextEncoder().encode(key).length > MAX_TARGET_STORAGE_KEY_BYTES) continue
    if (keys.length >= MAX_TARGET_STORAGE_KEYS) break
    seen.add(key)
    keys.push(key)
  }
  return keys
}

function normalizeTargets(value) {
  if (!Array.isArray(value)) return []
  const targets = []
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue
    const siteId = typeof entry.siteId === 'string' ? entry.siteId.trim() : ''
    if (!siteId) continue
    const domains = Array.isArray(entry.cookieDomains)
      ? entry.cookieDomains.filter(
          (domain) => typeof domain === 'string' && domain.trim().length > 0
        )
      : []
    const label = typeof entry.label === 'string' ? entry.label.trim().slice(0, 120) : ''
    const origins = []
    if (Array.isArray(entry.origins)) {
      for (const origin of entry.origins) {
        if (typeof origin !== 'string') continue
        const trimmed = origin.trim()
        if (!trimmed || trimmed.includes('?') || trimmed.includes('#')) continue
        try {
          const parsed = new URL(trimmed)
          if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') continue
          if (parsed.username || parsed.password) continue
          if (parsed.pathname !== '/' || parsed.search || parsed.hash) continue
          if (!origins.includes(parsed.origin)) origins.push(parsed.origin)
        } catch {
          // Ignore malformed origins; the app already validated the list.
        }
      }
    }
    const storageKeys = normalizeTargetStorageKeys(entry.storageKeys)
    targets.push({
      siteId,
      cookieDomains: domains,
      ...(origins.length > 0 ? { origins } : {}),
      ...(storageKeys.length > 0 ? { storageKeys } : {}),
      ...(label ? { label } : {})
    })
  }
  return targets
}

/**
 * The state of the last run.
 *
 * A restarted worker would otherwise believe that the app had changed its
 * configuration and would push its cookies on every single poll.
 */
async function readPersistedState() {
  // Read the persisted target environment first so the port range and
  // per-environment credentials are known before session state is restored.
  try {
    const envStored = await chrome.storage.local.get([TARGET_ENVIRONMENT_KEY])
    applyTargetEnvironmentRange(envStored?.[TARGET_ENVIRONMENT_KEY])
  } catch (error) {
    console.warn(
      '[StudyNative Bridge] The target environment could not be read:',
      errorMessage(error)
    )
    applyTargetEnvironmentRange('prod')
  }

  const area = storageArea()
  let hasSessionSecret = false
  if (area) {
    try {
      const stored = await area.get(STORAGE_KEYS)
      const storedEnv =
        stored && stored[TARGET_ENVIRONMENT_KEY] !== undefined
          ? normalizeEnvironment(stored[TARGET_ENVIRONMENT_KEY])
          : 'prod'
      if (stored && storedEnv === targetEnvironment) {
        if (typeof stored.bridgeSecret === 'string' && stored.bridgeSecret) {
          bridgeSecret = stored.bridgeSecret
          hasSessionSecret = true
        }
        if (typeof stored.lastConfigVersion === 'number') {
          lastConfigVersion = stored.lastConfigVersion
        }
        if (Array.isArray(stored.knownTargets)) {
          knownTargets = normalizeTargets(stored.knownTargets)
        }
        if (typeof stored.bridgePort === 'number') {
          bridgePort = stored.bridgePort
        }
        // The running bridge this worker last talked to. Without this, every
        // service-worker restart looks like a brand-new bridge and re-pushes every
        // session, even though the app never changed.
        if (typeof stored.bridgeInstanceId === 'string') {
          bridgeInstanceId = stored.bridgeInstanceId
        }
        if (Array.isArray(stored.pendingSiteIds)) {
          pendingSiteIds = new Set(stored.pendingSiteIds.filter((id) => typeof id === 'string'))
        }
        // A cookie change that was queued before the worker was killed is still
        // waiting: the next send that reaches the app applies it.
        if (Array.isArray(stored.pendingChangedDomains)) {
          for (const domain of stored.pendingChangedDomains) {
            if (typeof domain === 'string' && domain) changedDomains.add(domain)
          }
        }
        if (stored.pairingInvalid === true) {
          isPairingInvalid = true
        }
        if (Array.isArray(stored.tooLargeSiteIds)) {
          tooLargeSiteIds = new Set(stored.tooLargeSiteIds.filter((id) => typeof id === 'string'))
        }
        if (typeof stored.outdatedState === 'string') {
          outdatedState = stored.outdatedState
        }
        if (typeof stored.lastSelectedProfileId === 'string') {
          lastSelectedProfileId = stored.lastSelectedProfileId
        }
        if (typeof stored.lastSelectionVersion === 'number') {
          lastSelectionVersion = stored.lastSelectionVersion
        }
        if (stored.profileRevoked === true) {
          isProfileRevoked = true
        }
        if (Array.isArray(stored[SELECTOR_SITES_KEY])) {
          selectorSites = normalizeSelectorSites(stored[SELECTOR_SITES_KEY])
        }
        if (Array.isArray(stored[SELECTOR_SESSIONS_KEY])) {
          selectorSessions = normalizeSelectorSessions(stored[SELECTOR_SESSIONS_KEY])
        }
        if (
          stored[SELECTOR_LAST_OUTCOME_KEY] &&
          typeof stored[SELECTOR_LAST_OUTCOME_KEY] === 'object'
        ) {
          selectorLastOutcome = stored[SELECTOR_LAST_OUTCOME_KEY]
        }
      }
    } catch (error) {
      console.warn('[StudyNative Bridge] The saved state could not be read:', errorMessage(error))
    }
  }
  // Preferences and the pairing code survive browser restarts; transient
  // bridge state does not.
  try {
    const secretKey = secretStorageKeyFor(targetEnvironment)
    const revokedKey = revokedStorageKeyFor(targetEnvironment)
    const preferences = await chrome.storage.local.get(['autoSync', secretKey, revokedKey])
    isAutoSyncEnabled = preferences.autoSync !== false
    if (preferences[revokedKey] === true) {
      isProfileRevoked = true
    }
    // The session copy is the most recent one: the same worker wrote it after
    // the app verified the code, and it survives a worker restart. The local
    // copy is the fallback for a browser restart, when the session store is
    // empty. A local write that failed after a verified pairing must not make
    // its old code win over the verified one.
    if (!hasSessionSecret && typeof preferences[secretKey] === 'string' && preferences[secretKey]) {
      bridgeSecret = preferences[secretKey]
    }
  } catch (error) {
    console.warn(
      '[StudyNative Bridge] The saved preferences could not be read:',
      errorMessage(error)
    )
  }
  // The name, the environment and the revoked state were all loaded above;
  // update the toolbar identity now so a restored tombstone is visible too.
  await applyActionIdentity()
  // The wake-up listens for the sites of the saved list until the app names
  // its own list.
  applyWakeUpFilter()
}

/**
 * Switches which StudyNative app environment (`prod` or `dev`) this unified
 * extension targets, loading that environment's own saved pairing code and
 * clearing transient connection state from the other app.
 */
async function switchTargetEnvironment(nextEnv, options = {}) {
  bridgeContextGeneration += 1
  const switchToken = bridgeContextGeneration
  const normalized = normalizeEnvironment(nextEnv)
  applyTargetEnvironmentRange(normalized)
  try {
    await chrome.storage.local.set({ [TARGET_ENVIRONMENT_KEY]: normalized })
  } catch (error) {
    console.warn(
      '[StudyNative Bridge] The target environment could not be saved:',
      errorMessage(error)
    )
  }
  if (bridgeContextGeneration !== switchToken) return

  const secretKey = secretStorageKeyFor(normalized)
  const revokedKey = revokedStorageKeyFor(normalized)
  let nextSecret = null
  let nextRevoked = false
  try {
    const stored = await chrome.storage.local.get([secretKey, revokedKey])
    if (typeof stored?.[secretKey] === 'string' && stored[secretKey]) {
      nextSecret = stored[secretKey]
    }
    nextRevoked = stored?.[revokedKey] === true
  } catch (error) {
    console.warn(
      '[StudyNative Bridge] The environment credentials could not be read:',
      errorMessage(error)
    )
  }
  if (bridgeContextGeneration !== switchToken) return

  isConnected = false
  bridgeSecret = nextSecret
  isProfileRevoked = nextRevoked
  isPairingInvalid = false
  bridgePort = null
  bridgeInstanceId = null
  lastConfigVersion = null
  knownTargets = []
  pendingSiteIds = new Set()
  tooLargeSiteIds = new Set()
  outdatedState = null
  lastSelectedProfileId = null
  lastSelectionVersion = null
  lastSelectionWasSource = null
  lastPush = null
  selectorSites = []
  selectorSupported = null
  selectorSessions = []
  selectorLastOutcome = null
  siteRetryAttempts = new Map()
  // Anything captured before the reset (including mid-switch readers) is stale
  // from this point on, and the alarm/scan work below belongs to this context.
  bridgeContextGeneration += 1
  const switchContext = captureBridgeContext()
  // Queued cookie changes belong to the environment they were collected for.
  // Clear them and write the empty queue through the same serialized writer,
  // so an older in-flight write cannot put the old domains back.
  changedDomains.clear()
  await persistChangedDomains()
  if (!isBridgeContextCurrent(switchContext)) return

  await persistState({
    [TARGET_ENVIRONMENT_KEY]: normalized,
    bridgeSecret: nextSecret,
    profileRevoked: nextRevoked,
    pairingInvalid: false,
    bridgePort: null,
    bridgeInstanceId: null,
    lastConfigVersion: null,
    knownTargets: [],
    pendingSiteIds: [],
    tooLargeSiteIds: [],
    outdatedState: null,
    lastSelectedProfileId: null,
    lastSelectionVersion: null,
    [SELECTOR_SITES_KEY]: [],
    [SELECTOR_SESSIONS_KEY]: [],
    [SELECTOR_LAST_OUTCOME_KEY]: null
  })
  if (!isBridgeContextCurrent(switchContext)) return

  applyWakeUpFilter()
  await applyActionIdentity()
  if (!isBridgeContextCurrent(switchContext)) return

  if (options.skipScan === true) return
  if (isProfileRevoked) {
    await enterRevokedMode(switchContext)
  } else if (bridgeSecret) {
    await scanForBridge({ force: true })
  } else {
    await enterScanMode(switchContext)
  }
}

async function persistState(values) {
  const area = storageArea()
  if (!area) return
  try {
    await area.set(values)
  } catch (error) {
    console.warn('[StudyNative Bridge] The state could not be saved:', errorMessage(error))
  }
}

/**
 * Writes the queue of changed domains, one write at a time.
 *
 * The value is built when the write runs: a change that is added while an
 * earlier write is still on its way is part of the later write and cannot be
 * overwritten by the older snapshot.
 */
function persistChangedDomains() {
  changedDomainsWrite = changedDomainsWrite
    .catch(() => undefined)
    .then(() => persistState({ pendingChangedDomains: [...changedDomains] }))
  return changedDomainsWrite
}

const stateReady = ensureProfileIdentity().then(() => readPersistedState())

// The bridge requests and pairing handling live in their own file (see
// lib/bridgeRequests.js for the load-order contract). importScripts runs
// synchronously at this exact point, as before.
importScripts('lib/bridgeRequests.js')

// Reading one site's cookies and storage entries lives in its own file
// (see lib/targetReading.js for the load-order contract). importScripts
// runs synchronously at this exact point, as before.
importScripts('lib/targetReading.js')

// The cookie-sync pipeline lives in its own file (see lib/cookieSync.js
// for the load-order contract). importScripts runs synchronously at this
// exact point, as before.
importScripts('lib/cookieSync.js')

// The scan/heartbeat lifecycle lives in its own file (see
// lib/bridgeLifecycle.js for the load-order contract). importScripts runs
// synchronously at this exact point, as before.
importScripts('lib/bridgeLifecycle.js')

// The magic-selector section lives in its own file (see lib/magicSelector.js
// for the load-order contract). importScripts runs synchronously at this
// exact point, so every declaration below keeps its original order.
importScripts('lib/magicSelector.js')

// Event listeners registered synchronously at top level (MV3 requirement)

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === SCAN_ALARM) {
    void stateReady.then(() => scanForBridge())
  } else if (alarm.name === HEARTBEAT_ALARM) {
    // The heartbeat polls the site list of the bridge it knows. It only
    // pushes when the app asked for something else than it did the last time.
    void stateReady.then(() => {
      const heartbeatContext = captureBridgeContext()
      return queueSend({}).then((result) => {
        // A result produced while the pairing probe runs — or after an
        // environment/secret switch — says nothing about the current pairing.
        // A wrong code or a re-pairing must not disconnect a working extension.
        if (isPairingInFlight || !isBridgeContextCurrent(heartbeatContext)) return
        if (result === SYNC_REVOKED) {
          // Clear any alarm that survived a worker or browser restart with the
          // persisted revoked state; a removed profile runs no automatic loop.
          void enterRevokedMode(heartbeatContext)
          return
        }
        if (result === SYNC_UNREACHABLE || result === SYNC_UNAUTHORIZED) {
          // Re-enter scan mode when the bridge is gone so the reconnect loop
          // keeps running instead of silently stopping the session sync.
          if (result === SYNC_UNAUTHORIZED) {
            void setPairingInvalid(true, heartbeatContext)
          }
          void enterScanMode(heartbeatContext)
        }
      })
    })
  }
})

chrome.runtime.onInstalled.addListener(() => {
  void stateReady.then(() => scanForBridge())
})

// Fires on every Chrome browser startup (even when the SW was killed while
// Chrome was closed) and guarantees a reconnect attempt after a reboot.
chrome.runtime.onStartup.addListener(() => {
  void stateReady.then(() => scanForBridge())
})

chrome.cookies.onChanged.addListener((changeInfo) => {
  void handleCookieChange(changeInfo)
})

// Triggers on Chrome startup and whenever the SW is spun up.
void stateReady.then(() => scanForBridge())

/**
 * Opens the panel when the toolbar button is pressed.
 *
 * The toolbar button has no popup any more, so without this Chrome would open
 * nothing. The call is repeated on every worker start because the preference
 * lives in Chrome and an older Chrome that has no side panel API must not throw
 * here.
 */
function enableSidePanelOnActionClick() {
  if (!chrome.sidePanel || typeof chrome.sidePanel.setPanelBehavior !== 'function') return
  chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch((error) =>
      console.warn(
        '[StudyNative Bridge] The side panel behaviour could not be set:',
        errorMessage(error)
      )
    )
}

enableSidePanelOnActionClick()

/**
 * The hosts the navigation wake-up listens for.
 *
 * The list is the one of the sites the app asks for: the worker wakes up when
 * the user visits a site whose session may be taken from Chrome. The list is
 * not written down here — a site the app adds later is in it as well.
 */
function wakeUpHosts() {
  const hosts = new Set()
  for (const target of knownTargets) {
    for (const domain of target.cookieDomains) {
      const host = typeof domain === 'string' ? domain.trim().toLowerCase().replace(/^\.+/, '') : ''
      if (host) hosts.add(host)
    }
    for (const origin of target.origins || []) {
      try {
        const host = new URL(origin).hostname.toLowerCase()
        if (host) hosts.add(host)
      } catch {
        // A malformed origin is ignored; the app already validated the list.
      }
    }
  }
  return [...hosts]
}

/** The hosts the wake-up listens for at the moment. */
let wakeUpFilter = []
/** Whether the wake-up is registered at all. */
let isWakeUpRegistered = false

/**
 * Wakes the worker up when the user visits a site of the app.
 *
 * The listener is registered again whenever the list of the sites changes:
 * the filter of a listener cannot be changed, only replaced. The wake-up stays
 * cheap — it only fires for the hosts of the sites the app asks for.
 */
function applyWakeUpFilter() {
  const hosts = wakeUpHosts()
  if (isWakeUpRegistered && hosts.length === wakeUpFilter.length) {
    if (hosts.every((host, index) => host === wakeUpFilter[index])) return
  }
  try {
    chrome.webNavigation.onCompleted.removeListener(onNavigationCompleted)
    if (hosts.length === 0) {
      wakeUpFilter = []
      isWakeUpRegistered = false
      return
    }
    chrome.webNavigation.onCompleted.addListener(onNavigationCompleted, {
      // Exact host and its subdomains only: a bare hostSuffix would also wake
      // the worker for sibling domains that merely share a character suffix.
      url: hosts.flatMap((host) => [{ hostEquals: host }, { hostSuffix: `.${host}` }])
    })
    wakeUpFilter = hosts
    isWakeUpRegistered = true
  } catch (error) {
    isWakeUpRegistered = false
    wakeUpFilter = []
    // A filter that Chrome does not accept must not take the worker down: the
    // alarm wakes it up anyway.
    console.warn(
      '[StudyNative Bridge] The navigation wake-up could not be registered:',
      errorMessage(error)
    )
  }
}

/** Message types only the extension's own panel may invoke. */
const EXTENSION_ONLY_MESSAGE_TYPES = new Set([
  'get_target_environment',
  'set_target_environment',
  'set_auto_sync',
  'sync_now',
  'set_profile_name',
  'pair',
  'selector_state',
  'selector_start',
  'selector_autodiscover',
  'selector_learn'
])

/**
 * Whether a message comes from one of this extension's own pages and not from
 * a content script in a tab or another extension. The harnesses that drive the
 * worker directly omit `sender.id`; a real Chrome sender always carries it.
 */
function isExtensionPageSender(sender) {
  if (!sender || typeof sender !== 'object' || sender.tab) return false
  const runtimeId = chrome.runtime?.id
  if (sender.id !== undefined && sender.id !== runtimeId) return false
  const origin = getExtensionOrigin()
  if (typeof sender.origin === 'string' && sender.origin && sender.origin !== origin) return false
  if (typeof sender.url === 'string' && sender.url) {
    if (!origin || (sender.url !== origin && !sender.url.startsWith(`${origin}/`))) return false
  }
  return true
}

/**
 * Binds a selector-session lifecycle message to the tab, frame and document
 * that own the session. Selector results are sent by content scripts, so the
 * page origin is not part of the extension check here.
 */
function selectorSessionSenderMatches(sender, session, requireFrame = false) {
  if (!sender || typeof sender !== 'object') return false
  if (sender.id !== undefined && sender.id !== chrome.runtime?.id) return false
  if (!Number.isInteger(sender.tab?.id) || sender.tab.id !== session.tabId) return false
  if (requireFrame) {
    if (!Number.isInteger(sender.frameId) || sender.frameId !== session.frameId) return false
    if (session.documentId && sender.documentId !== session.documentId) return false
    return true
  }
  if (
    sender.frameId !== undefined &&
    (!Number.isInteger(sender.frameId) || sender.frameId !== session.frameId)
  ) {
    return false
  }
  if (
    session.documentId &&
    sender.documentId !== undefined &&
    sender.documentId !== session.documentId
  ) {
    return false
  }
  return true
}

if (chrome.runtime?.onMessage?.addListener) {
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (EXTENSION_ONLY_MESSAGE_TYPES.has(message?.type) && !isExtensionPageSender(sender)) {
      sendResponse({
        success: false,
        error: 'unauthorized',
        ...(message?.type === 'set_auto_sync' ? { settingsSaved: false } : {})
      })
      return false
    }
    if (message?.type === 'get_target_environment') {
      stateReady
        .then(() =>
          sendResponse({
            success: true,
            environment: targetEnvironment,
            paired: Boolean(bridgeSecret),
            revoked: isProfileRevoked
          })
        )
        .catch((error) => sendResponse({ success: false, error: errorMessage(error) }))
      return true
    }
    if (message?.type === 'set_target_environment') {
      const nextEnv = normalizeEnvironment(message.environment)
      stateReady
        .then(() =>
          runPairing(async () => {
            await switchTargetEnvironment(nextEnv)
            return {
              success: true,
              environment: targetEnvironment,
              paired: Boolean(bridgeSecret),
              revoked: isProfileRevoked
            }
          })
        )
        .then(
          (response) => sendResponse(response),
          (error) => sendResponse({ success: false, error: errorMessage(error) })
        )
      return true
    }
    if (message?.type === 'set_auto_sync') {
      const isEnabled = message.enabled === true
      stateReady
        .then(async () => {
          // The preference is written before the worker behaves differently:
          // a failed write used to leave the worker mirroring (or not
          // mirroring) a state that the next restart would not read.
          try {
            if (isAutoSyncEnabled !== isEnabled)
              await chrome.storage.local.set({ autoSync: isEnabled })
          } catch (error) {
            console.warn(
              '[StudyNative Bridge] The automatic sync preference could not be saved:',
              errorMessage(error)
            )
            return { success: false, settingsSaved: false }
          }
          isAutoSyncEnabled = isEnabled
          const result = await queueSend(isEnabled ? { resync: true } : {})
          // `success` is about the transfer; `settingsSaved` says the choice
          // itself is on disk. The popup reports the two separately.
          return { success: result === SYNC_OK, result, settingsSaved: true }
        })
        .then(
          (response) => sendResponse(response),
          () => sendResponse({ success: false, settingsSaved: false })
        )
      return true
    }
    if (message?.type === 'sync_now') {
      void (async () => {
        await stateReady
        let result = await queueSend({ forceAll: true, targetId: message.targetId })
        if (result === SYNC_UNREACHABLE) {
          const scanResult = await scanForBridge({ force: true })
          if (
            scanResult === SYNC_UNREACHABLE ||
            scanResult === SYNC_REVOKED ||
            scanResult === SYNC_UNAUTHORIZED
          ) {
            result = scanResult
          } else {
            result = await queueSend({ forceAll: true, targetId: message.targetId })
          }
        }
        return result
      })()
        .then((result) =>
          sendResponse({ success: result === SYNC_OK, result, autoSync: isAutoSyncEnabled })
        )
        .catch((error) =>
          sendResponse({ success: false, error: errorMessage(error), autoSync: isAutoSyncEnabled })
        )
      return true
    }
    if (message?.type === 'set_profile_name') {
      // An empty name clears the custom value; the profile then shows its
      // automatic number again. The app is the only authority, so the name is
      // written there and the local store only mirrors the answer.
      const name = normalizeProfileName(message.name)
      stateReady
        .then(() =>
          runPairing(async () => {
            if (isProfileRevoked) return { success: false, error: 'profile_revoked' }
            if (!bridgeSecret || !bridgePort) return { success: false, error: 'bridge_unreachable' }
            const requestContext = captureBridgeContext()
            const result = await requestProfileName(name, bridgePort, bridgeSecret)
            if (!isBridgeContextCurrent(requestContext)) {
              return { success: false, error: 'bridge_unreachable' }
            }
            if (result.outcome === 'revoked') {
              await setProfileRevoked(true, requestContext)
              return { success: false, error: 'profile_revoked' }
            }
            if (result.outcome === 'unauthorized') {
              await setPairingInvalid(true, requestContext)
              return { success: false, error: 'unauthorized' }
            }
            if (result.outcome !== 'ok') return { success: false, error: 'bridge_unreachable' }
            if (!isBridgeContextCurrent(requestContext)) {
              return { success: false, error: 'bridge_unreachable' }
            }
            profileNumber = result.profileNumber
            await persistProfileName(result.profileName || defaultProfileName(result.profileNumber))
            return { success: true, profileName, profileNumber }
          })
        )
        .then(
          (response) => sendResponse(response),
          (error) => sendResponse({ success: false, error: errorMessage(error) })
        )
      return true
    }
    if (message?.type === 'pair') {
      const code = typeof message.secret === 'string' ? message.secret.trim().toLowerCase() : ''
      if (!isPairingCode(code)) {
        sendResponse({ success: false, error: 'invalid_code' })
        return false
      }
      stateReady
        .then(() =>
          runPairing(async () => {
            // The candidate is only ever passed to the probe; it is not put
            // into the state every other flow signs with. A wrong code must
            // never replace the working one, and a heartbeat that overlaps the
            // probe must not sign with an unverified code. The code is saved
            // only after the app answered the signed site list request — which
            // is the proof that it holds this code. Whether the following
            // import succeeds is a separate result: pairing and transfer are
            // not the same success.
            isPairingInFlight = true
            try {
              const pairCurrentEnvironment = async () => {
                let result = await scanForBridge({
                  force: true,
                  probe: true,
                  resync: true,
                  secret: code
                })
                let hasBeenRepaired = false
                let isRepairedSettingsSaved = true
                if (result === SYNC_REVOKED) {
                  // The app removed this profile. A normal request cannot clear
                  // that; the explicit pair the user started repairs it first.
                  const repair = await repairRevokedProfile(code)
                  if (repair.outcome === 'unauthorized') {
                    return { ok: false, error: 'invalid_code' }
                  }
                  if (repair.outcome !== 'ok') {
                    return { ok: false, error: 'repair_failed' }
                  }
                  hasBeenRepaired = true
                  isRepairedSettingsSaved = repair.settingsSaved !== false
                  result = await scanForBridge({
                    force: true,
                    resync: true,
                    secret: code
                  })
                  if (result === SYNC_UNAUTHORIZED) {
                    return { ok: false, error: 'invalid_code' }
                  }
                  if (result === SYNC_UNREACHABLE) {
                    return { ok: false, error: 'bridge_unreachable' }
                  }
                  if (result === SYNC_REVOKED) {
                    // The repair succeeded but the profile is still revoked
                    // (or was removed again): never report a pairing success.
                    return { ok: false, error: 'repair_failed' }
                  }
                }
                if (result === SYNC_UNAUTHORIZED) {
                  return { ok: false, error: 'invalid_code' }
                }
                if (result === SYNC_UNREACHABLE) {
                  return { ok: false, error: 'bridge_unreachable' }
                }
                const settingsSaved = hasBeenRepaired
                  ? isRepairedSettingsSaved
                  : await rememberSecret(code)
                return {
                  ok: true,
                  result,
                  settingsSaved,
                  repaired: hasBeenRepaired
                }
              }

              let outcome = await pairCurrentEnvironment()
              let switchedEnvironment = false
              if (
                !outcome.ok &&
                (outcome.error === 'invalid_code' || outcome.error === 'bridge_unreachable')
              ) {
                // If the user pasted a pairing code belonging to the other
                // environment (e.g. Dev while on Prod), detect it without
                // disturbing the current environment first, then switch.
                const altEnv = otherEnvironment(targetEnvironment)
                const altProbe = await probeBridgeForEnvironment(code, altEnv)
                if (altProbe === 'ok' || altProbe === 'revoked') {
                  await switchTargetEnvironment(altEnv, { skipScan: true })
                  switchedEnvironment = true
                  outcome = await pairCurrentEnvironment()
                } else if (altProbe === 'unauthorized' && outcome.error === 'bridge_unreachable') {
                  outcome = { ok: false, error: 'invalid_code' }
                }
              }

              if (!outcome.ok) {
                return { success: false, error: outcome.error }
              }
              return {
                success: true,
                result: outcome.result,
                settingsSaved: outcome.settingsSaved,
                repaired: outcome.repaired,
                environment: targetEnvironment,
                switchedEnvironment,
                // Pairing worked, but the app intends to import from another
                // Chrome profile. The popup tells the user to select this one.
                notSelected: lastSelectionWasSource === false
              }
            } finally {
              isPairingInFlight = false
            }
          })
        )
        .then(
          (response) => sendResponse(response),
          (error) => sendResponse({ success: false, error: errorMessage(error) })
        )
      return true
    }
    if (message?.type === 'selector_state') {
      buildSelectorState(message.tabId)
        .then((state) => sendResponse({ success: true, ...state }))
        .catch((error) => sendResponse({ success: false, error: errorMessage(error) }))
      return true
    }
    if (message?.type === 'selector_start') {
      startSelectorPick(message.tabId, message.field)
        .then((response) => sendResponse(response))
        .catch((error) => sendResponse({ success: false, error: errorMessage(error) }))
      return true
    }
    if (message?.type === 'selector_autodiscover') {
      startSelectorPick(message.tabId, 'pair', true)
        .then((response) => sendResponse(response))
        .catch((error) => sendResponse({ success: false, error: errorMessage(error) }))
      return true
    }
    if (message?.type === 'selector_learn') {
      startSelectorLearning(message.tabId)
        .then((response) => sendResponse(response))
        .catch((error) => sendResponse({ success: false, error: errorMessage(error) }))
      return true
    }
    if (message?.type === 'selector_learned_pair') {
      handleSelectorPickResult({ ...message, type: 'selector_pick_result', field: 'pair' }, sender)
        .then((response) => sendResponse(response))
        .catch((error) =>
          sendResponse({ ok: false, state: SELECTOR_UNREACHABLE, message: errorMessage(error) })
        )
      return true
    }
    if (
      message?.type === 'selector_learning_stopped' ||
      message?.type === 'selector_learning_incomplete'
    ) {
      const sessionId = typeof message.sessionId === 'string' ? message.sessionId : ''
      const reason = typeof message.reason === 'string' ? message.reason : 'learning_stopped'
      if (!sessionId) {
        sendResponse({ ok: false })
        return false
      }
      void (async () => {
        await stateReady
        const learningContext = captureBridgeContext()
        if (!isBridgeContextCurrent(learningContext)) return false
        const session = selectorSessions.find((entry) => entry.sessionId === sessionId)
        // Only a still-running session can be stopped here. A session that
        // already has an outcome (saved, retryable or failed transfer) must
        // keep its real result instead of being overwritten as learning_failed.
        if (!session || session.state !== 'active') return false
        // A learner running in another tab, frame or document must not be able
        // to fail this session.
        if (!selectorSessionSenderMatches(sender, session, true)) return false
        const isIncomplete = message.type === 'selector_learning_incomplete'
        const isUserCancelled = !isIncomplete && reason === 'user_cancelled'
        const outcomeState = isIncomplete ? 'retryable' : isUserCancelled ? 'cancelled' : 'failed'
        const outcomeMessage = isIncomplete
          ? 'Gönderim butonu kanıtı yetersiz. Manuel Sihirli Seçici ile butonu seçin.'
          : undefined
        await updateSelectorSession(sessionId, {
          state: isUserCancelled ? 'cancelled' : 'failed',
          outcome: reason
        })
        if (!isBridgeContextCurrent(learningContext)) return false
        const record = {
          state: outcomeState,
          tabId: session.tabId,
          hostname: session.hostname,
          field: session.field,
          at: Date.now(),
          ...(outcomeMessage ? { message: outcomeMessage } : reason ? { reason } : {})
        }
        selectorLastOutcome = record
        await persistState({ [SELECTOR_LAST_OUTCOME_KEY]: record })
        if (!isBridgeContextCurrent(learningContext)) return false
        broadcastSelectorOutcome(record)
        return true
      })()
        .then((ok) => sendResponse({ ok }))
        .catch(() => sendResponse({ ok: false }))
      return true
    }
    if (message?.type === 'selector_pick_result') {
      handleSelectorPickResult(message, sender)
        .then((response) => sendResponse(response))
        .catch((error) =>
          sendResponse({ ok: false, state: SELECTOR_UNREACHABLE, message: errorMessage(error) })
        )
      return true
    }
    if (message?.type === 'selector_pick_cancelled') {
      const sessionId = typeof message.sessionId === 'string' ? message.sessionId : ''
      if (sessionId) {
        void (async () => {
          await stateReady
          const cancelContext = captureBridgeContext()
          if (!isBridgeContextCurrent(cancelContext)) return { ok: false }
          const session = selectorSessions.find((entry) => entry.sessionId === sessionId)
          if (!session) return { ok: false }
          if (!selectorSessionSenderMatches(sender, session, false)) {
            return { ok: false }
          }
          if (session.state === 'saved') return { ok: false, alreadySaved: true }
          await updateSelectorSession(sessionId, { state: 'cancelled' })
          if (!isBridgeContextCurrent(cancelContext)) return { ok: false }
          broadcastSelectorOutcome({
            state: 'cancelled',
            tabId: session.tabId,
            hostname: session.hostname,
            field: session.field
          })
          return { ok: true }
        })()
          .then((result) => sendResponse(result))
          .catch(() => sendResponse({ ok: false }))
        return true
      }
      sendResponse({ ok: false })
      return false
    }
  })
}

/** The wake-up itself: the bridge is looked for again. */
function onNavigationCompleted() {
  void stateReady.then(() => scanForBridge())
}

// The listener has to be registered synchronously: a worker that is woken up
// by a navigation has to know the listener before it returns.
applyWakeUpFilter()
