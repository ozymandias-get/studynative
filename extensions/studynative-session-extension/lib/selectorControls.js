/**
 * The magic-selector controls of the side panel: the stored-state labels,
 * the worker messages behind them, and `initSelectorControls`, which the
 * panel's `render()` calls alongside the site list and pairing controls.
 *
 * Loaded by `sidepanel.html` with a script tag before `sidepanel.js`, in the
 * same global scope: `errorMessage` and `setSettingsDrawerOpen` stay declared
 * in `sidepanel.js` and are only called at runtime, after every script has
 * been evaluated. This file only adds declarations.
 * The popup contract test evaluates the files in the same order.
 */
/** The labels of the stored selector state of one field. */
const SELECTOR_STATUS_TEXTS = {
  ready: 'Hazır',
  migrated: 'Taşındı',
  repaired: 'Otomatik onarıldı',
  candidate: 'İlk kullanımda doğrulanacak',
  needs_repick: 'Yeniden seçim gerekli',
  missing: 'Ayarlanmadı',
  unknown: 'Durum bilinmiyor'
}

/** Statuses that count as having a registered selector (separate from verified health). */
const REGISTERED_STATUSES = new Set(['ready', 'migrated', 'repaired', 'candidate'])

const SELECTOR_TEXTS = {
  checking: 'Kontrol ediliyor',
  connected: 'Bağlı',
  unpaired: 'Eşleştirilmedi',
  revoked: 'StudyNative’den kaldırıldı. Yeniden kullanmak için eşleştirin.',
  unreachable: 'StudyNative kapalı',
  unsupported: 'Desteklenmiyor',
  emptyUnsupportedSite: 'Bu sekme Sihirli Seçici ile uyumlu değil. Desteklenen bir AI sitesini aç.',
  emptyUnreachable: 'StudyNative uygulamasını aç ve tekrar dene.',
  emptyUnpaired: 'Selektör göndermek için StudyNative ile eşleştir.',
  emptyPermission: 'Bu sitede seçim yapabilmek için tarayıcı izni gerekiyor.',
  emptyAmbiguous: 'Bu site birden fazla StudyNative hedefiyle eşleşiyor.',
  emptyUnsupportedVersion: 'StudyNative sürümü Sihirli Seçici’yi desteklemiyor.',
  unknownTab: 'Bu sekmede seçim yapılamaz.',
  unknownField: 'Bu site bu alanı desteklemiyor.',
  permissionDeclined: 'İzin verilmedi. Seçim başlatılamadı.',
  cannotInject: 'Bu sayfaya erişilemedi. Sayfayı yenileyip tekrar deneyin.',
  tabChanged: 'Aktif sekme değişti. Seçim başlatılmadı; sekmeyi kontrol edip yeniden deneyin.',
  pageChanged: 'Sayfa seçim sırasında değişti. Seçimi yeniden başlatın.',
  startedInput: 'Seçim modu açıldı: Mesaj giriş alanı. Sayfada elementi seçin; ESC ile iptal edin.',
  startedButton: 'Seçim modu açıldı: Gönderme butonu. Sayfada elementi seçin; ESC ile iptal edin.',
  startedPair:
    'Tam kurulum açıldı: Önce mesaj giriş alanını seçin, deneme metni yazın, sonra gönderme butonunu seçin.',
  savedInput: 'Mesaj giriş alanı StudyNative’e aktarıldı. İlk kullanımda doğrulanacak.',
  savedButton: 'Gönderme butonu StudyNative’e aktarıldı. İlk kullanımda doğrulanacak.',
  savedPair: 'Seçiciler StudyNative’e aktarıldı. İlk kullanımda doğrulanacak.',
  timeout: 'Aktarım zaman aşımına uğradı. StudyNative açıkken tekrar deneyin.',
  saveFailed: 'Seçiciler kaydedilemedi. StudyNative açıkken tekrar deneyin.',
  internalError: 'Seçim StudyNative tarafından işlenemedi. Tekrar deneyin.',
  rejected: 'Aktarım reddedildi. Site ve hedef alanı kontrol edin.',
  retry: 'StudyNative bağlantısı kurulamadı.',
  autoStarted:
    'Otomatik tespit açıldı: mesaj alanı ve gönderme butonu sayfadan aranıyor. Bulunamazsa manuel seçim sunulur.',
  autoInputOnly: 'Mesaj alanı bulundu. Gönderme butonu için manuel seçim gerekiyor.',
  learnStarted:
    'Öğrenme açıldı: bu sekmede normal şekilde mesaj yazıp gönderin. Yalnızca element kimliği öğrenilir; mesaj içeriği okunmaz.',
  learnTimeout: 'Öğrenme süresi doldu. Normal kullanımda yeniden başlatabilirsiniz.',
  learnStopped: 'Öğrenme oturumu tamamlanamadı. Normal kullanımda yeniden başlatabilirsiniz.'
}

function readActiveTab() {
  return new Promise((resolve) => {
    try {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (chrome.runtime.lastError) {
          resolve(null)
          return
        }
        const tab = Array.isArray(tabs) ? tabs[0] : null
        if (!tab || !Number.isInteger(tab.id)) {
          resolve(null)
          return
        }
        resolve({ id: tab.id, url: typeof tab.url === 'string' ? tab.url : '' })
      })
    } catch {
      resolve(null)
    }
  })
}

function readActiveTabId() {
  return readActiveTab().then((tab) => (tab ? tab.id : null))
}

/** The http/https scheme of the active tab, defaulting to https. */
function originSchemeOfTabUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return 'https'
  const match = /^(https?):\/\//i.exec(rawUrl.trim())
  return match ? match[1].toLowerCase() : 'https'
}

/** The web hostname of a tab URL, or null for non-web pages. */
function hostnameOfTabUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl) return null
  try {
    const parsed = new URL(rawUrl)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null
    return parsed.hostname.toLowerCase()
  } catch {
    return null
  }
}

/** The origin patterns to request for a selector host under a known scheme. */
function selectorPermissionOrigins(host, scheme) {
  const normalized = typeof host === 'string' ? host.trim().toLowerCase().replace(/^\.+/, '') : ''
  if (!normalized) return []
  const originScheme = scheme === 'http' ? 'http' : 'https'
  return [`${originScheme}://${normalized}/*`, `${originScheme}://*.${normalized}/*`]
}

function sendWorkerMessage(message) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(message, (response) => {
        resolve(chrome.runtime.lastError ? null : response)
      })
    } catch {
      resolve(null)
    }
  })
}

function statusToneOf(status) {
  if (status === 'ready' || status === 'migrated') return 'ready'
  if (status === 'repaired' || status === 'candidate') return 'warn'
  if (status === 'needs_repick') return 'error'
  return 'idle'
}

async function initSelectorControls() {
  const pickPairBtn = document.getElementById('pick-pair-btn')
  const guidedCard = document.getElementById('selector-guided-card')
  const pickInputBtn = document.getElementById('pick-input-btn')
  const pickButtonBtn = document.getElementById('pick-button-btn')
  const autoDetectBtn = document.getElementById('auto-detect-btn')
  const learnNormalBtn = document.getElementById('learn-normal-btn')
  if (!pickInputBtn || !pickButtonBtn || pickInputBtn.dataset.initialized) return
  pickInputBtn.dataset.initialized = 'true'

  const connectionPill = document.getElementById('connection-pill')
  const siteContext = document.getElementById('selector-site-context')
  const siteLabel = document.getElementById('selector-site')
  const hostLabel = document.getElementById('selector-host')
  const progressPill = document.getElementById('selector-progress')
  const activeBanner = document.getElementById('selector-active-banner')
  const activeText = document.getElementById('selector-active-text')
  const emptyState = document.getElementById('selector-empty-state')
  const emptyTitle = document.getElementById('selector-empty-title')
  const emptyDesc = document.getElementById('selector-empty-desc')
  const emptyAction = document.getElementById('selector-empty-action')
  const targetsWrap = document.getElementById('selector-targets')
  const inputStatus = document.getElementById('selector-input-status')
  const buttonStatus = document.getElementById('selector-button-status')
  const feedback = document.getElementById('selector-feedback')
  const nextStepCard = document.getElementById('selector-next-step')
  const nextStepText = document.getElementById('selector-next-text')
  const nextStepBtn = document.getElementById('selector-next-btn')
  const techDetails = document.getElementById('selector-tech-details')
  const techSummary = document.getElementById('selector-tech-summary')
  const techBody = document.getElementById('selector-tech-body')
  const preview = document.getElementById('selector-preview')

  let isTechOpen = false
  const setTechOpen = (open) => {
    isTechOpen = open
    if (techDetails) techDetails.dataset.open = open ? 'true' : 'false'
    if (techSummary) techSummary.setAttribute('aria-expanded', open ? 'true' : 'false')
    if (techBody) techBody.setAttribute('aria-hidden', open ? 'false' : 'true')
  }

  techSummary?.addEventListener('click', () => {
    setTechOpen(!isTechOpen)
  })

  const setConnection = (text, tone) => {
    if (!connectionPill) return
    connectionPill.textContent = text
    connectionPill.dataset.tone = tone
    connectionPill.title = text
  }

  let emptyActionHandler = null
  const showEmptyState = (title, desc, actionLabel, onAction) => {
    if (!emptyState || !emptyTitle || !emptyDesc || !emptyAction) return
    emptyTitle.textContent = title
    emptyDesc.textContent = desc
    emptyActionHandler = typeof onAction === 'function' ? onAction : null
    if (actionLabel && emptyActionHandler) {
      emptyAction.textContent = actionLabel
      emptyAction.hidden = false
    } else {
      emptyAction.hidden = true
    }
    emptyState.hidden = false
  }

  if (!chrome.tabs || typeof chrome.tabs.query !== 'function') {
    pickInputBtn.disabled = true
    pickButtonBtn.disabled = true
    if (pickPairBtn) pickPairBtn.disabled = true
    if (autoDetectBtn) autoDetectBtn.disabled = true
    if (learnNormalBtn) learnNormalBtn.disabled = true
    setConnection(SELECTOR_TEXTS.unreachable, 'error')
    showEmptyState('StudyNative kapalı', SELECTOR_TEXTS.emptyUnreachable, null, null)
    return
  }

  let tabId = null
  let currentHost = null
  let currentOriginScheme = 'https'
  let isCurrentPermissionGranted = true
  let currentSite = null
  let currentConnection = 'idle'
  let isPickStartInFlight = false
  let isEmptyPermissionRequestInFlight = false
  let refreshRevision = 0
  const activeSessionModes = new Map()

  const rememberActiveSessionMode = (sessionId, mode) => {
    if (!sessionId || !mode) return
    activeSessionModes.set(sessionId, mode)
    if (activeSessionModes.size > 8) {
      const oldest = activeSessionModes.keys().next().value
      if (oldest !== undefined) activeSessionModes.delete(oldest)
    }
  }

  const showFeedback = (text, tone) => {
    if (!feedback) return
    feedback.textContent = text
    feedback.dataset.state = tone
  }

  const clearFeedback = () => {
    if (!feedback) return
    feedback.textContent = ''
    delete feedback.dataset.state
  }

  const setTechPreview = (text) => {
    if (!techDetails || !preview) return
    if (text) {
      preview.textContent = text
      if (techDetails.hidden) setTechOpen(false)
      techDetails.hidden = false
    } else {
      preview.textContent = ''
      techDetails.hidden = true
      setTechOpen(false)
    }
  }

  const hideNextStep = () => {
    if (nextStepCard) nextStepCard.hidden = true
  }

  const hideEmptyState = () => {
    if (emptyState) emptyState.hidden = true
    emptyActionHandler = null
  }

  emptyAction?.addEventListener('click', () => {
    if (emptyActionHandler) void emptyActionHandler()
  })

  const renderFieldBadge = (element, status, isSupported) => {
    if (!element) return
    if (!isSupported) {
      element.textContent = 'Desteklenmiyor'
      element.dataset.tone = 'idle'
      element.title = 'Bu site bu alanı desteklemiyor.'
      return
    }
    const label = status
      ? SELECTOR_STATUS_TEXTS[status] || SELECTOR_STATUS_TEXTS.missing
      : SELECTOR_STATUS_TEXTS.missing
    element.textContent = label
    element.dataset.tone = statusToneOf(status)
    element.title = label
  }

  const updateTargetCards = (site, connectionOk) => {
    const fields = Array.isArray(site?.fields) ? site.fields : []
    const isInputSupported = fields.includes('input')
    const isButtonSupported = fields.includes('button')
    const inputState = site?.status?.input || 'missing'
    const buttonState = site?.status?.button || 'missing'

    renderFieldBadge(inputStatus, inputState, isInputSupported)
    renderFieldBadge(buttonStatus, buttonState, isButtonSupported)

    const inputCard = pickInputBtn.closest('.saved-field-row')
    const buttonCard = pickButtonBtn.closest('.saved-field-row')
    if (inputCard) inputCard.dataset.disabled = isInputSupported ? 'false' : 'true'
    if (buttonCard) buttonCard.dataset.disabled = isButtonSupported ? 'false' : 'true'

    pickInputBtn.textContent = REGISTERED_STATUSES.has(inputState)
      ? 'Alanı Yeniden Seç'
      : 'Alanı Seç'
    pickButtonBtn.textContent = REGISTERED_STATUSES.has(buttonState)
      ? 'Butonu Yeniden Seç'
      : 'Butonu Seç'

    pickInputBtn.disabled = !connectionOk || !isInputSupported || isPickStartInFlight
    pickButtonBtn.disabled = !connectionOk || !isButtonSupported || isPickStartInFlight
    if (autoDetectBtn) autoDetectBtn.disabled = !connectionOk || isPickStartInFlight
    if (learnNormalBtn) learnNormalBtn.disabled = !connectionOk || isPickStartInFlight

    const isPairSupported = isInputSupported && isButtonSupported
    if (guidedCard) guidedCard.hidden = !isPairSupported
    if (pickPairBtn) {
      pickPairBtn.textContent =
        REGISTERED_STATUSES.has(inputState) && REGISTERED_STATUSES.has(buttonState)
          ? 'Tam Kurulumu Yeniden Yap'
          : 'Tam Kurulumu Başlat'
      pickPairBtn.disabled = !connectionOk || !isPairSupported || isPickStartInFlight
    }

    if (progressPill) {
      const total = fields.length || 0
      const registered = fields.filter((f) => REGISTERED_STATUSES.has(site?.status?.[f])).length
      progressPill.textContent = `${registered}/${total} alan kayıtlı`
      progressPill.dataset.complete = total > 0 && registered === total ? 'true' : 'false'
    }
  }

  const renderActiveSession = (activeSession) => {
    if (!activeBanner || !activeText) return
    if (activeSession && activeSession.sessionId) {
      const mode =
        activeSession.mode === 'learning'
          ? 'learn'
          : activeSession.mode || activeSessionModes.get(activeSession.sessionId) || ''
      if (mode === 'learn') {
        activeText.textContent =
          'Öğrenme modu aktif: bu sekmede normal şekilde mesaj yazıp gönderin. Durdurmak için sayfadaki öğrenme rozetindeki Durdur’a basın.'
      } else if (mode === 'auto') {
        activeText.textContent =
          'Otomatik tespit açık: mesaj alanı ve gönder butonu sayfada aranıyor.'
      } else {
        const label =
          activeSession.field === 'pair'
            ? 'Tam kurulum (Giriş + Deneme yazımı + Gönder)'
            : activeSession.field === 'button'
              ? 'Gönderme butonu'
              : 'Mesaj giriş alanı'
        activeText.textContent = `Seçim modu aktif: ${label}. Sayfada adımları izleyin veya ESC ile iptal edin.`
      }
      activeBanner.hidden = false
    } else {
      activeBanner.hidden = true
    }
  }

  const renderOutcome = (lastOutcome, hostname, site) => {
    if (!lastOutcome || typeof lastOutcome !== 'object') return
    if (!hostname || !lastOutcome.hostname || lastOutcome.hostname !== hostname) return
    if (lastOutcome.state === 'cancelled') return

    const techParts = []
    if (typeof lastOutcome.selector === 'string' && lastOutcome.selector) {
      const fieldText =
        lastOutcome.field === 'pair'
          ? 'Tam kurulum'
          : lastOutcome.field === 'button'
            ? 'Gönderme butonu'
            : 'Mesaj giriş alanı'
      techParts.push(`${lastOutcome.hostname} · ${fieldText}: ${lastOutcome.selector}`)
    }
    if (typeof lastOutcome.reason === 'string' && lastOutcome.reason) {
      techParts.push(`Neden: ${lastOutcome.reason}`)
    }
    if (techParts.length > 0) setTechPreview(techParts.join('\n'))

    if (lastOutcome.state === 'saved') {
      const savedText =
        lastOutcome.field === 'pair'
          ? SELECTOR_TEXTS.savedPair
          : lastOutcome.field === 'button'
            ? SELECTOR_TEXTS.savedButton
            : SELECTOR_TEXTS.savedInput
      showFeedback(savedText, 'success')

      // Guide to the remaining unconfigured field if applicable (never auto-starts).
      if (lastOutcome.field === 'input' || lastOutcome.field === 'button') {
        const otherField = lastOutcome.field === 'button' ? 'input' : 'button'
        const fields = Array.isArray(site?.fields) ? site.fields : []
        const otherStatus = site?.status?.[otherField]
        if (
          fields.includes(otherField) &&
          (!otherStatus || otherStatus === 'missing' || otherStatus === 'needs_repick') &&
          nextStepCard &&
          nextStepText &&
          nextStepBtn
        ) {
          nextStepText.textContent =
            otherField === 'button'
              ? 'Mesaj giriş alanı kaydedildi. Şimdi gönderme butonunu seç.'
              : 'Gönderme butonu kaydedildi. Şimdi mesaj giriş alanını seç.'
          nextStepBtn.textContent =
            otherField === 'button' ? 'Gönderme butonunu seç' : 'Mesaj giriş alanını seç'
          nextStepBtn.dataset.field = otherField
          nextStepCard.hidden = false
        }
      }
    } else if (typeof lastOutcome.message === 'string' && lastOutcome.message) {
      showFeedback(lastOutcome.message, 'error')
    } else if (lastOutcome.state === 'save_failed') {
      showFeedback(SELECTOR_TEXTS.saveFailed, 'error')
    } else if (lastOutcome.state === 'internal_error') {
      showFeedback(SELECTOR_TEXTS.internalError, 'error')
    } else if (lastOutcome.state === 'timeout') {
      showFeedback(SELECTOR_TEXTS.timeout, 'error')
    } else if (lastOutcome.state === 'unpaired') {
      showFeedback(SELECTOR_TEXTS.unpaired, 'error')
    } else if (lastOutcome.state === 'revoked') {
      showFeedback(SELECTOR_TEXTS.revoked, 'error')
    } else if (lastOutcome.state === 'rejected') {
      showFeedback(SELECTOR_TEXTS.rejected, 'error')
    } else if (lastOutcome.state === 'failed' || lastOutcome.state === 'retryable') {
      showFeedback(
        lastOutcome.reason === 'timeout'
          ? SELECTOR_TEXTS.learnTimeout
          : SELECTOR_TEXTS.learnStopped,
        'error'
      )
    } else {
      showFeedback(SELECTOR_TEXTS.retry, 'error')
    }
  }

  const refresh = async () => {
    const revision = (refreshRevision += 1)
    setConnection(SELECTOR_TEXTS.checking, 'idle')
    const nextTab = await readActiveTab()
    if (revision !== refreshRevision) return
    tabId = nextTab ? nextTab.id : null
    currentOriginScheme = nextTab ? originSchemeOfTabUrl(nextTab.url) : 'https'
    const response =
      tabId === null ? null : await sendWorkerMessage({ type: 'selector_state', tabId })
    if (revision !== refreshRevision) return

    if (!response || response.success !== true) {
      currentConnection = 'unreachable'
      currentSite = null
      currentHost = null
      setConnection(SELECTOR_TEXTS.unreachable, 'error')
      if (siteContext) siteContext.hidden = true
      if (targetsWrap) targetsWrap.hidden = true
      renderActiveSession(null)
      hideNextStep()
      clearFeedback()
      setTechPreview('')
      showEmptyState('StudyNative kapalı', SELECTOR_TEXTS.emptyUnreachable, 'Yeniden Dene', () =>
        refresh()
      )
      return
    }

    const nextHost = typeof response.host === 'string' ? response.host : null
    if (currentHost !== nextHost) {
      clearFeedback()
      setTechPreview('')
      hideNextStep()
    }
    currentHost = nextHost
    isCurrentPermissionGranted = response.permission !== false
    currentSite = response.site || null
    currentConnection = response.connection || 'unreachable'

    if (currentConnection === 'ok') setConnection(SELECTOR_TEXTS.connected, 'ok')
    else if (currentConnection === 'unpaired') setConnection(SELECTOR_TEXTS.unpaired, 'warn')
    else if (currentConnection === 'revoked') setConnection(SELECTOR_TEXTS.revoked, 'error')
    else if (currentConnection === 'unsupported') setConnection(SELECTOR_TEXTS.unsupported, 'error')
    else setConnection(SELECTOR_TEXTS.unreachable, 'error')

    renderActiveSession(response.activeSession)

    const isSupported = response.supported !== 'none'
    const site = response.site

    if (site && !response.ambiguous && siteContext && siteLabel && hostLabel) {
      siteLabel.textContent = site.displayName
      hostLabel.textContent = nextHost || site.hostname || ''
      siteContext.hidden = false
    } else if (siteContext) {
      siteContext.hidden = true
    }

    // Determine empty/error states vs ready target cards
    hideNextStep()
    if (currentConnection === 'unpaired') {
      if (targetsWrap) targetsWrap.hidden = true
      showEmptyState('Eşleştirme gerekli', SELECTOR_TEXTS.emptyUnpaired, 'Eşleştirmeyi Aç', () => {
        setSettingsDrawerOpen(true)
        document.getElementById('pairing-code-input')?.focus()
      })
      return
    }

    if (currentConnection === 'revoked') {
      if (targetsWrap) targetsWrap.hidden = true
      showEmptyState('Profil kaldırıldı', SELECTOR_TEXTS.revoked, 'Eşleştirmeyi Aç', () => {
        setSettingsDrawerOpen(true)
        document.getElementById('pairing-code-input')?.focus()
      })
      return
    }

    if (currentConnection === 'unsupported' || !isSupported) {
      if (targetsWrap) targetsWrap.hidden = true
      showEmptyState('Sürüm desteklenmiyor', SELECTOR_TEXTS.emptyUnsupportedVersion, null, null)
      return
    }

    if (currentConnection !== 'ok') {
      if (targetsWrap) targetsWrap.hidden = true
      showEmptyState('StudyNative kapalı', SELECTOR_TEXTS.emptyUnreachable, 'Yeniden Dene', () =>
        refresh()
      )
      return
    }

    if (response.ambiguous) {
      if (targetsWrap) targetsWrap.hidden = true
      showEmptyState('Belirsiz site', SELECTOR_TEXTS.emptyAmbiguous, null, null)
      return
    }

    if (!site) {
      if (targetsWrap) targetsWrap.hidden = true
      showEmptyState('Desteklenmeyen site', SELECTOR_TEXTS.emptyUnsupportedSite, null, null)
      return
    }

    if (isCurrentPermissionGranted === false && currentHost) {
      if (targetsWrap) targetsWrap.hidden = true
      const hostSnapshot = currentHost
      const schemeSnapshot = currentOriginScheme
      showEmptyState('İzin gerekli', SELECTOR_TEXTS.emptyPermission, 'Site İzni Ver', async () => {
        if (isEmptyPermissionRequestInFlight) return
        isEmptyPermissionRequestInFlight = true
        if (emptyAction) emptyAction.disabled = true
        try {
          const granted = await chrome.permissions.request({
            origins: selectorPermissionOrigins(hostSnapshot, schemeSnapshot)
          })
          if (!granted) {
            showFeedback(SELECTOR_TEXTS.permissionDeclined, 'error')
            return
          }
          await refresh()
        } catch (error) {
          console.warn('[StudyNative Panel] Permission request failed:', errorMessage(error))
          showFeedback(SELECTOR_TEXTS.permissionDeclined, 'error')
        } finally {
          isEmptyPermissionRequestInFlight = false
          if (emptyAction) emptyAction.disabled = false
        }
      })
      return
    }

    hideEmptyState()
    if (targetsWrap) targetsWrap.hidden = false
    updateTargetCards(site, true)
    renderOutcome(response.lastOutcome, nextHost, site)
  }

  const startPick = async (field, auto = false, learn = false) => {
    if (isPickStartInFlight) return
    if (field !== 'input' && field !== 'button' && field !== 'pair') return

    const triggerButton = auto
      ? autoDetectBtn
      : learn
        ? learnNormalBtn
        : field === 'pair'
          ? pickPairBtn
          : field === 'button'
            ? pickButtonBtn
            : pickInputBtn
    const setBusy = (busy) => {
      if (!triggerButton) return
      triggerButton.classList.toggle('is-loading', busy)
      if (busy) triggerButton.setAttribute('aria-busy', 'true')
      else triggerButton.removeAttribute('aria-busy')
    }

    isPickStartInFlight = true
    setBusy(true)
    updateTargetCards(currentSite, currentConnection === 'ok')

    try {
      const activeTab = await readActiveTab()
      const activeId = activeTab ? activeTab.id : null
      if (activeId === null) {
        showFeedback(SELECTOR_TEXTS.unknownTab, 'error')
        return
      }
      const activeScheme = activeTab ? originSchemeOfTabUrl(activeTab.url) : 'https'
      const activeHost = activeTab ? hostnameOfTabUrl(activeTab.url) : null
      const hostBeforePick = currentHost
      // A pick started from a card of the previous tab must not silently run
      // on whatever supported site the user switched to. Refresh the panel to
      // the new tab and stop; the user can start the pick from its own card.
      // An unavailable tab URL (activeTab before the host grant) is unknown,
      // not a host mismatch.
      if (activeId !== tabId || (activeHost !== null && activeHost !== currentHost)) {
        await refresh()
        showFeedback(SELECTOR_TEXTS.tabChanged, 'info')
        return
      }
      currentOriginScheme = activeScheme

      if (isCurrentPermissionGranted === false && currentHost) {
        try {
          const granted = await chrome.permissions.request({
            origins: selectorPermissionOrigins(currentHost, currentOriginScheme)
          })
          if (!granted) {
            showFeedback(SELECTOR_TEXTS.permissionDeclined, 'error')
            return
          }
          isCurrentPermissionGranted = true
        } catch (error) {
          console.warn(
            '[StudyNative Panel] The picker permission could not be requested:',
            errorMessage(error)
          )
          showFeedback(SELECTOR_TEXTS.permissionDeclined, 'error')
          return
        }
      }

      clearFeedback()
      hideNextStep()
      const response = await sendWorkerMessage({
        type: learn ? 'selector_learn' : auto ? 'selector_autodiscover' : 'selector_start',
        tabId: activeId,
        field
      })
      if (response && response.success === true) {
        const isTabChanged = tabId !== activeId
        const isPageChanged =
          !isTabChanged &&
          ((activeHost !== null && currentHost !== activeHost) || currentHost !== hostBeforePick)
        if (isTabChanged || isPageChanged) {
          // The user moved to another tab or page while the worker answered.
          // The session belongs to the old tab, so do not announce it here.
          showFeedback(
            isTabChanged ? SELECTOR_TEXTS.tabChanged : SELECTOR_TEXTS.pageChanged,
            'info'
          )
          void refresh()
          return
        }
        showFeedback(
          learn
            ? SELECTOR_TEXTS.learnStarted
            : auto
              ? SELECTOR_TEXTS.autoStarted
              : field === 'pair'
                ? SELECTOR_TEXTS.startedPair
                : field === 'button'
                  ? SELECTOR_TEXTS.startedButton
                  : SELECTOR_TEXTS.startedInput,
          'info'
        )
        const mode = learn ? 'learn' : auto ? 'auto' : 'guided'
        rememberActiveSessionMode(response.sessionId, mode)
        renderActiveSession({ sessionId: response.sessionId, field, mode })
        return
      }

      const error = response && typeof response.error === 'string' ? response.error : ''
      if (error === 'unsupported_site') showFeedback(SELECTOR_TEXTS.emptyUnsupportedSite, 'error')
      else if (error === 'ambiguous_site') showFeedback(SELECTOR_TEXTS.emptyAmbiguous, 'error')
      else if (error === 'unsupported_tab') showFeedback(SELECTOR_TEXTS.unknownTab, 'error')
      else if (error === 'unsupported_field') showFeedback(SELECTOR_TEXTS.unknownField, 'error')
      else if (error === 'unpaired') showFeedback(SELECTOR_TEXTS.emptyUnpaired, 'error')
      else if (error === 'revoked' || error === 'profile_revoked')
        showFeedback(SELECTOR_TEXTS.revoked, 'error')
      else if (error === 'unsupported')
        showFeedback(SELECTOR_TEXTS.emptyUnsupportedVersion, 'error')
      else if (error === 'permission_missing') showFeedback(SELECTOR_TEXTS.emptyPermission, 'error')
      else if (error === 'unreachable') showFeedback(SELECTOR_TEXTS.retry, 'error')
      else if (error === 'target_changed') showFeedback(SELECTOR_TEXTS.pageChanged, 'error')
      else {
        showFeedback(SELECTOR_TEXTS.cannotInject, 'error')
        if (response && typeof response.detail === 'string' && response.detail) {
          setTechPreview(response.detail)
        }
      }
    } finally {
      setBusy(false)
      isPickStartInFlight = false
      updateTargetCards(currentSite, currentConnection === 'ok')
    }
  }

  pickPairBtn?.addEventListener('click', () => {
    void startPick('pair')
  })
  autoDetectBtn?.addEventListener('click', () => {
    void startPick('pair', true)
  })
  learnNormalBtn?.addEventListener('click', () => {
    void startPick('pair', false, true)
  })
  pickInputBtn.addEventListener('click', () => {
    void startPick('input')
  })
  pickButtonBtn.addEventListener('click', () => {
    void startPick('button')
  })
  nextStepBtn?.addEventListener('click', () => {
    const field = nextStepBtn.dataset.field
    if (field === 'input' || field === 'button') {
      void startPick(field)
    }
  })

  if (typeof document.addEventListener === 'function') {
    document.addEventListener('studynative:paired', () => {
      void refresh()
    })
    document.addEventListener('studynative:environment-changed', () => {
      clearFeedback()
      setTechPreview('')
      hideNextStep()
      void refresh()
    })
  }

  if (chrome.tabs && chrome.tabs.onActivated) {
    chrome.tabs.onActivated.addListener(() => {
      void refresh()
    })
  }
  if (chrome.tabs && chrome.tabs.onUpdated) {
    chrome.tabs.onUpdated.addListener((changedTabId, changeInfo) => {
      if (changeInfo.status !== 'complete' && !changeInfo.url) return
      if (tabId !== null && changedTabId !== tabId) return
      void refresh()
    })
  }
  if (chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((message) => {
      if (message && message.type === 'selector_outcome') void refresh()
    })
  }
  if (chrome.permissions) {
    if (chrome.permissions.onRemoved && chrome.permissions.onRemoved.addListener) {
      chrome.permissions.onRemoved.addListener(() => {
        void refresh()
      })
    }
    if (chrome.permissions.onAdded && chrome.permissions.onAdded.addListener) {
      chrome.permissions.onAdded.addListener(() => {
        void refresh()
      })
    }
  }
  const selectorStorageChanges = chrome.storage && chrome.storage.onChanged
  if (selectorStorageChanges && selectorStorageChanges.addListener) {
    selectorStorageChanges.addListener((changes, areaName) => {
      if (!changes || areaName !== 'local') return
      if (
        Object.prototype.hasOwnProperty.call(changes, 'profileRevoked') ||
        Object.prototype.hasOwnProperty.call(changes, 'profileRevokedDev') ||
        Object.prototype.hasOwnProperty.call(changes, 'targetEnvironment')
      ) {
        void refresh()
      }
    })
  }

  await refresh()
}
