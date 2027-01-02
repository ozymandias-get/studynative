/**
 * The requests this worker makes to the StudyNative bridge and the pairing-code
 * handling behind them: asking for the site list, the health probe, giving
 * this profile its name, repairing a removed profile, and remembering the
 * pairing code the user pasted.
 *
 * Loaded by `background.js` with `importScripts` at the exact point this code
 * used to sit inline (after the persisted state, before the cookie reader),
 * so declaration order is unchanged. Both files share one global lexical
 * scope in the worker: the mutable bridge state (`bridgeSecret`,
 * `bridgePort`, `profileId`, ...) and helpers such as `baseHeaders` /
 * `computeHmac` / `persistState` / `setProfileRevoked` stay declared in
 * `background.js`; this file only adds declarations and must not gain
 * top-level executable statements. The `vm` contract tests evaluate the
 * files in the same order.
 */
/**
 * The secret a request is signed with.
 *
 * Every normal request signs with the committed pairing code. A pairing probe
 * passes its candidate explicitly instead: the worker must not put a code it
 * has not verified into the state every other flow signs with, or a heartbeat
 * that overlaps the probe would sign with the candidate and a wrong code would
 * look like a broken pairing.
 */
function requestSecret(secret) {
  if (typeof secret === 'string' && secret) return secret
  return bridgeSecret
}

/**
 * Classifies a signed bridge response that may carry an auth refusal.
 *
 * `401` means the pairing code no longer matches; `403` with the revoked body
 * means StudyNative removed this profile. Other responses are `null`.
 */
async function classifyBridgeAuthRefusal(response, parsedBody) {
  if (!response) return null
  if (response.status === 401) return 'unauthorized'
  if (response.status !== 403) return null
  let refusal = parsedBody
  if (refusal === undefined) {
    try {
      refusal = await response.json()
    } catch {
      refusal = null
    }
  }
  return refusal && refusal.error === PROFILE_REVOKED_ERROR ? 'revoked' : null
}

/**
 * Asks the app which sites it wants cookies for.
 *
 * The answer is signed like every other request: the extension reads the
 * pairing code the user pasted into the popup, and the site list is only
 * given to a caller that proves it holds that code.
 *
 * The outcome is told apart because the caller has to know whether the app was
 * there at all: a 401 is the app telling us that the pairing code is not the
 * one it holds, and every other failure means the request itself did not go
 * through.
 */
async function requestSiteList(port, secret, env = targetEnvironment) {
  const signingSecret = requestSecret(secret)
  try {
    const headers = baseHeaders(env)
    if (signingSecret) {
      headers['x-hmac-signature'] = await computeHmac(signingPayload(SITE_LIST_PATH), signingSecret)
    }
    const response = await fetch(`http://${BRIDGE_HOST}:${port}${SITE_LIST_PATH}`, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(2000)
    })
    const authRefusal = await classifyBridgeAuthRefusal(response)
    if (authRefusal === 'unauthorized') return { outcome: 'unauthorized' }
    if (authRefusal === 'revoked') return { outcome: 'revoked' }
    if (!response.ok) {
      console.warn(
        '[StudyNative Bridge] The site list request on port',
        port,
        'answered with',
        response.status
      )
      return { outcome: 'error', status: response.status }
    }
    const data = await response.json()
    if (!data || typeof data !== 'object') return { outcome: 'error' }

    const protocolVersion = typeof data.protocolVersion === 'number' ? data.protocolVersion : 0
    const targets = normalizeTargets(data.targets)
    if (protocolVersion < PROTOCOL_VERSION) {
      // The app speaks an older protocol: it cannot read the per-site packets,
      // so no site may be treated as readable.
      console.warn(
        '[StudyNative Bridge] The app speaks the protocol',
        protocolVersion,
        'and cannot read the per-site packets'
      )
      return {
        outcome: 'ok',
        list: { protocolVersion, configVersion: 0, targets, outdated: true }
      }
    }
    return {
      outcome: 'ok',
      list: {
        protocolVersion,
        configVersion: typeof data.configVersion === 'number' ? data.configVersion : 0,
        targets,
        selectedProfileId:
          typeof data.selectedProfileId === 'string' && data.selectedProfileId
            ? data.selectedProfileId
            : null,
        selectionVersion:
          typeof data.selectionVersion === 'number' && Number.isFinite(data.selectionVersion)
            ? Math.max(0, Math.floor(data.selectionVersion))
            : 0,
        profileNumber:
          typeof data.profileNumber === 'number' && Number.isInteger(data.profileNumber)
            ? data.profileNumber
            : null,
        profileName:
          typeof data.profileName === 'string' ? normalizeProfileName(data.profileName) : null,
        outdated: false
      }
    }
  } catch (error) {
    console.warn('[StudyNative Bridge] The site list request failed:', errorMessage(error))
    return { outcome: 'error' }
  }
}

/**
 * Whether a health answer belongs to this build.
 *
 * The development build only talks to a bridge that says it is the development
 * one. The release build also accepts a bridge that predates the field: an app
 * installed before the two builds existed is still the app this extension was
 * paired with, and refusing it would break that install for no security gain —
 * the port range, the pinned origin and the HMAC still hold.
 */
function acceptsBridgeEnvironment(value, protocolVersion, env = targetEnvironment) {
  const expected = normalizeEnvironment(env)
  if (value === expected) return true
  // A release bridge installed before the environment field existed may omit
  // it only while it still speaks a legacy/current protocol. Once the
  // protocol advances, an unidentified bridge is refused.
  if (
    value === undefined &&
    expected === 'prod' &&
    Number.isInteger(protocolVersion) &&
    protocolVersion <= PROTOCOL_VERSION
  ) {
    return true
  }
  return false
}

/**
 * The health endpoint of the bridge.
 *
 * It answers with the protocol the app speaks, an instance id and the
 * environment it belongs to; it does not carry the shared secret. A port that
 * does not answer is simply not the bridge, so a failed request is not worth a
 * warning.
 */
async function fetchHealth(port, timeoutMs = 2000, env = targetEnvironment) {
  try {
    const response = await fetch(`http://${BRIDGE_HOST}:${port}${HEALTH_PATH}`, {
      method: 'GET',
      headers: baseHeaders(env),
      signal: AbortSignal.timeout(Math.max(1, timeoutMs))
    })
    if (!response.ok) {
      console.warn(
        '[StudyNative Bridge] The health check on port',
        port,
        'answered with',
        response.status
      )
      return null
    }
    const data = await response.json()
    if (!data || data.status !== 'ok') return null
    if (!acceptsBridgeEnvironment(data.environment, data.protocolVersion, env)) {
      // Another app listens here: not ours, whatever the port says.
      console.warn(
        '[StudyNative Bridge] Ignored a bridge of the',
        String(data.environment),
        'environment on port',
        port
      )
      return null
    }
    return data
  } catch {
    return null
  }
}

/** Gives this profile a custom name in StudyNative, or clears it with an empty one. */
async function requestProfileName(name, port, secret) {
  const body = JSON.stringify({ name })
  const headers = { ...baseHeaders(), 'Content-Type': 'application/json' }
  try {
    headers['x-hmac-signature'] = await computeHmac(
      `${profileId || ''}\n${PROFILE_NAME_PATH}\n${body}`,
      secret
    )
    const response = await fetch(`http://${BRIDGE_HOST}:${port}${PROFILE_NAME_PATH}`, {
      method: 'POST',
      headers,
      body,
      signal: AbortSignal.timeout(5000)
    })
    if (!response.ok) {
      const authRefusal = await classifyBridgeAuthRefusal(response)
      if (authRefusal === 'unauthorized') return { outcome: 'unauthorized' }
      if (authRefusal === 'revoked') return { outcome: 'revoked' }
      return { outcome: 'error' }
    }
    const data = await response.json()
    if (!data || typeof data !== 'object') return { outcome: 'error' }
    return {
      outcome: 'ok',
      profileNumber:
        typeof data.profileNumber === 'number' && Number.isInteger(data.profileNumber)
          ? data.profileNumber
          : null,
      profileName:
        typeof data.profileName === 'string' ? normalizeProfileName(data.profileName) : null
    }
  } catch (error) {
    console.warn('[StudyNative Bridge] The profile name request failed:', errorMessage(error))
    return { outcome: 'error' }
  }
}

/** Total time a revoked-profile repair may spend across the whole port range. */
const PROFILE_REPAIR_TOTAL_TIMEOUT_MS = 10000

/**
 * Re-registers this revoked profile after the user paired it again.
 *
 * The app issues a one-time challenge in its health answer for the revoked id.
 * Signing that challenge with the code the user pasted is the authorization;
 * an old heartbeat or a stale request has no fresh challenge to sign.
 */
async function repairRevokedProfile(secret) {
  const deadline = Date.now() + PROFILE_REPAIR_TOTAL_TIMEOUT_MS
  for (let port = PORT_START; port <= PORT_END; port++) {
    const remainingForHealth = deadline - Date.now()
    if (remainingForHealth <= 0) break
    const health = await fetchHealth(port, Math.min(2000, remainingForHealth))
    if (!health) continue
    const challenge = health.repairChallenge
    if (typeof challenge !== 'string' || !challenge) continue
    const remainingForRepair = deadline - Date.now()
    if (remainingForRepair <= 0) break

    const body = JSON.stringify({ challenge })
    const headers = { ...baseHeaders(), 'Content-Type': 'application/json' }
    try {
      headers['x-hmac-signature'] = await computeHmac(
        `${profileId || ''}\n${PROFILE_REPAIR_PATH}\n${challenge}\n${body}`,
        secret
      )
      const response = await fetch(`http://${BRIDGE_HOST}:${port}${PROFILE_REPAIR_PATH}`, {
        method: 'POST',
        headers,
        body,
        signal: AbortSignal.timeout(Math.min(5000, Math.max(1, remainingForRepair)))
      })
      if (response.status === 401) return { outcome: 'unauthorized' }
      if (!response.ok) continue
      const data = await response.json()
      if (!data || data.success !== true) continue

      bridgePort = port
      const instanceId = typeof health.instanceId === 'string' ? health.instanceId : null
      if (instanceId) bridgeInstanceId = instanceId
      await persistState({ bridgePort, bridgeInstanceId })
      const settingsSaved = await rememberSecret(secret)
      const repairedContext = captureBridgeContext()
      await setProfileRevoked(false, repairedContext)
      // The repair request was signed with the new code and accepted, so the
      // old "pairing code rejected" warning is no longer true.
      await setPairingInvalid(false, repairedContext)
      if (typeof data.profileNumber === 'number') profileNumber = data.profileNumber
      await persistProfileName(defaultProfileName(data.profileNumber))
      return { outcome: 'ok', settingsSaved }
    } catch (error) {
      console.warn('[StudyNative Bridge] The profile repair request failed:', errorMessage(error))
    }
  }
  return { outcome: 'unreachable' }
}

/**
 * Probes whether a candidate pairing code belongs to a specific environment's
 * running bridge without mutating the worker's active environment or secrets.
 */
async function probeBridgeForEnvironment(secret, env) {
  const range = portRangeForEnvironment(env)
  let sawUnauthorized = false
  for (let port = range.start; port <= range.end; port++) {
    const health = await fetchHealth(port, 2000, env)
    if (!health) continue
    // The health answer is unsigned, so a revoked tombstone proves nothing
    // about the candidate code. Ask for the signed site list instead: the app
    // verifies the signature before it answers profile_revoked, so a wrong
    // code still gets 401 and a correct one proves it belongs to this bridge.
    const request = await requestSiteList(port, secret, env)
    if (request.outcome === 'ok') return 'ok'
    if (request.outcome === 'revoked') return 'revoked'
    if (request.outcome === 'unauthorized') sawUnauthorized = true
  }
  return sawUnauthorized ? 'unauthorized' : 'unreachable'
}

/**
 * Stores the code the user pasted into the popup for the active environment.
 *
 * The local store keeps separate codes for `prod` and `dev` across browser
 * restarts; the session store keeps the running worker's quick copy.
 */
async function rememberSecret(secret, env = targetEnvironment) {
  const storageKey = secretStorageKeyFor(env)
  if (normalizeEnvironment(env) === targetEnvironment && bridgeSecret !== secret) {
    bridgeContextGeneration += 1
  }
  bridgeSecret = secret
  await persistState({ [TARGET_ENVIRONMENT_KEY]: normalizeEnvironment(env), bridgeSecret: secret })
  try {
    await chrome.storage.local.set({ [storageKey]: secret })
    return true
  } catch (error) {
    console.warn('[StudyNative Bridge] The pairing code could not be saved:', errorMessage(error))
    return false
  }
}
