import { readFileSync } from 'node:fs'

import { describe, expect, it, vi } from 'vitest'

import { createSidePanelStorage, loadSidePanel } from './sidePanelVmHarness'

const html = readFileSync('extensions/studynative-session-extension/sidepanel.html', 'utf8')

interface PopupOptions {
  /** The answer of the worker to a message. */
  response?:
    Record<string, unknown> | ((message: Record<string, unknown>) => Record<string, unknown>)
  lastError?: { message: string }
  stored?: Record<string, unknown>
  /** Holds every response until `resolvePending` is called. */
  deferred?: boolean
  /** Makes `chrome.runtime.sendMessage` throw synchronously. */
  sendThrows?: boolean
  /** Overrides whether the host permission currently counts as granted. */
  permissionsGranted?: () => boolean
}

async function popup(options: PopupOptions = {}) {
  const { stored, area } = createSidePanelStorage({
    autoSync: true,
    profileName: 'Old Chrome',
    knownTargets: [{ siteId: 'claude', cookieDomains: ['.claude.ai'] }],
    ...options.stored
  })
  const pending: Array<() => void> = []
  const storageChangeListeners: Array<
    (changes: Record<string, unknown>, areaName: string) => void
  > = []
  const permissionRemovedListeners: Array<() => void> = []
  const sendMessage = vi.fn(
    (message: Record<string, unknown>, callback: (value: unknown) => void) => {
      if (options.sendThrows) throw new Error('extension context invalidated')
      const respond = () => {
        const response =
          typeof options.response === 'function'
            ? options.response(message)
            : (options.response ?? {})
        callback(response)
      }
      if (options.deferred) pending.push(respond)
      else respond()
    }
  )
  await loadSidePanel({
    html,
    chrome: {
      storage: {
        local: area,
        session: area,
        onChanged: {
          addListener: (fn: (changes: Record<string, unknown>, areaName: string) => void) => {
            storageChangeListeners.push(fn)
          }
        }
      },
      runtime: { sendMessage, lastError: options.lastError },
      permissions: {
        contains: async () => (options.permissionsGranted ? options.permissionsGranted() : true),
        onRemoved: { addListener: (fn: () => void) => permissionRemovedListeners.push(fn) },
        onAdded: { addListener: () => {} }
      }
    },
    waitForReady: async () => {
      await vi.waitFor(() =>
        expect(document.getElementById('status')?.textContent).toContain('izin verilmiş')
      )
    }
  })
  return {
    sendMessage,
    stored,
    permissionRemovedListeners,
    resolvePending: () => {
      const responses = pending.splice(0, pending.length)
      for (const respond of responses) respond()
    },
    emitStorageChange: (
      changes: Record<string, unknown>,
      areaName: 'local' | 'session' = 'local'
    ) => {
      for (const fn of storageChangeListeners) fn(changes, areaName)
    }
  }
}

function autoCheckbox(): HTMLInputElement {
  return document.getElementById('auto-sync') as HTMLInputElement
}

function autoSyncMessages(sendMessage: ReturnType<typeof vi.fn>) {
  return sendMessage.mock.calls.filter(
    ([message]) => (message as Record<string, unknown>).type === 'set_auto_sync'
  )
}

describe('extension popup import feedback', () => {
  it('selects a destination without importing, then imports the chosen site once', async () => {
    const { sendMessage } = await popup({ response: { success: true, autoSync: false } })
    expect(sendMessage).not.toHaveBeenCalled()
    const site = document.getElementById('site-select') as HTMLSelectElement
    site.value = 'claude'
    document.getElementById('sync-btn')!.click()
    expect(sendMessage).toHaveBeenCalledExactlyOnceWith(
      { type: 'sync_now', targetId: 'claude' },
      expect.any(Function)
    )
    expect(document.getElementById('sync-feedback')?.textContent).toContain('Aktarım tamamlandı')
  })

  it('does not switch the automatic preference off after a manual transfer', async () => {
    // "Sync now" is a one-off transfer, not a setting: the popup shows the
    // preference the worker still holds after the transfer.
    const { sendMessage } = await popup({ response: { success: true, autoSync: true } })
    expect(autoCheckbox().checked).toBe(true)

    document.getElementById('sync-btn')!.click()

    expect(sendMessage).toHaveBeenCalledTimes(1)
    expect(autoCheckbox().checked).toBe(true)
  })

  it('does not stop the automatic mirror when the manual transfer failed', async () => {
    const { sendMessage } = await popup({ response: { success: false, autoSync: true } })

    document.getElementById('sync-btn')!.click()

    expect(sendMessage).toHaveBeenCalledTimes(1)
    expect(autoCheckbox().checked).toBe(true)
  })

  it('reports a browser with no session instead of a failed transfer', async () => {
    await popup({ response: { success: false, result: 'no_cookies', autoSync: true } })

    document.getElementById('sync-btn')!.click()

    expect(document.getElementById('sync-feedback')?.textContent).toContain('oturum çerezi')
    expect(document.getElementById('sync-feedback')?.textContent).not.toContain(
      'Aktarım tamamlanamadı'
    )
  })

  it('does not call a transfer with an empty site a full success', async () => {
    await popup({ response: { success: false, result: 'partial', autoSync: true } })

    document.getElementById('sync-btn')!.click()

    expect(document.getElementById('sync-feedback')?.textContent).toContain(
      'Bazı oturumlar aktarıldı'
    )
    expect(document.getElementById('sync-feedback')?.textContent).not.toContain(
      'Aktarım tamamlandı. Giriş durumu'
    )
  })

  it('does not call a cookie transfer with unconfirmed storage a full success', async () => {
    await popup({ response: { success: false, result: 'storage_incomplete', autoSync: true } })

    document.getElementById('sync-btn')!.click()

    expect(document.getElementById('sync-feedback')?.textContent).toContain(
      'oturum verisi doğrulanamadı'
    )
    expect(document.getElementById('sync-feedback')?.textContent).not.toContain(
      'Aktarım tamamlandı'
    )
  })

  it('reports a partially transferred pairing as a partial success', async () => {
    await popup({
      response: (message) =>
        message.type === 'pair'
          ? { success: true, result: 'partial', settingsSaved: true }
          : { success: false }
    })

    const input = document.getElementById('pairing-code-input') as HTMLInputElement
    input.value = 'a'.repeat(64)
    document.getElementById('pair-btn')!.click()

    await vi.waitFor(() =>
      expect(document.getElementById('pair-feedback')?.textContent).toContain(
        'Bazı oturumlar aktarıldı'
      )
    )
    expect(document.getElementById('pair-feedback')?.textContent).toContain('Eşleştirildi')
  })

  it.each([undefined, { message: 'Receiving end does not exist' }])(
    'never reports a failed request as successful (%s)',
    async (lastError) => {
      await popup({ response: { success: false }, lastError })
      document.getElementById('sync-btn')!.click()
      expect(document.getElementById('sync-feedback')?.textContent).toContain(
        'Aktarım tamamlanamadı'
      )
      expect((document.getElementById('sync-btn') as HTMLButtonElement).disabled).toBe(false)
    }
  )

  it('does not turn off the displayed automatic setting when the worker is unreachable', async () => {
    await popup({
      response: { success: false },
      lastError: { message: 'Receiving end does not exist' }
    })
    const auto = autoCheckbox()
    expect(auto.checked).toBe(true)
    document.getElementById('sync-btn')!.click()
    expect(auto.checked).toBe(true)
  })
})

describe('the automatic sync switch', () => {
  it('saves the new value and keeps the checkbox on it', async () => {
    const { sendMessage, stored } = await popup({
      response: { success: true, settingsSaved: true }
    })
    const auto = autoCheckbox()
    auto.checked = false
    auto.dispatchEvent(new Event('change'))

    await vi.waitFor(() => expect(stored.autoSync).toBeDefined())
    expect(autoSyncMessages(sendMessage)).toEqual([
      [{ type: 'set_auto_sync', enabled: false }, expect.any(Function)]
    ])
    expect(auto.checked).toBe(false)
  })

  it('returns the checkbox to the stored value when its write fails', async () => {
    const { stored } = await popup({
      response: { success: false, settingsSaved: false }
    })
    const auto = autoCheckbox()
    expect(auto.checked).toBe(true)

    auto.checked = false
    auto.dispatchEvent(new Event('change'))

    // The checkbox may not show an off state that the worker never stored.
    expect(auto.checked).toBe(true)
    expect(stored.autoSync).toBe(true)
    expect(document.getElementById('sync-feedback')?.textContent).toContain('kaydedilemedi')
  })

  it('keeps a saved preference when only the transfer it triggered failed', async () => {
    const { stored } = await popup({
      response: { success: false, settingsSaved: true }
    })
    const auto = autoCheckbox()
    auto.checked = false
    auto.dispatchEvent(new Event('change'))

    expect(auto.checked).toBe(false)
    expect(stored.autoSync).toBe(true)
    expect(document.getElementById('sync-feedback')?.textContent).toContain(
      'ayarı kaydedildi ancak'
    )
  })

  it('sends one request for a switch clicked twice before the answer', async () => {
    const { sendMessage, resolvePending } = await popup({
      response: { success: true, settingsSaved: true },
      deferred: true
    })
    const auto = autoCheckbox()

    auto.checked = false
    auto.dispatchEvent(new Event('change'))
    // The second click happens while the first write is still on its way.
    auto.checked = true
    auto.dispatchEvent(new Event('change'))

    expect(autoSyncMessages(sendMessage)).toHaveLength(1)
    resolvePending()
    await vi.waitFor(() => expect(auto.disabled).toBe(false))
    expect(auto.checked).toBe(false)
  })
})

describe('the profile name form', () => {
  it('shows a removed profile and disables the manual transfer and rename controls', async () => {
    await popup({ stored: { profileRevoked: true } })

    const banner = document.getElementById('profile-revoked') as HTMLElement
    expect(banner.hidden).toBe(false)
    expect(banner.textContent).toContain('StudyNative')
    expect((document.getElementById('sync-btn') as HTMLButtonElement).disabled).toBe(true)
    expect((document.getElementById('profile-name-input') as HTMLInputElement).disabled).toBe(true)
    expect((document.getElementById('profile-name-btn') as HTMLButtonElement).disabled).toBe(true)
  })

  it('does not overwrite the profile feedback with a pairing success message', async () => {
    await popup()
    const feedback = document.getElementById('profile-feedback') as HTMLElement
    feedback.textContent = 'Profil adı kaydedilemedi.'
    feedback.dataset.state = 'error'

    document.dispatchEvent(new CustomEvent('studynative:paired'))
    await vi.waitFor(() =>
      expect(document.getElementById('profile-label')?.textContent).toContain('Old Chrome')
    )

    expect(feedback.textContent).toBe('Profil adı kaydedilemedi.')
    expect(feedback.dataset.state).toBe('error')
  })
})

describe('manual transfer controls', () => {
  it('refreshes the single-site transfer list after pairing and keeps the all-sites option', async () => {
    const { stored } = await popup()
    const select = document.getElementById('site-select') as HTMLSelectElement
    expect([...select.options].map((option) => option.value)).toEqual(['', 'claude'])
    expect(select.options[0].textContent).toBe('Etkin tüm siteler')

    stored.knownTargets = [
      { siteId: 'claude', cookieDomains: ['.claude.ai'] },
      { siteId: 'chatgpt', cookieDomains: ['.chatgpt.com'] }
    ]
    document.dispatchEvent(new CustomEvent('studynative:paired'))

    await vi.waitFor(() =>
      expect([...select.options].map((option) => option.value)).toEqual(['', 'claude', 'chatgpt'])
    )
  })

  it('transfers every active site when the all-sites option is selected', async () => {
    const { sendMessage } = await popup({ response: { success: true, autoSync: true } })
    const select = document.getElementById('site-select') as HTMLSelectElement
    expect(select.value).toBe('')

    document.getElementById('sync-btn')!.click()

    const call = sendMessage.mock.calls.find(
      ([message]) => (message as Record<string, unknown>).type === 'sync_now'
    )
    expect(call).toBeDefined()
    expect((call?.[0] as Record<string, unknown>).targetId).toBeUndefined()
    expect(document.getElementById('sync-feedback')?.textContent).toContain('Aktarım tamamlandı')
  })

  it('refreshes the transfer site list when the target environment changes', async () => {
    let storedTargets: Record<string, unknown> | undefined
    const { stored } = await popup({
      response: (message) => {
        if (message.type === 'set_target_environment') {
          if (storedTargets) {
            storedTargets.knownTargets = [
              { siteId: 'devsite', label: 'Dev Site', cookieDomains: ['.dev.example'] }
            ]
          }
          return { success: true, environment: 'dev', paired: true, revoked: false }
        }
        return { success: true }
      }
    })
    storedTargets = stored
    const select = document.getElementById('site-select') as HTMLSelectElement
    expect([...select.options].map((option) => option.value)).toEqual(['', 'claude'])

    document.getElementById('env-dev-btn')!.click()

    await vi.waitFor(() =>
      expect([...select.options].map((option) => option.value)).toEqual(['', 'devsite'])
    )
    await vi.waitFor(() => expect(document.getElementById('sites')?.children.length).toBe(1))
    expect(document.getElementById('env-badge')?.hidden).toBe(false)
  })

  it('re-enables the transfer button and reports a synchronous messaging failure', async () => {
    const { sendMessage } = await popup({ sendThrows: true })
    const syncBtn = document.getElementById('sync-btn') as HTMLButtonElement

    syncBtn.click()

    expect(sendMessage).toHaveBeenCalledTimes(1)
    expect(syncBtn.disabled).toBe(false)
    expect(document.getElementById('sync-feedback')?.textContent).toContain('Aktarım tamamlanamadı')
  })

  it('reports a revoked profile returned by a manual transfer', async () => {
    await popup({ response: { success: false, result: 'revoked', autoSync: true } })

    document.getElementById('sync-btn')!.click()

    expect(document.getElementById('sync-feedback')?.textContent).toContain('kaldırıldı')
  })

  it('re-renders permissions when a host permission is removed', async () => {
    let granted = true
    const { permissionRemovedListeners } = await popup({
      permissionsGranted: () => granted
    })
    expect(document.querySelector('#sites .grant')).toBeNull()

    granted = false
    for (const listener of permissionRemovedListeners) listener()

    await vi.waitFor(() =>
      expect(document.getElementById('status')?.textContent).toContain('izin gerekiyor')
    )
    expect(document.querySelector('#sites .grant')).not.toBeNull()
  })
})

describe('storage updates and profile state sync', () => {
  it('reflects a profile revoked by the background worker and restores the saved state when cleared', async () => {
    const { stored, emitStorageChange } = await popup()
    const banner = document.getElementById('profile-revoked') as HTMLElement
    const state = document.getElementById('profile-state') as HTMLElement
    expect(banner.hidden).toBe(true)

    stored.profileRevoked = true
    emitStorageChange({ profileRevoked: { newValue: true } }, 'local')
    await vi.waitFor(() => expect(banner.hidden).toBe(false))
    expect((document.getElementById('sync-btn') as HTMLButtonElement).disabled).toBe(true)
    expect((document.getElementById('profile-name-btn') as HTMLButtonElement).disabled).toBe(true)
    expect(state.textContent).toContain('kaldırıldı')

    stored.profileRevoked = false
    emitStorageChange({ profileRevoked: { newValue: false } }, 'local')
    await vi.waitFor(() => expect(banner.hidden).toBe(true))
    expect((document.getElementById('profile-name-btn') as HTMLButtonElement).disabled).toBe(false)
    expect(state.textContent).toBe('Kaydedildi')
    expect(state.dataset.saved).toBe('true')
  })

  it('restores the saved profile state when switching to an environment without a revoked profile', async () => {
    await popup({
      stored: { profileRevoked: true },
      response: (message) =>
        message.type === 'set_target_environment'
          ? { success: true, environment: 'dev', paired: true, revoked: false }
          : { success: true }
    })
    expect(document.getElementById('profile-state')?.textContent).toContain('kaldırıldı')

    document.getElementById('env-dev-btn')!.click()

    await vi.waitFor(() => expect(document.getElementById('profile-revoked')?.hidden).toBe(true))
    expect(document.getElementById('profile-state')?.textContent).toBe('Kaydedildi')
  })

  it('re-renders the site list and transfer selector when the worker updates its targets', async () => {
    const { stored, emitStorageChange } = await popup()
    stored.knownTargets = [
      { siteId: 'claude', cookieDomains: ['.claude.ai'] },
      { siteId: 'chatgpt', cookieDomains: ['.chatgpt.com'] }
    ]
    emitStorageChange({ knownTargets: { newValue: stored.knownTargets } }, 'session')

    await vi.waitFor(() => expect(document.getElementById('sites')?.children.length).toBe(2))
    await vi.waitFor(() =>
      expect(
        [...(document.getElementById('site-select') as HTMLSelectElement).options].map(
          (option) => option.value
        )
      ).toEqual(['', 'claude', 'chatgpt'])
    )
  })

  it('shows a sanitized profile name without bidi control characters', async () => {
    await popup({ stored: { profileName: 'Old\u202E Chrome\u0000' } })

    expect(document.getElementById('profile-label')?.textContent).toContain('Old Chrome')
    expect(document.getElementById('profile-label')?.textContent).not.toContain('\u202E')
    expect((document.getElementById('profile-name-input') as HTMLInputElement).value).toBe(
      'Old Chrome'
    )
    expect(document.title).not.toContain('\u202E')
  })

  it('uses the verified session pairing code when the local copy is missing', async () => {
    const local = createSidePanelStorage({
      autoSync: true,
      profileName: 'Old Chrome',
      targetEnvironment: 'prod',
      knownTargets: [{ siteId: 'claude', cookieDomains: ['.claude.ai'] }]
    })
    const session = createSidePanelStorage({
      targetEnvironment: 'prod',
      bridgeSecret: 'c'.repeat(64),
      knownTargets: [{ siteId: 'claude', cookieDomains: ['.claude.ai'] }]
    })
    await loadSidePanel({
      html,
      chrome: {
        storage: { local: local.area, session: session.area },
        runtime: { sendMessage: vi.fn() },
        permissions: { contains: async () => true }
      },
      waitForReady: async () => {
        await vi.waitFor(() =>
          expect(document.getElementById('status')?.textContent).toContain('izin verilmiş')
        )
      }
    })

    expect(document.getElementById('settings-drawer')?.hidden).toBe(true)
    expect(document.getElementById('pair-state')?.textContent).toBe('Eşleştirildi')
  })

  it('submits the pairing code with Enter', async () => {
    const { sendMessage } = await popup({
      response: (message) =>
        message.type === 'pair'
          ? { success: true, result: 'partial', settingsSaved: true }
          : { success: true }
    })
    const input = document.getElementById('pairing-code-input') as HTMLInputElement
    input.value = 'a'.repeat(64)

    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    )

    await vi.waitFor(() =>
      expect(
        sendMessage.mock.calls.some(
          ([message]) =>
            (message as Record<string, unknown>).type === 'pair' &&
            (message as Record<string, unknown>).secret === 'a'.repeat(64)
        )
      ).toBe(true)
    )
  })

  it('still renders the panel when reading the automatic sync preference fails', async () => {
    const { area } = createSidePanelStorage({
      autoSync: true,
      profileName: 'Old Chrome',
      bridgeSecret: 'a'.repeat(64),
      knownTargets: [{ siteId: 'claude', cookieDomains: ['.claude.ai'] }]
    })
    const failingArea = {
      get: async (keys: string | string[]) => {
        const list = Array.isArray(keys) ? keys : [keys]
        if (list.length === 1 && list[0] === 'autoSync') throw new Error('storage unavailable')
        return area.get(keys)
      },
      set: (values: Record<string, unknown>) => area.set(values)
    }
    await loadSidePanel({
      html,
      chrome: {
        storage: { local: failingArea, session: area },
        runtime: { sendMessage: vi.fn() },
        permissions: { contains: async () => true }
      },
      waitForReady: async () => {
        await vi.waitFor(() =>
          expect(document.getElementById('status')?.textContent).toContain('izin verilmiş')
        )
      }
    })

    expect(document.getElementById('sites')?.children.length).toBe(1)
    expect((document.getElementById('auto-sync') as HTMLInputElement).checked).toBe(true)
  })

  it('keeps the persisted name when the rename cannot be saved', async () => {
    await popup({ response: { success: false, error: 'storage_failed' } })

    const input = document.getElementById('profile-name-input') as HTMLInputElement
    input.value = 'New Chrome'
    document.getElementById('profile-name-btn')!.click()

    await vi.waitFor(() =>
      expect(document.getElementById('profile-feedback')?.textContent).toContain('kaydedilemedi')
    )
    expect(document.getElementById('profile-label')?.textContent).toContain('Old Chrome')
    expect(document.getElementById('profile-label')?.textContent).not.toContain('New Chrome')
  })
})
