/**
 * The connection lifecycle of the bridge: serializing sends and pairings,
 * the scan/heartbeat alarm modes, entering and leaving scan mode, the
 * revoked-profile tombstone handling, and the debounced cookie-change push.
 *
 * Loaded by `background.js` with `importScripts` at the exact point this code
 * used to sit inline (after the cookie-sync pipeline, before the
 * magic-selector import), so declaration order is unchanged. Both files share
 * one global lexical scope in the worker: the mutable state (`isConnected`,
 * `scanInFlight`, `pendingSend`, ...) and helpers such as `persistState` /
 * `sendCookiesToApp` stay declared in `background.js` (or the pipeline file
 * loaded right before this one); this file only adds declarations and must
 * not gain top-level executable statements. The `vm` contract tests evaluate
 * the files in the same order.
 */
/**
 * The sends are chained.
 *
 * A wake-up of the worker, an alarm and a cookie change can all ask for a push
 * at the same time. One at a time keeps the packets of a site from racing
 * each other.
 */
function queueSend(options) {
  pendingSend = pendingSend
    .catch(() => SYNC_UNREACHABLE)
    .then(() => sendCookiesToApp(options))
    .catch((error) => {
      console.warn('[StudyNative Bridge] The site session sync failed:', errorMessage(error))
      return SYNC_UNREACHABLE
    })
  return pendingSend
}

/**
 * Runs one pairing after the previous one finished.
 *
 * Two pairing dialogs can send two requests at once. Each request has to
 * validate its own code against an unchanged connection, and a later request
 * must not restore the port or the instance a successful earlier one
 * committed. Serializing the whole task — not only the scan it uses — keeps
 * `isPairingInFlight` truthful and each response tied to its own code.
 */
function runPairing(task) {
  const run = pairingQueue.catch(() => undefined).then(task)
  pairingQueue = run.then(
    () => undefined,
    () => undefined
  )
  return run
}

/**
 * The alarms are switched as one serialized transition.
 *
 * `enterScanMode` and `setupHeartbeat` are called from the scan and from the
 * heartbeat at the same time. Clearing one alarm and creating the other are
 * separate asynchronous calls, so two transitions that interleave would leave
 * both alarms behind — a scan and a heartbeat that both keep the worker awake.
 * Every transition therefore runs after the previous one finished.
 */
function switchAlarmMode(mode, context = null) {
  const next = alarmSwitch
    .catch(() => undefined)
    .then(async () => {
      if (context && !isBridgeContextCurrent(context)) return
      if (mode === 'revoked') {
        isConnected = false
        await chrome.alarms.clear(HEARTBEAT_ALARM).catch(() => false)
        if (context && !isBridgeContextCurrent(context)) return
        await chrome.alarms.clear(SCAN_ALARM).catch(() => false)
      } else if (mode === 'scan') {
        isConnected = false
        await chrome.alarms.clear(HEARTBEAT_ALARM).catch(() => false)
        if (context && !isBridgeContextCurrent(context)) return
        // The scan alarm is periodic as well: a scan that cannot re-arm itself
        // (a worker killed mid-scan) would otherwise stop the reconnect loop.
        await chrome.alarms.create(SCAN_ALARM, {
          delayInMinutes: SCAN_INTERVAL_MS / 60000,
          periodInMinutes: SCAN_INTERVAL_MS / 60000
        })
      } else {
        isConnected = true
        await chrome.alarms.clear(SCAN_ALARM).catch(() => false)
        if (context && !isBridgeContextCurrent(context)) return
        await chrome.alarms.create(HEARTBEAT_ALARM, { periodInMinutes: POLL_INTERVAL_MIN })
      }
    })
  alarmSwitch = next
  return next
}

function enterScanMode(context = null) {
  if (context && !isBridgeContextCurrent(context)) return Promise.resolve(false)
  // A removed profile does not keep a reconnect loop alive. A scan that was
  // already in flight when the removal was learned must not re-arm it.
  if (isProfileRevoked) return enterRevokedMode(context)
  // RULE: Always keep a scan alarm active when disconnected. This ensures the
  // service worker can be woken by the alarm system.
  return switchAlarmMode('scan', context)
}

function setupHeartbeat(context = null) {
  if (context && !isBridgeContextCurrent(context)) return Promise.resolve(false)
  if (isProfileRevoked) return enterRevokedMode(context)
  // RULE: Always keep a heartbeat alarm active when connected.
  return switchAlarmMode('heartbeat', context)
}

/** Remembers whether the app rejected the pairing code of this worker. */
async function setPairingInvalid(invalid, context = null) {
  const expected = context || captureBridgeContext()
  if (!isBridgeContextCurrent(expected)) return false
  if (isPairingInvalid !== invalid) {
    isPairingInvalid = invalid
    await persistState({ pairingInvalid: invalid })
    if (!isBridgeContextCurrent(expected)) return false
  }
  return isBridgeContextCurrent(expected)
}

/** Stops every automatic loop when StudyNative removed this profile. */
function enterRevokedMode(context = null) {
  if (context && !isBridgeContextCurrent(context)) return Promise.resolve(false)
  return switchAlarmMode('revoked', context)
}

/**
 * Remembers that this profile was removed in StudyNative.
 *
 * Nothing is sent again until the user pairs explicitly: a running worker that
 * kept polling would fill the bridge with refused requests. The state survives
 * a worker and browser restart, and only a successful repair clears it.
 */
async function setProfileRevoked(revoked, context = null) {
  const expected = context || captureBridgeContext()
  if (!isBridgeContextCurrent(expected)) return false
  if (isProfileRevoked === revoked) {
    if (revoked) await enterRevokedMode(expected)
    return isBridgeContextCurrent(expected)
  }
  isProfileRevoked = revoked
  await persistState({ profileRevoked: revoked })
  if (!isBridgeContextCurrent(expected)) return false
  // The removal must survive a browser restart, not only a worker restart.
  // The tombstone belongs to the captured environment, never the live one.
  try {
    await chrome.storage.local.set({ [revokedStorageKeyFor(expected.environment)]: revoked })
  } catch (error) {
    console.warn(
      '[StudyNative Bridge] The revoked profile state could not be saved:',
      errorMessage(error)
    )
  }
  if (!isBridgeContextCurrent(expected)) return false
  await applyActionIdentity()
  if (!isBridgeContextCurrent(expected)) return false
  if (revoked) {
    pendingSiteIds.clear()
    tooLargeSiteIds.clear()
    if (!isBridgeContextCurrent(expected)) return false
    await persistState({ pendingSiteIds: [], tooLargeSiteIds: [] })
    if (!isBridgeContextCurrent(expected)) return false
    await enterRevokedMode(expected)
    if (!isBridgeContextCurrent(expected)) return false
  }
  return true
}

/**
 * Looks for the bridge and brings the app up to date.
 *
 * Only one scan runs at a time. The worker is started by six different events
 * (the module load, `onInstalled`, `onStartup`, the scan alarm, a navigation
 * wake-up and the pairing action) and several of them can fire together. Two
 * scans would each pick a port, each write `isConnected` and each switch the
 * alarms, so the one that finishes last would decide the connection state.
 * Every caller shares the scan that is running instead.
 *
 * A pairing scan cannot share one: it runs with a candidate secret that the
 * worker does not own yet, so it waits for the running scan and then runs its
 * own.
 */
function scanForBridge(options) {
  const settings = options || {}
  if (scanInFlight) {
    if (!settings.force) return scanInFlight
    return waitForScan(settings)
  }
  const run = performScan(settings).finally(() => {
    if (scanInFlight === run) scanInFlight = null
  })
  scanInFlight = run
  return run
}

/** How many consecutive scans a forced scan waits for before giving up. */
const MAX_WAIT_FOR_SCAN_RETRIES = 10

/** Waits for the running scan, then starts a fresh one. */
async function waitForScan(settings) {
  for (let attempt = 0; attempt < MAX_WAIT_FOR_SCAN_RETRIES; attempt += 1) {
    if (!scanInFlight) return scanForBridge(settings)
    await scanInFlight.catch(() => SYNC_UNREACHABLE)
  }
  if (!scanInFlight) return scanForBridge(settings)
  return SYNC_UNREACHABLE
}

async function performScan(settings) {
  await stateReady
  // Bind this scan to the environment and committed pairing code it started
  // with. A scan that finishes after an environment switch or a pairing change
  // must not commit its port, instance, pairing flag or alarms to the new state.
  const scanContext = captureBridgeContext()
  const scanRange = portRangeForEnvironment(scanContext.environment)
  const isScanCurrent = () => isBridgeContextCurrent(scanContext)
  // A revoked profile does not scan or retry. The pair action repairs it first.
  if (isProfileRevoked) {
    if (!isScanCurrent()) return SYNC_UNREACHABLE
    await enterRevokedMode(scanContext)
    return isScanCurrent() ? SYNC_REVOKED : SYNC_UNREACHABLE
  }
  // A pairing scan signs with its candidate; every other scan signs with the
  // committed code.
  const secret = requestSecret(settings.secret)
  try {
    for (let port = scanRange.start; port <= scanRange.end; port++) {
      if (!isScanCurrent()) return SYNC_UNREACHABLE
      const health = await fetchHealth(port, 2000, scanContext.environment)
      if (!isScanCurrent()) return SYNC_UNREACHABLE
      if (!health) continue
      if (health[PROFILE_REVOKED_ERROR] === true) {
        if (!isScanCurrent()) return SYNC_UNREACHABLE
        const applied = await setProfileRevoked(true, scanContext)
        if (!applied || !isScanCurrent()) return SYNC_UNREACHABLE
        return SYNC_REVOKED
      }
      if (!secret) {
        // The bridge is there, but the extension is not paired yet. Staying in
        // scan mode keeps the popup's pairing action the only way forward.
        if (!isScanCurrent()) return SYNC_UNREACHABLE
        await enterScanMode(scanContext)
        return SYNC_UNREACHABLE
      }

      // The instance id identifies the running bridge: a bridge that answers
      // with another id is a new one, and the app may have lost its session in
      // the meantime. A bridge that could not be reached for a moment does not
      // make the next one a new one.
      //
      // The candidate is kept local until the app proved that it is talking to
      // this worker: a wrong pairing code must never change the port or the
      // instance every other flow is using.
      const candidatePort = port
      const candidateInstanceId =
        typeof health.instanceId === 'string' ? health.instanceId : bridgeInstanceId
      const hasJustConnected = candidateInstanceId !== bridgeInstanceId

      const result = await queueSend({
        port: candidatePort,
        instanceId: candidateInstanceId,
        connect: hasJustConnected,
        secret,
        // A pairing is the user asking for the sessions: it pushes the sites
        // even when this bridge already had them.
        resync: settings.resync === true
      })
      if (!isScanCurrent()) return SYNC_UNREACHABLE
      if (result === SYNC_REVOKED) return SYNC_REVOKED
      if (result === SYNC_UNREACHABLE || result === SYNC_UNAUTHORIZED) {
        // The app is up but did not confirm the connection. The worker must not
        // stay in a fake "connected" state: it goes back to scanning, and the
        // scan alarm is always (re-)armed.
        //
        // A probe is the exception: it only proved that its candidate code is
        // not the app's, not that the committed code stopped working. Leaving
        // the heartbeat alone keeps a wrong pairing attempt from disconnecting
        // a working extension.
        if (settings.probe !== true) {
          if (result === SYNC_UNAUTHORIZED) {
            if (!isScanCurrent()) return SYNC_UNREACHABLE
            await setPairingInvalid(true, scanContext)
            if (!isScanCurrent()) return SYNC_UNREACHABLE
          }
          if (!isScanCurrent()) return SYNC_UNREACHABLE
          await enterScanMode(scanContext)
          if (!isScanCurrent()) return SYNC_UNREACHABLE
        }
        return result
      }

      // The app answered with a signed list, so the port and the instance it
      // named are now the active connection.
      if (!isScanCurrent()) return SYNC_UNREACHABLE
      bridgeInstanceId = candidateInstanceId
      bridgePort = candidatePort
      await persistState({ bridgePort, bridgeInstanceId })
      if (!isScanCurrent()) return SYNC_UNREACHABLE
      await setPairingInvalid(false, scanContext)
      if (!isScanCurrent()) return SYNC_UNREACHABLE
      await setupHeartbeat(scanContext)
      if (!isScanCurrent()) return SYNC_UNREACHABLE
      return result
    }

    // No port answered. This also covers a worker that still believed it was
    // connected: a failed scan always means "disconnected now".
    if (!isScanCurrent()) return SYNC_UNREACHABLE
    await enterScanMode(scanContext)
    return SYNC_UNREACHABLE
  } catch (error) {
    console.warn('[StudyNative Bridge] The bridge scan failed:', errorMessage(error))
    if (isScanCurrent()) await enterScanMode(scanContext)
    return SYNC_UNREACHABLE
  }
}

/** Pushes the site whose cookie changed. */
async function handleCookieChange(changeInfo) {
  await stateReady
  if (isProfileRevoked) return
  if (!changeInfo || !changeInfo.cookie) return
  const domain = changeInfo.cookie.domain
  if (typeof domain !== 'string' || !domain) return
  if (!isKnownDomain(domain)) return

  // The queue is written before the debounce starts. A service worker that is
  // killed inside the two seconds otherwise loses the change: the heartbeat
  // only pushes what changed, and nothing would tell it about this cookie.
  const isNewDomain = !changedDomains.has(domain)
  changedDomains.add(domain)
  if (isNewDomain) await persistChangedDomains()

  if (cookieDebounceTimer) clearTimeout(cookieDebounceTimer)
  cookieDebounceTimer = setTimeout(() => {
    cookieDebounceTimer = null
    // The profile may have been removed while the debounce was waiting.
    if (isProfileRevoked) return
    // The send drains the queue itself once it has reached the app, so a change
    // that never got there is not lost with the timer.
    void queueSend({})
  }, COOKIE_DEBOUNCE_MS)
}
