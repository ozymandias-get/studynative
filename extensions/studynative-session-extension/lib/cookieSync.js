/**
 * The cookie-sync pipeline: collecting one site's packet, posting it,
 * pushing the wanted targets, and the `sendCookiesToApp` orchestration that
 * ties them together.
 *
 * Loaded by `background.js` with `importScripts` at the exact point this code
 * used to sit inline (after targetReading, before the scan lifecycle), so
 * declaration order is unchanged. Both files share one global lexical scope
 * in the worker: the mutable sync state (`pendingSiteIds`, `knownTargets`,
 * ...) and helpers such as `persistState` / `queueSend` stay declared in
 * `background.js` (or the lifecycle file loaded right after this one); this
 * file only adds declarations and must not gain top-level executable
 * statements. The `vm` contract tests evaluate the files in the same order.
 */
/**
 * How many times one site's packet is sent again after the app asked for it.
 *
 * The app answers "retryable" for a packet it could not write, and a cookie the
 * session refuses for good answers the same way on every attempt. Without a cap
 * that answer becomes a one-second loop that never ends, so the last attempt is
 * reported as a refusal and left to the user.
 */
const MAX_PACKET_RETRIES = 3

/**
 * The packet of one site.
 *
 * A packet carries the cookies of a single site, because the app refuses a
 * packet that carries the cookie of another one.
 *
 * A site the extension may not read *completely* is reported as such even when
 * some of its cookies were read: the app would otherwise import the session it
 * could see and delete the cookies of the domain it could not.
 */
async function collectTargetPacket(target, options = {}) {
  // New catalogue sites need an explicit optional grant before any cookie read.
  if (!(await hasPermission(target.cookieDomains))) {
    return { targetId: target.siteId, status: 'permission_missing', cookies: [] }
  }
  const collected = new Map()
  for (const domain of target.cookieDomains) {
    for (const spelling of domainSpellings(domain)) {
      const found = await readCookies(spelling)
      for (const cookie of found) {
        // Partitioned third-party cookies cannot be flattened into the first-party jar.
        if (cookie.partitionKey) continue
        // One cookie the app's packet parser refuses would reject the whole packet.
        if (!isSendableCookie(cookie)) continue
        collected.set(cookieIdentity(cookie), cookie)
      }
    }
  }

  const cookies = [...collected.values()]
  // Re-check even when some cookies were read: a permission lost during the
  // read would leave a partial packet the app would import as the whole site.
  if (!(await hasPermission(target.cookieDomains))) {
    return { targetId: target.siteId, status: 'permission_missing', cookies: [] }
  }

  const storage = await readTargetLocalStorage(target, options.allowTemporaryTab === true)
  const isStorageIncomplete = storage.incomplete === true
  const storageField =
    storage.entries.length > 0 || isStorageIncomplete
      ? {
          storage: {
            local: storage.entries,
            ...(isStorageIncomplete ? { incomplete: true } : {})
          }
        }
      : {}

  if (cookies.length > 0 || storage.entries.length > 0 || isStorageIncomplete) {
    return {
      targetId: target.siteId,
      status: 'ok',
      cookies: cookies.map(normalizeCookie),
      ...storageField
    }
  }
  return { targetId: target.siteId, status: 'no_cookies', cookies: [] }
}

/**
 * Sends the packet of one site to the app.
 *
 * The answer of the app is told apart in six ways. The important distinction
 * is not "did the HTTP request succeed" but "is this packet finished":
 *
 *   - the app imported it;
 *   - the app recorded a browser state that has nothing to import (empty
 *     session, missing permission);
 *   - the app refused it for good, so sending it again cannot help;
 *   - the app refused it for now (another round, a profile switch) and asked
 *     for a retry;
 *   - the packet was too large for the app to read; or
 *   - the request never reached the app.
 *
 * Only the last one says nothing about the packet itself.
 */
async function postPacket(packet, port, secret) {
  const signingSecret = requestSecret(secret)
  try {
    const body = JSON.stringify(packet)
    // A fresh id per request makes the packet signature single-use: the app
    // can refuse a replayed body even though it carries a valid HMAC.
    const requestId = crypto.randomUUID()
    const headers = {
      ...baseHeaders(),
      'Content-Type': 'application/json',
      'x-studynative-request-id': requestId
    }
    if (signingSecret) {
      headers['x-hmac-signature'] = await computeHmac(
        `${profileId || ''}\n${requestId}\n${body}`,
        signingSecret
      )
      // Lets the app record an early-rejected oversized packet before the
      // whole body has been read: only a signed target id may change state.
      headers['x-studynative-target-id'] = packet.targetId
      headers['x-studynative-target-signature'] = await computeHmac(
        `${profileId || ''}\n${packet.targetId}`,
        signingSecret
      )
    }

    const response = await fetch(`http://${BRIDGE_HOST}:${port}${COOKIE_PATH}`, {
      signal: AbortSignal.timeout(10000),
      method: 'POST',
      headers,
      body
    })
    if (response.status === 413) {
      // The packet is bigger than the app reads: it can never be imported, so
      // it is not sent again.
      return PACKET_TOO_LARGE
    }

    let result = null
    const contentType =
      response.headers && typeof response.headers.get === 'function'
        ? response.headers.get('content-type') || ''
        : ''
    const hasJsonContentType =
      !contentType || /application\/(?:[\w.+-]+\+)?json\b/i.test(contentType)
    if (response.status !== 204 && response.status !== 205 && hasJsonContentType) {
      try {
        result = await response.json()
      } catch {
        result = null
      }
    }
    const isRetryable = result?.retryable === true

    if (response.ok && result === null) {
      if (response.status === 204 || response.status === 205) {
        // An empty success answer has no import details; treat it the same way
        // as the legacy `success: true` answer.
        return packet.status === 'ok' ? PACKET_SENT : PACKET_ACCEPTED
      }
      // A 2xx that is not JSON is not proof that the app accepted the packet.
      console.warn(
        '[StudyNative Bridge] The app answered the packet of',
        packet.targetId,
        'without a JSON body'
      )
      return PACKET_RETRY
    }

    if (!response.ok) {
      console.warn(
        '[StudyNative Bridge] The app refused the packet of',
        packet.targetId,
        'with',
        response.status
      )
      // A server error is transient; a refusal with an explicit retry flag is
      // a round the app has already replaced.
      if (response.status >= 500 || isRetryable) return PACKET_RETRY
      return PACKET_REFUSED
    }

    if (result && result.accepted === true) {
      if (packet.status !== 'ok') {
        // "the browser holds no session" and "the extension may not read the
        // site" are normal states the app recorded. There is nothing to
        // import, and sending the same report again would only repeat it.
        return PACKET_ACCEPTED
      }
      // The cookie part may have reached the app while the site-specific
      // storage part failed or could not be proven. The server now reports
      // importSucceeded false for that case, so the storage flags are checked
      // before treating the packet as sent or refused.
      if (
        result.storageFailed === true ||
        result.storageUncertain === true ||
        result.storageRollbackFailed === true
      ) {
        return PACKET_STORAGE_INCOMPLETE
      }
      if (result.importSucceeded === true) return PACKET_SENT
      // The app took the packet but the session was not written. A retry is
      // worth it only when the app says so; a failed rollback is final.
      return isRetryable ? PACKET_RETRY : PACKET_REFUSED
    }

    // An app that predates the `accepted`/`importSucceeded` fields answers
    // with `success` alone. It cannot tell an import from a recorded browser
    // state, so the packet status decides what the answer means.
    if (result && result.success === true) {
      return packet.status === 'ok' ? PACKET_SENT : PACKET_ACCEPTED
    }
    if (result && result.success === false && packet.status !== 'ok') return PACKET_ACCEPTED
    return isRetryable ? PACKET_RETRY : PACKET_REFUSED
  } catch (error) {
    console.warn(
      '[StudyNative Bridge] The packet of',
      packet.targetId,
      'could not be sent:',
      errorMessage(error)
    )
    return PACKET_UNREACHABLE
  }
}

/** The fingerprint of a target list: what the app asked for, and nothing else. */
function targetsFingerprint(targets) {
  return targets
    .map(
      (target) =>
        `${target.siteId}:${[...target.cookieDomains].sort().join(',')}:` +
        `${[...(target.origins || [])].sort().join(',')}:` +
        `${[...(target.storageKeys || [])].sort().join(',')}`
    )
    .sort()
    .join('|')
}

/** Normalizes a cookie domain, rejecting URL syntax and traversal tricks. */
function normalizeCookieDomain(domain) {
  if (typeof domain !== 'string') return ''
  if (/[\u0000-\u001f\u007f]/.test(domain)) return ''
  const trimmed = domain.trim().toLowerCase()
  if (!trimmed) return ''
  if (/[@/?#:\\]/.test(trimmed)) return ''
  if (trimmed.includes('..')) return ''
  return trimmed.replace(/^\.+/, '')
}

/** Whether a domain belongs to one of the domains of a target. */
function domainIsCovered(domains, domain) {
  const host = normalizeCookieDomain(domain)
  if (!host) return false
  return domains.some((allowed) => {
    const allowedHost = normalizeCookieDomain(allowed)
    if (!allowedHost) return false
    return host === allowedHost || host.endsWith(`.${allowedHost}`)
  })
}

function targetCoversDomain(target, domain) {
  return domainIsCovered(target.cookieDomains, domain)
}

function isKnownDomain(domain) {
  return knownTargets.some((target) => targetCoversDomain(target, domain))
}

/**
 * Whether this state was already pushed to this bridge.
 *
 * The app only has to be told once: a second push of the same state would
 * rewrite every session of the app for nothing.
 */
function statePushedTo(list, fingerprint, instanceId) {
  return (
    lastPush !== null &&
    lastPush.instanceId === instanceId &&
    lastPush.configVersion === list.configVersion &&
    lastPush.fingerprint === fingerprint
  )
}

/**
 * Queues one more attempt for a site whose packet has to be sent again.
 *
 * Gives up after `MAX_PACKET_RETRIES`: a cookie the session refuses for good is
 * refused on every attempt, so the last answer is counted as a refusal and left
 * to the row in the app instead of looping. The delay grows per attempt so a
 * bridge that keeps answering the same way is polled less and less.
 */
function queueRetry(siteId, summary) {
  const attempts = (siteRetryAttempts.get(siteId) ?? 0) + 1
  if (attempts > MAX_PACKET_RETRIES) {
    siteRetryAttempts.delete(siteId)
    pendingSiteIds.delete(siteId)
    summary.refused += 1
    console.warn('[StudyNative Bridge]', siteId, 'gave up after', MAX_PACKET_RETRIES, 'retries')
    return
  }
  siteRetryAttempts.set(siteId, attempts)
  pendingSiteIds.add(siteId)
  summary.retry += 1
  scheduleRetry(attempts)
}

/**
 * Sends one packet per site.
 *
 * The outcome of every packet is counted, because the caller has to tell the
 * user *why* a manual transfer did not import anything. A site whose packet
 * the app refused for good is not queued again; a site the app asked to retry
 * stays queued and gets one short retry.
 *
 * A site whose packet did not fit into the app is remembered as well, but the
 * other way round: it is not pushed again, because a packet that is too large
 * stays too large.
 */
async function pushTargets(targets, port, secret, options = {}) {
  const summary = {
    imported: 0,
    noCookies: 0,
    permissionMissing: 0,
    tooLarge: 0,
    refused: 0,
    retry: 0,
    unreachable: 0,
    storageIncomplete: 0,
    canceled: false
  }
  const isCanceled = typeof options.isCanceled === 'function' ? options.isCanceled : null
  for (const target of targets) {
    if (isCanceled && isCanceled()) {
      summary.canceled = true
      return summary
    }
    if (tooLargeSiteIds.has(target.siteId)) continue
    let packet
    try {
      packet = await collectTargetPacket(target, options)
    } catch (error) {
      if (isCanceled && isCanceled()) {
        summary.canceled = true
        return summary
      }
      console.warn(
        '[StudyNative Bridge] The packet of',
        target.siteId,
        'could not be collected:',
        errorMessage(error)
      )
      queueRetry(target.siteId, summary)
      continue
    }
    if (isCanceled && isCanceled()) {
      summary.canceled = true
      return summary
    }
    const outcome = await postPacket(packet, port, secret)
    // The environment or pairing changed while the packet was in flight: the
    // new state must not inherit the outcome of the old one.
    if (isCanceled && isCanceled()) {
      summary.canceled = true
      return summary
    }
    if (outcome === PACKET_SENT) {
      siteRetryAttempts.delete(target.siteId)
      pendingSiteIds.delete(target.siteId)
      summary.imported += 1
    } else if (outcome === PACKET_ACCEPTED) {
      siteRetryAttempts.delete(target.siteId)
      pendingSiteIds.delete(target.siteId)
      // The app recorded the browser state. It is not a failed transfer, but
      // it is also not an imported session, and the user may have to act.
      if (packet.status === 'permission_missing') summary.permissionMissing += 1
      else if (packet.status === 'no_cookies') summary.noCookies += 1
      else summary.imported += 1
    } else if (outcome === PACKET_STORAGE_INCOMPLETE) {
      // The cookies reached the app, but its site-specific storage part did
      // not. Sending the same packet again would not make an unknown or
      // failed write succeed; the row already carries the detailed reason.
      siteRetryAttempts.delete(target.siteId)
      pendingSiteIds.delete(target.siteId)
      summary.storageIncomplete += 1
    } else if (outcome === PACKET_TOO_LARGE) {
      siteRetryAttempts.delete(target.siteId)
      pendingSiteIds.delete(target.siteId)
      tooLargeSiteIds.add(target.siteId)
      summary.tooLarge += 1
      // The state did not reach the app entirely, so the app has to be told
      // about it again when it asks for something new.
      console.warn(
        '[StudyNative Bridge] The packet of',
        target.siteId,
        'is too large for the app; it is not pushed again'
      )
    } else if (outcome === PACKET_RETRY) {
      queueRetry(target.siteId, summary)
    } else if (outcome === PACKET_UNREACHABLE) {
      // The connection is gone; the scan and the heartbeat own the retry.
      pendingSiteIds.add(target.siteId)
      summary.unreachable += 1
    } else {
      // Refused for good: retrying the same packet would only repeat it.
      siteRetryAttempts.delete(target.siteId)
      pendingSiteIds.delete(target.siteId)
      summary.refused += 1
    }
    // Only the site, the domains, the outcome and the count are logged. A
    // cookie value never reaches the log.
    console.log(
      `[StudyNative Bridge] ${target.siteId} (${target.cookieDomains.join(', ')}): ` +
        `${packet.status}, ${packet.cookies.length} cookies, ` +
        `${packet.storage?.local.length ?? 0} storage entries, ${outcome}`
    )
  }
  return summary
}

/** Sends the queue again soon, because the app asked for a fresh round. */
function scheduleRetry(attempts = 1) {
  if (retryTimer) return
  const delay = Math.min(RETRY_DELAY_MS * 2 ** (attempts - 1), RETRY_DELAY_MS * 8)
  retryTimer = setTimeout(() => {
    retryTimer = null
    void queueSend({})
  }, delay)
}

/**
 * Tells the app that the sites cannot be read at all.
 *
 * The app speaks an older protocol, so it cannot read the packets anyway. The
 * state is reported once and not on every poll: a report per poll would be a
 * packet every 30 seconds for an app that will never understand them.
 *
 * The state is marked as reported only after the report went through: a
 * report that never reached the app is lost otherwise, and the user is never
 * told to reload the extension.
 */
async function reportOutdatedOnce(list, port, secret, isCanceled = null) {
  const key = `${list.protocolVersion}:${targetsFingerprint(list.targets)}`
  if (outdatedState === key) return
  let isDelivered = true
  for (const target of list.targets) {
    if (isCanceled && isCanceled()) return
    const outcome = await postPacket(
      { targetId: target.siteId, status: 'permission_missing', cookies: [] },
      port,
      secret
    )
    // The app answers with a refusal: it does not understand the packet. The
    // report still went through, so it is not repeated.
    if (outcome === PACKET_UNREACHABLE) isDelivered = false
  }
  if (isCanceled && isCanceled()) return
  if (!isDelivered) {
    console.warn(
      '[StudyNative Bridge] The app was not told about the old protocol; the report is repeated'
    )
    return
  }
  outdatedState = key
  await persistState({ outdatedState: key })
  if (isCanceled && isCanceled()) return
}

/**
 * Applies the number and name StudyNative reports for this profile.
 *
 * The app is the authority. The extension keeps the returned display name only
 * so its own badge and mirrored field match; it never sends its stale value
 * back as a name update.
 */
async function applyProfileIdentity(list, isCanceled = null) {
  if (isCanceled && isCanceled()) return false
  const number =
    typeof list.profileNumber === 'number' && Number.isInteger(list.profileNumber)
      ? list.profileNumber
      : null
  profileNumber = number
  const display = list.profileName || defaultProfileName(number)
  if (!display || display === profileName) return true
  await persistProfileName(display)
  return !(isCanceled && isCanceled())
}

/**
 * Brings the app up to date with the browser.
 *
 * The cookies are only pushed when something actually changed: the app asked
 * for a different set of sites, the app changed its configuration, the browser
 * changed a cookie of one of the sites, the app refused an earlier packet or
 * the bridge is a new one. A poll that finds nothing new sends nothing.
 */
async function sendCookiesToApp(options) {
  const settings = options || {}
  await stateReady
  // The environment may be switched while a request is in flight. The send
  // belongs to the bridge context it started in and must not write the new
  // one's state or push the old app's packets after the switch. The captured
  // generation also catches A -> B -> A between two awaits.
  const sendContext = captureBridgeContext()
  const hasEnvironmentChanged = () => !isBridgeContextCurrent(sendContext)
  // A removed profile has nothing to deliver. Even its valid signature cannot
  // register it again; only the explicit pair action re-pairs it.
  if (isProfileRevoked) return SYNC_REVOKED

  const port = typeof settings.port === 'number' ? settings.port : bridgePort
  if (!port) return SYNC_UNREACHABLE
  const instanceId =
    typeof settings.instanceId === 'string' ? settings.instanceId : bridgeInstanceId

  // Without the pairing code the site list is signed wrong and refused; the
  // popup is where the user enters it. A pairing probe passes its candidate
  // explicitly, so the committed code of every other flow stays untouched.
  const secret = requestSecret(settings.secret)
  if (!secret) return SYNC_UNREACHABLE

  const request = await requestSiteList(port, secret)
  if (hasEnvironmentChanged()) return SYNC_UNREACHABLE
  if (request.outcome === 'unauthorized') {
    // The app answered, so it is running; it does not know this pairing code.
    // This is not the same as "the app is not there", and the user can fix it
    // only by pairing again.
    console.warn('[StudyNative Bridge] The app rejected the pairing code of this extension')
    return SYNC_UNAUTHORIZED
  }
  if (request.outcome === 'revoked') {
    if (hasEnvironmentChanged()) return SYNC_UNREACHABLE
    const saved = await setProfileRevoked(true, sendContext)
    if (saved === false || hasEnvironmentChanged()) return SYNC_UNREACHABLE
    return SYNC_REVOKED
  }
  if (request.outcome !== 'ok') return SYNC_UNREACHABLE
  const list = request.list

  // The signed list proves that the app answered this worker. The cookie
  // changes that were queued for it belong to this round — including the ones
  // that were queued before a service-worker restart. They stay queued until
  // the round actually pushes their sites; an early return (outdated app, other
  // source profile, automatic sync off) or a worker killed before the push must
  // not lose them.
  const changedDomainsForSend = new Set(changedDomains)
  if (typeof settings.changedDomain === 'string' && settings.changedDomain) {
    changedDomainsForSend.add(settings.changedDomain)
  }

  if (list.outdated) {
    await reportOutdatedOnce(list, port, secret, hasEnvironmentChanged)
    if (hasEnvironmentChanged()) return SYNC_UNREACHABLE
    return SYNC_OK
  }

  if (outdatedState !== null) {
    if (hasEnvironmentChanged()) return SYNC_UNREACHABLE
    outdatedState = null
    await persistState({ outdatedState: null })
    if (hasEnvironmentChanged()) return SYNC_UNREACHABLE
  }

  if (hasEnvironmentChanged()) return SYNC_UNREACHABLE
  const hasIdentityApplied = await applyProfileIdentity(list, hasEnvironmentChanged)
  if (!hasIdentityApplied || hasEnvironmentChanged()) return SYNC_UNREACHABLE

  const isSelected = Boolean(profileId) && list.selectedProfileId === profileId
  lastSelectionWasSource = isSelected
  const selectionVersion = list.selectionVersion
  // The revision catches A -> B -> A between two polls: the profile sees that
  // the source changed even though it is selected again by the time it asks.
  const hasSelectionChanged =
    isSelected && (lastSelectedProfileId !== profileId || lastSelectionVersion !== selectionVersion)

  if (!isSelected) {
    if (hasEnvironmentChanged()) return SYNC_UNREACHABLE
    // Another Chrome profile is the cookie source. Keep the site list so the
    // popup can still show permissions, but do not push anything: the app
    // would refuse the packets anyway.
    lastSelectedProfileId = list.selectedProfileId
    lastSelectionVersion = selectionVersion
    knownTargets = list.targets
    lastConfigVersion = list.configVersion
    pendingSiteIds.clear()
    applyWakeUpFilter()
    await persistState({
      knownTargets,
      lastConfigVersion,
      pendingSiteIds: [],
      lastSelectedProfileId,
      lastSelectionVersion
    })
    if (hasEnvironmentChanged()) return SYNC_UNREACHABLE
    // A manual "sync now" from a profile that is not the source has nothing
    // to deliver; saying "ok" would tell the user the sessions were imported.
    return settings.forceAll === true ? SYNC_NOT_SELECTED : SYNC_OK
  }

  if (settings.forceAll === true) {
    if (hasEnvironmentChanged()) return SYNC_UNREACHABLE
    // The whole manual transfer pushes every site, so a retry queue is not
    // needed. A transfer for one site keeps the queue of the others.
    if (!settings.targetId) pendingSiteIds.clear()
  }

  if (!isAutoSyncEnabled && settings.forceAll !== true) {
    if (hasEnvironmentChanged()) return SYNC_UNREACHABLE
    // Auto-sync is off, so the selection markers are deliberately left alone:
    // when the user syncs manually or turns auto-sync back on, the profile
    // still sees that it has not pushed since it became the source.
    knownTargets = list.targets
    lastConfigVersion = list.configVersion
    applyWakeUpFilter()
    await persistState({ knownTargets, lastConfigVersion })
    if (hasEnvironmentChanged()) return SYNC_UNREACHABLE
    return SYNC_OK
  }

  if (hasEnvironmentChanged()) return SYNC_UNREACHABLE
  lastSelectedProfileId = profileId
  lastSelectionVersion = selectionVersion

  const fingerprint = targetsFingerprint(list.targets)
  const hasChanged =
    hasSelectionChanged ||
    list.configVersion !== lastConfigVersion ||
    fingerprint !== targetsFingerprint(knownTargets)

  if (
    hasChanged ||
    (!settings.targetId && settings.forceAll === true) ||
    settings.resync === true
  ) {
    // The app asked for something else than it did the last time: a site whose
    // packet did not fit gets another chance, because the user may have
    // changed something in the app.
    tooLargeSiteIds.clear()
  } else if (settings.targetId && settings.forceAll === true) {
    tooLargeSiteIds.delete(settings.targetId)
  }

  // The sites that have to be pushed: the ones the app refused, the ones the
  // browser changed and — when the bridge is a new one or this profile just
  // became the selected one — all of them.
  const wanted = new Set(pendingSiteIds)
  for (const target of list.targets) {
    if (hasChanged || hasSelectionChanged || settings.forceAll === true) wanted.add(target.siteId)
    for (const changedDomain of changedDomainsForSend) {
      if (targetCoversDomain(target, changedDomain)) {
        // A changed cookie can make a previously oversized packet smaller.
        tooLargeSiteIds.delete(target.siteId)
        // The state on screen is new, so the retry budget of this site starts
        // over: the refusal that used it up described the previous state.
        siteRetryAttempts.delete(target.siteId)
        wanted.add(target.siteId)
      }
    }
  }
  if (
    (settings.connect === true && !statePushedTo(list, fingerprint, instanceId)) ||
    settings.forceAll === true ||
    settings.resync === true
  ) {
    for (const target of list.targets) wanted.add(target.siteId)
  }
  // A site whose packet did not fit is retried only after its cookies change.
  for (const siteId of tooLargeSiteIds) wanted.delete(siteId)

  // A site the app does not ask for anymore is not pushed again.
  const asked = new Set(list.targets.map((target) => target.siteId))
  for (const siteId of pendingSiteIds) {
    if (!asked.has(siteId)) pendingSiteIds.delete(siteId)
  }
  for (const siteId of tooLargeSiteIds) {
    if (!asked.has(siteId)) tooLargeSiteIds.delete(siteId)
  }

  const targets = list.targets.filter(
    (target) =>
      (settings.forceAll === true || wanted.has(target.siteId)) &&
      (!settings.targetId || target.siteId === settings.targetId)
  )
  if (settings.forceAll === true && targets.length === 0) return SYNC_REFUSED
  if (targets.length === 0) {
    if (hasChanged) {
      if (hasEnvironmentChanged()) return SYNC_UNREACHABLE
      lastConfigVersion = list.configVersion
      knownTargets = list.targets
      applyWakeUpFilter()
      await persistState({
        lastConfigVersion,
        knownTargets,
        tooLargeSiteIds: [...tooLargeSiteIds],
        lastSelectedProfileId,
        lastSelectionVersion
      })
      if (hasEnvironmentChanged()) return SYNC_UNREACHABLE
    }
    return SYNC_OK
  }

  if (hasEnvironmentChanged()) return SYNC_UNREACHABLE
  // Remember the whole round before the first packet leaves. A worker that is
  // killed halfway through pushes the unfinished sites again on its next run;
  // the writes are idempotent, so retrying a sent site is safe.
  for (const target of targets) pendingSiteIds.add(target.siteId)
  await persistState({
    lastSelectedProfileId,
    lastSelectionVersion,
    pendingSiteIds: [...pendingSiteIds],
    tooLargeSiteIds: [...tooLargeSiteIds]
  })
  if (hasEnvironmentChanged()) return SYNC_UNREACHABLE

  const summary = await pushTargets(targets, port, secret, {
    // An explicit "sync now", a single-site transfer, or a catalogue/selection
    // change may open the site in a temporary inactive tab to read its storage.
    // The automatic cookie poll never does: it only uses a tab the user already
    // has open, so a background cookie change cannot open tabs behind them.
    allowTemporaryTab:
      settings.forceAll === true || Boolean(settings.targetId) || hasChanged || hasSelectionChanged,
    isCanceled: hasEnvironmentChanged
  })
  if (summary.canceled || hasEnvironmentChanged()) return SYNC_UNREACHABLE
  let hasClearedChangedDomains = false
  for (const changedDomain of changedDomainsForSend) {
    if (
      targets.some((target) => targetCoversDomain(target, changedDomain)) &&
      changedDomains.delete(changedDomain)
    ) {
      hasClearedChangedDomains = true
    }
  }
  if (hasClearedChangedDomains) {
    await persistChangedDomains()
  }
  if (hasEnvironmentChanged()) return SYNC_UNREACHABLE
  if (hasChanged) {
    lastConfigVersion = list.configVersion
    knownTargets = list.targets
    applyWakeUpFilter()
  }
  const isIncomplete =
    summary.refused > 0 || summary.retry > 0 || summary.tooLarge > 0 || summary.unreachable > 0
  if (!isIncomplete && targets.length === list.targets.length) {
    // The whole state reached the bridge: it does not have to be sent again.
    lastPush = {
      instanceId,
      configVersion: list.configVersion,
      fingerprint
    }
  }

  await persistState({
    lastConfigVersion,
    knownTargets,
    pendingSiteIds: [...pendingSiteIds],
    tooLargeSiteIds: [...tooLargeSiteIds],
    lastSelectedProfileId,
    lastSelectionVersion
  })
  if (hasEnvironmentChanged()) return SYNC_UNREACHABLE

  if (summary.unreachable > 0) return SYNC_UNREACHABLE
  if (isIncomplete) return SYNC_REFUSED
  if (summary.imported === 0) {
    // Nothing was written. The row of the site says why; a "success" here would
    // tell the user a session was transferred that never existed.
    if (summary.permissionMissing > 0) return SYNC_PERMISSION_MISSING
    if (summary.noCookies > 0) return SYNC_NO_COOKIES
  }
  if (summary.storageIncomplete > 0) {
    // The cookies arrived, but at least one storage part failed or could not
    // be proven. A plain "ok" would claim a complete transfer that never
    // happened; the settings row has the per-site reason.
    return SYNC_STORAGE_INCOMPLETE
  }
  if (summary.noCookies > 0 || summary.permissionMissing > 0) {
    // Some sessions were imported, but not all of them: a plain "ok" would let
    // the popup claim the whole transfer succeeded.
    return SYNC_PARTIAL
  }
  return SYNC_OK
}
