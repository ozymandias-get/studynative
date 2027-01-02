/**
 * The profile, pairing and import controls of the side panel: the settings
 * drawer and navigation, the profile-name editor, the pairing-code form,
 * and the explicit session-import button.
 *
 * Loaded by `sidepanel.html` with a script tag before `sidepanel.js`, in the
 * same global scope: the site-list helpers (`renderSites`, `readTargets`,
 * `setStatus`, ...) and `errorMessage` stay declared in `sidepanel.js` and
 * are only called at runtime, after every script has been evaluated. This
 * file only adds declarations. The popup contract test evaluates the files
 * in the same order.
 */
function applyProfileLabel(name) {
  const label = document.getElementById('profile-label')
  if (label) label.textContent = `Bu Chrome profili: ${name}`
  document.title = `StudyNative — ${name}`
}

function setSettingsDrawerOpen(open) {
  const drawer = document.getElementById('settings-drawer')
  const toggle = document.getElementById('settings-toggle')
  if (!drawer || !toggle) return
  drawer.hidden = !open
  toggle.setAttribute('aria-expanded', open ? 'true' : 'false')
}

function initNavigation() {
  const tabSelector = document.getElementById('tab-selector')
  const tabSessions = document.getElementById('tab-sessions')
  const panelSelector = document.getElementById('panel-selector')
  const panelSessions = document.getElementById('panel-sessions')
  const toggle = document.getElementById('settings-toggle')
  const drawer = document.getElementById('settings-drawer')

  if (toggle && drawer && !toggle.dataset.initialized) {
    toggle.dataset.initialized = 'true'
    toggle.addEventListener('click', () => {
      setSettingsDrawerOpen(drawer.hidden)
    })
  }

  if (!tabSelector || !tabSessions || !panelSelector || !panelSessions) return
  if (tabSelector.dataset.initialized) return
  tabSelector.dataset.initialized = 'true'

  const activate = (which) => {
    const isSelector = which === 'selector'
    tabSelector.setAttribute('aria-selected', isSelector ? 'true' : 'false')
    tabSessions.setAttribute('aria-selected', isSelector ? 'false' : 'true')
    tabSelector.tabIndex = isSelector ? 0 : -1
    tabSessions.tabIndex = isSelector ? -1 : 0
    panelSelector.hidden = !isSelector
    panelSessions.hidden = isSelector
  }

  tabSelector.addEventListener('click', () => activate('selector'))
  tabSessions.addEventListener('click', () => activate('sessions'))

  const handleKey = (event) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault()
      const next = event.currentTarget === tabSelector ? 'sessions' : 'selector'
      activate(next)
      ;(next === 'selector' ? tabSelector : tabSessions).focus()
    } else if (event.key === 'Home') {
      event.preventDefault()
      activate('selector')
      tabSelector.focus()
    } else if (event.key === 'End') {
      event.preventDefault()
      activate('sessions')
      tabSessions.focus()
    }
  }
  tabSelector.addEventListener('keydown', handleKey)
  tabSessions.addEventListener('keydown', handleKey)
  activate('selector')
}

function applyEnvironmentIndicator(env) {
  const normalized = env === 'dev' ? 'dev' : 'prod'
  const badge = document.getElementById('env-badge')
  const prodBtn = document.getElementById('env-prod-btn')
  const devBtn = document.getElementById('env-dev-btn')
  if (badge) badge.hidden = normalized !== 'dev'
  if (prodBtn) prodBtn.setAttribute('aria-pressed', normalized === 'prod' ? 'true' : 'false')
  if (devBtn) devBtn.setAttribute('aria-pressed', normalized === 'dev' ? 'true' : 'false')
}

async function initEnvironmentControls() {
  const prodBtn = document.getElementById('env-prod-btn')
  const devBtn = document.getElementById('env-dev-btn')
  const feedback = document.getElementById('env-feedback')
  const initialEnv = await readTargetEnvironment()
  applyEnvironmentIndicator(initialEnv)
  if (!prodBtn || !devBtn || prodBtn.dataset.initialized) return
  prodBtn.dataset.initialized = 'true'

  let activeEnv = initialEnv
  let isSwitching = false

  const showFeedback = (text, isSuccess) => {
    if (!feedback) return
    feedback.textContent = text
    feedback.dataset.state = isSuccess ? 'success' : 'error'
  }

  const selectEnvironment = (nextEnv) => {
    if (isSwitching || nextEnv === activeEnv) return
    isSwitching = true
    prodBtn.disabled = true
    devBtn.disabled = true
    showFeedback(
      nextEnv === 'dev' ? 'Dev uygulamasına geçiliyor...' : 'Kurulu uygulamaya geçiliyor...',
      true
    )
    new Promise((resolve) => {
      chrome.runtime.sendMessage(
        { type: 'set_target_environment', environment: nextEnv },
        (response) => {
          resolve(chrome.runtime.lastError ? { success: false } : response)
        }
      )
    })
      .then(async (response) => {
        isSwitching = false
        prodBtn.disabled = false
        devBtn.disabled = false
        if (response && response.success) {
          activeEnv = response.environment === 'dev' ? 'dev' : 'prod'
          applyEnvironmentIndicator(activeEnv)
          showFeedback(
            activeEnv === 'dev'
              ? 'Dev uygulaması (52010–52020) hedefleniyor.'
              : 'Kurulu StudyNative uygulaması (51999–52009) hedefleniyor.',
            true
          )
          if (typeof document.dispatchEvent === 'function') {
            try {
              document.dispatchEvent(
                new CustomEvent('studynative:environment-changed', {
                  detail: {
                    environment: activeEnv,
                    paired: response.paired === true,
                    revoked: response.revoked === true
                  }
                })
              )
            } catch {
              // Ignore in restricted contexts.
            }
          }
          await renderSites()
          return
        }
        showFeedback('Hedef uygulama değiştirilemedi.', false)
      })
      .catch((error) => {
        isSwitching = false
        prodBtn.disabled = false
        devBtn.disabled = false
        console.warn('[StudyNative Panel] Target environment switch failed:', errorMessage(error))
        showFeedback('Hedef uygulama değiştirilemedi.', false)
      })
  }

  prodBtn.addEventListener('click', () => selectEnvironment('prod'))
  devBtn.addEventListener('click', () => selectEnvironment('dev'))

  if (typeof document.addEventListener === 'function') {
    document.addEventListener('studynative:paired', (event) => {
      const env = event?.detail?.environment
      if (env === 'dev' || env === 'prod') {
        activeEnv = env
        applyEnvironmentIndicator(env)
      }
    })
  }
}

async function initProfileControls() {
  const input = document.getElementById('profile-name-input')
  const button = document.getElementById('profile-name-btn')
  const state = document.getElementById('profile-state')
  const feedback = document.getElementById('profile-feedback')
  const revokedBanner = document.getElementById('profile-revoked')
  const syncButton = document.getElementById('sync-btn')
  const autoCheckbox = document.getElementById('auto-sync')
  if (!input || !button || button.dataset.initialized) return
  button.dataset.initialized = 'true'

  const readStoredName = async () => {
    try {
      const stored = await chrome.storage.local.get(['profileName'])
      return normalizeProfileName(stored.profileName) || DEFAULT_PROFILE_NAME
    } catch {
      return DEFAULT_PROFILE_NAME
    }
  }
  const readRevoked = async () => {
    try {
      const stored = await chrome.storage.local.get([
        'targetEnvironment',
        'profileRevoked',
        'profileRevokedDev'
      ])
      const key = stored?.targetEnvironment === 'dev' ? 'profileRevokedDev' : 'profileRevoked'
      return stored?.[key] === true
    } catch {
      return false
    }
  }

  let storedName = await readStoredName()
  let hasStoredName = storedName !== DEFAULT_PROFILE_NAME
  let isRevoked = false
  let isSavingName = false
  input.value = storedName
  applyProfileLabel(storedName)
  if (state) {
    state.textContent = hasStoredName ? 'Kaydedildi' : 'Kaydedilmedi'
    state.dataset.saved = hasStoredName ? 'true' : 'false'
  }

  const applyRevokedState = (revoked) => {
    isRevoked = revoked === true
    if (revokedBanner) revokedBanner.hidden = !isRevoked
    if (syncButton) syncButton.disabled = isRevoked
    if (autoCheckbox) autoCheckbox.disabled = isRevoked
    if (input) input.disabled = isRevoked
    if (button) button.disabled = isRevoked || isSavingName
    if (state) {
      if (isRevoked) {
        state.textContent = "StudyNative'den kaldırıldı"
        state.dataset.saved = 'false'
      } else {
        state.textContent = hasStoredName ? 'Kaydedildi' : 'Kaydedilmedi'
        state.dataset.saved = hasStoredName ? 'true' : 'false'
      }
    }
  }
  applyRevokedState(await readRevoked())

  const showFeedback = (text, isSuccess) => {
    if (!feedback) return
    feedback.textContent = text
    feedback.dataset.state = isSuccess ? 'success' : 'error'
  }

  const save = () => {
    // An empty field is a real choice: it clears the custom name and the app
    // falls back to the automatic numbered name.
    const name = normalizeProfileName(input.value)
    if (button.disabled || isSavingName || isRevoked) return
    isSavingName = true
    button.disabled = true
    new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: 'set_profile_name', name }, (response) => {
        resolve(chrome.runtime.lastError ? { success: false } : response)
      })
    })
      .then(async (response) => {
        isSavingName = false
        button.disabled = isRevoked
        if (response && response.success) {
          storedName = normalizeProfileName(response.profileName) || (await readStoredName())
          hasStoredName = storedName !== DEFAULT_PROFILE_NAME
          input.value = storedName
          applyProfileLabel(storedName)
          if (isRevoked) {
            applyRevokedState(true)
          } else if (state) {
            state.textContent = hasStoredName ? 'Kaydedildi' : 'Kaydedilmedi'
            state.dataset.saved = hasStoredName ? 'true' : 'false'
          }
          showFeedback('Profil adı kaydedildi.', true)
          return
        }
        if (response && response.error === 'profile_revoked') {
          await applyRevokedState(true)
          showFeedback(
            "Bu profil StudyNative'den kaldırıldı. Yeniden kullanmak için eşleştirin.",
            false
          )
          return
        }
        if (response && response.error === 'bridge_unreachable') {
          showFeedback('StudyNative açık değil. Profil adı uygulama üzerinden kaydedilir.', false)
          return
        }
        if (response && response.error === 'unauthorized') {
          showFeedback('Eşleştirme kodu StudyNative tarafından kabul edilmedi.', false)
          return
        }
        applyProfileLabel(storedName)
        if (state && !isRevoked) {
          state.textContent = hasStoredName ? 'Kaydedildi' : 'Kaydedilmedi'
          state.dataset.saved = hasStoredName ? 'true' : 'false'
        }
        showFeedback('Profil adı kaydedilemedi.', false)
      })
      .catch((error) => {
        isSavingName = false
        button.disabled = isRevoked
        applyProfileLabel(storedName)
        console.warn(
          '[StudyNative Panel] The profile name could not be saved:',
          errorMessage(error)
        )
        showFeedback('Profil adı kaydedilemedi.', false)
      })
  }

  button.addEventListener('click', save)
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      save()
    }
  })

  // A successful pair clears the revoked state in the worker; the open panel
  // has to reflect that without a reload.
  document.addEventListener('studynative:paired', () => {
    void (async () => {
      const revoked = await readRevoked()
      storedName = await readStoredName()
      storedName = storedName || DEFAULT_PROFILE_NAME
      hasStoredName = storedName !== DEFAULT_PROFILE_NAME
      input.value = storedName
      applyProfileLabel(storedName)
      applyRevokedState(revoked)
      // Pairing feedback belongs to the pairing form; overwriting the profile
      // feedback here hid real warnings such as settingsSaved:false or
      // notSelected with a misleading success message.
    })()
  })
  document.addEventListener('studynative:environment-changed', (event) => {
    const revoked = event?.detail?.revoked === true
    applyRevokedState(revoked)
  })

  const onStorageChanged = chrome.storage && chrome.storage.onChanged
  if (onStorageChanged && typeof onStorageChanged.addListener === 'function') {
    onStorageChanged.addListener((changes, areaName) => {
      if (!changes || areaName !== 'local') return
      const has = (key) => Object.prototype.hasOwnProperty.call(changes, key)
      if (has('profileRevoked') || has('profileRevokedDev') || has('targetEnvironment')) {
        void (async () => {
          applyRevokedState(await readRevoked())
        })()
      }
      if (has('profileName')) {
        const nextName =
          normalizeProfileName(changes.profileName && changes.profileName.newValue) ||
          DEFAULT_PROFILE_NAME
        storedName = nextName
        hasStoredName = storedName !== DEFAULT_PROFILE_NAME
        input.value = storedName
        applyProfileLabel(storedName)
        if (state && !isRevoked) {
          state.textContent = hasStoredName ? 'Kaydedildi' : 'Kaydedilmedi'
          state.dataset.saved = hasStoredName ? 'true' : 'false'
        }
      }
    })
  }
}

async function initPairingControls() {
  const input = document.getElementById('pairing-code-input')
  const button = document.getElementById('pair-btn')
  const state = document.getElementById('pair-state')
  const feedback = document.getElementById('pair-feedback')
  const settingsToggle = document.getElementById('settings-toggle')
  if (!input || !button || button.dataset.initialized) return
  button.dataset.initialized = 'true'

  const applyPairingStatus = (paired, isRejected) => {
    const needsPair = !paired || isRejected
    if (state) {
      state.textContent = paired && !isRejected ? 'Eşleştirildi' : 'Eşleştirilmedi'
      state.dataset.paired = paired && !isRejected ? 'true' : 'false'
    }
    if (settingsToggle) {
      settingsToggle.dataset.attention = needsPair ? 'true' : 'false'
    }
    return needsPair
  }

  const existing = await readPairingCode()
  const rejected = await readPairingRejected()
  const needsPairing = applyPairingStatus(Boolean(existing), rejected)
  if (needsPairing) {
    setSettingsDrawerOpen(true)
  }

  if (typeof document.addEventListener === 'function') {
    document.addEventListener('studynative:environment-changed', (event) => {
      const paired = event?.detail?.paired === true
      applyPairingStatus(paired, false)
      if (feedback) feedback.textContent = ''
      input.value = ''
    })
  }

  const showFeedback = (text, isSuccess) => {
    if (!feedback) return
    feedback.textContent = text
    feedback.dataset.state = isSuccess ? 'success' : 'error'
  }

  const showRejectedPairingFeedback = () => {
    showFeedback(
      'StudyNative bu eklentinin eşleştirme kodunu kabul etmiyor. Uygulamadaki yeni kodu yapıştırın.',
      false
    )
  }

  if (rejected) {
    showRejectedPairingFeedback()
  }

  const refreshStoredPairingStatus = async (showRejectedNow) => {
    const [existingCode, rejectedNow] = await Promise.all([
      readPairingCode(),
      readPairingRejected()
    ])
    applyPairingStatus(Boolean(existingCode), rejectedNow)
    if (rejectedNow && showRejectedNow) showRejectedPairingFeedback()
  }

  const onPairingStorageChanged = chrome.storage && chrome.storage.onChanged
  if (onPairingStorageChanged && typeof onPairingStorageChanged.addListener === 'function') {
    onPairingStorageChanged.addListener((changes, areaName) => {
      if (!changes) return
      const has = (key) => Object.prototype.hasOwnProperty.call(changes, key)
      const pairingInvalidChanged =
        has('pairingInvalid') && (areaName === 'session' || areaName === 'local')
      const pairingChanged =
        areaName === 'local' &&
        (has('bridgeSecret') || has('bridgeSecretDev') || has('targetEnvironment'))
      if (!pairingInvalidChanged && !pairingChanged) return
      const becameRejected =
        pairingInvalidChanged && changes.pairingInvalid && changes.pairingInvalid.newValue === true
      void refreshStoredPairingStatus(becameRejected)
    })
  }

  const submitPairing = () => {
    if (button.disabled) return
    const code = typeof input.value === 'string' ? input.value.trim().toLowerCase() : ''
    if (!isPairingCode(code)) {
      showFeedback('Kod 64 karakterlik olmalı. Kodu uygulamadan kopyalayın.', false)
      return
    }
    button.disabled = true
    showFeedback('Eşleştiriliyor...', true)
    new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: 'pair', secret: code }, (response) => {
        resolve(chrome.runtime.lastError ? { success: false } : response)
      })
    })
      .then((response) => {
        button.disabled = false
        if (response && response.success) {
          if (state) {
            state.textContent = 'Eşleştirildi'
            state.dataset.paired = 'true'
          }
          if (settingsToggle) {
            settingsToggle.dataset.attention = 'false'
          }
          if (typeof document.dispatchEvent === 'function') {
            try {
              document.dispatchEvent(
                new CustomEvent('studynative:paired', {
                  detail: {
                    environment: response.environment,
                    switchedEnvironment: response.switchedEnvironment === true
                  }
                })
              )
            } catch {
              // Ignore in restricted contexts.
            }
          }
          if (response.settingsSaved === false) {
            showFeedback(
              'Eşleştirildi ancak kod kalıcı olarak kaydedilemedi. Tarayıcı yeniden başlarsa yeniden eşleştirin.',
              false
            )
          } else if (response.result === 'revoked') {
            showFeedback(
              'Bu Chrome profili StudyNative’den kaldırıldı. Yeniden kullanmak için eşleştirme kodunu güncelleyin.',
              false
            )
          } else if (response.notSelected) {
            showFeedback(
              'Eşleştirildi. Bu Chrome profili StudyNative’de seçili değil; Ayarlar → AI Platformları → Oturum panelinden bu profili seçin.',
              false
            )
          } else if (response.result === 'refused') {
            showFeedback(
              'Eşleştirildi, ancak oturumlar şu an aktarılamadı. Site oturumları ekranındaki durumu kontrol edin.',
              false
            )
          } else if (response.result === 'partial') {
            showFeedback(
              'Eşleştirildi. Bazı oturumlar aktarıldı; bazı sitelerde Chrome oturumu yok ya da izin eksik.',
              false
            )
          } else if (response.result === 'storage_incomplete') {
            showFeedback(
              'Eşleştirildi. Çerezler aktarıldı ancak oturum verisi doğrulanamadı; StudyNative’deki site satırını kontrol edin.',
              false
            )
          } else if (response.result === 'no_cookies') {
            showFeedback('Eşleştirildi. Chrome’da bu siteler için oturum bulunamadı.', true)
          } else if (response.result === 'permission_missing') {
            showFeedback('Eşleştirildi, ancak bazı siteler için izin eksik.', false)
          } else {
            showFeedback(
              'Eşleştirildi. Aktarım tamamlandı; giriş durumu StudyNative’de görünür.',
              true
            )
            setSettingsDrawerOpen(false)
          }
          void renderSites()
        } else if (response && response.error === 'invalid_code') {
          showFeedback(
            'Kod kabul edilmedi. Uygulamadaki güncel kodu kopyaladığınızdan emin olun.',
            false
          )
        } else if (response && response.error === 'bridge_unreachable') {
          showFeedback('StudyNative’e ulaşılamadı. Uygulamanın açık olduğunu kontrol edin.', false)
        } else {
          showFeedback('Eşleştirilemedi.', false)
        }
      })
      .catch((error) => {
        button.disabled = false
        console.warn('[StudyNative Panel] The pairing failed:', errorMessage(error))
        showFeedback('Eşleştirilemedi.', false)
      })
  }

  button.addEventListener('click', submitPairing)
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      submitPairing()
    }
  })
}

async function initImportControls() {
  const syncBtn = document.getElementById('sync-btn')
  const feedback = document.getElementById('sync-feedback')
  const auto = document.getElementById('auto-sync')
  const siteSelect = document.getElementById('site-select')
  if (!syncBtn || syncBtn.dataset.initialized) return
  syncBtn.dataset.initialized = 'true'
  const area = chrome.storage?.local
  let stored = {}
  if (area) {
    try {
      stored = await area.get(['autoSync'])
    } catch (error) {
      console.warn(
        '[StudyNative Panel] The automatic sync preference could not be read:',
        errorMessage(error)
      )
    }
  }
  let isSavedAutoSyncEnabled = stored?.autoSync !== false
  if (auto) auto.checked = isSavedAutoSyncEnabled
  const defaultSiteOptionLabel =
    (siteSelect?.querySelector?.('option[value=""]')?.textContent || '').trim() ||
    'Etkin tüm siteler'
  const populateSiteSelect = async () => {
    if (!siteSelect) return
    const targets = await readTargets()
    const previousValue = siteSelect.value
    const options = []
    const allOption = document.createElement('option')
    allOption.value = ''
    allOption.textContent = defaultSiteOptionLabel
    options.push(allOption)
    for (const target of targets || []) {
      const siteId = typeof target?.siteId === 'string' ? target.siteId.trim() : ''
      if (!siteId) continue
      const option = document.createElement('option')
      option.value = siteId
      option.textContent = titleOf({ ...target, siteId, hosts: hostsOf(target) })
      options.push(option)
    }
    siteSelect.replaceChildren(...options)
    if (previousValue && options.some((option) => option.value === previousValue)) {
      siteSelect.value = previousValue
    } else {
      siteSelect.value = ''
    }
  }
  await populateSiteSelect()
  const showFeedback = (text, isSuccess) => {
    if (!feedback) return
    feedback.textContent = text
    feedback.dataset.state = isSuccess ? 'success' : 'error'
  }
  const clearFeedback = () => {
    if (!feedback) return
    feedback.textContent = ''
    delete feedback.dataset.state
  }
  if (typeof document.addEventListener === 'function') {
    document.addEventListener('studynative:paired', () => {
      void populateSiteSelect()
    })
    document.addEventListener('studynative:targets-changed', () => {
      void populateSiteSelect()
    })
    document.addEventListener('studynative:environment-changed', () => {
      clearFeedback()
      void populateSiteSelect()
    })
  }
  let isAutoSyncPending = false
  const applyAutoSync = (value) => {
    isSavedAutoSyncEnabled = value
    if (auto) auto.checked = value
  }

  auto?.addEventListener('change', () => {
    if (!auto || isAutoSyncPending) return
    const next = auto.checked
    isAutoSyncPending = true
    auto.disabled = true
    const settle = () => {
      isAutoSyncPending = false
      auto.disabled = false
    }
    try {
      chrome.runtime.sendMessage({ type: 'set_auto_sync', enabled: next }, (response) => {
        const error = chrome.runtime.lastError
        settle()
        if (error || response?.settingsSaved !== true) {
          auto.checked = isSavedAutoSyncEnabled
          showFeedback('Eşitleme ayarı kaydedilemedi.', false)
          return
        }
        applyAutoSync(next)
        if (!response.success) {
          showFeedback('Eşitleme ayarı kaydedildi ancak aktarım tamamlanamadı.', false)
        } else {
          clearFeedback()
        }
      })
    } catch (error) {
      settle()
      auto.checked = isSavedAutoSyncEnabled
      console.warn('[StudyNative Panel] The automatic sync setting failed:', errorMessage(error))
      showFeedback('Eşitleme ayarı kaydedilemedi.', false)
    }
  })

  syncBtn?.addEventListener('click', () => {
    if (syncBtn.disabled) return
    syncBtn.disabled = true
    showFeedback('Site oturumları aktarılıyor...', true)
    const handleResponse = (response) => {
      const error = chrome.runtime.lastError
      syncBtn.disabled = false
      if (auto && !error && typeof response?.autoSync === 'boolean') {
        applyAutoSync(response.autoSync)
      }
      if (!error && response?.result === 'not_selected') {
        showFeedback(
          'Bu Chrome profili StudyNative’de seçili değil. StudyNative → Ayarlar → AI Platformları → Oturum panelinden bu profili seçin, sonra burada yeniden Aktar’a basın.',
          false
        )
      } else if (!error && response?.result === 'revoked') {
        showFeedback(
          'Bu Chrome profili StudyNative’den kaldırıldı. Yeniden kullanmak için eşleştirin.',
          false
        )
      } else if (!error && response?.result === 'unauthorized') {
        showFeedback(
          'Eşleştirme kodu StudyNative tarafından kabul edilmedi. Panelden yeniden eşleştirin.',
          false
        )
      } else if (!error && response?.result === 'no_cookies') {
        showFeedback(
          'Aktarım için Chrome’da oturum çerezi bulunamadı. Sitede oturum açık mı kontrol edin.',
          false
        )
      } else if (!error && response?.result === 'permission_missing') {
        showFeedback('Bu siteler için izin eksik. Aşağıdaki site listesinden izin verin.', false)
      } else if (!error && response?.result === 'partial') {
        showFeedback(
          'Bazı oturumlar aktarıldı; bazı sitelerde Chrome oturumu yok ya da izin eksik.',
          false
        )
      } else if (!error && response?.result === 'storage_incomplete') {
        showFeedback(
          'Çerezler aktarıldı ancak oturum verisi doğrulanamadı. StudyNative’deki site satırındaki durumu kontrol edin.',
          false
        )
      } else if (!error && response?.success) {
        showFeedback(
          'Aktarım tamamlandı. Giriş durumu StudyNative’deki site satırında görünür.',
          true
        )
      } else {
        showFeedback(
          'Aktarım tamamlanamadı. StudyNative açık olmalı; site izinini ve Chrome oturumunu kontrol edin.',
          false
        )
      }
    }
    try {
      chrome.runtime.sendMessage(
        { type: 'sync_now', targetId: siteSelect?.value || undefined },
        handleResponse
      )
    } catch (error) {
      syncBtn.disabled = false
      console.warn('[StudyNative Panel] The session transfer failed:', errorMessage(error))
      showFeedback(
        'Aktarım tamamlanamadı. StudyNative açık olmalı; site izinini ve Chrome oturumunu kontrol edin.',
        false
      )
    }
  })
}
