import { beforeEach, describe, expect, it, vi } from 'vitest'

const DELETED_ID = 'custom_11111111-1111-4111-8111-111111111111'
const KEPT_ID = 'custom_22222222-2222-4222-8222-222222222222'
const DELETED_PARTITION = `persist:ai_custom_${DELETED_ID}`
const KEPT_PARTITION = `persist:ai_custom_${KEPT_ID}`

const ipcHandle = vi.fn()
const forget = vi.fn()
const setItem = vi.hoisted(() => vi.fn(async () => true))
const registerCustomPlatformOrigin = vi.hoisted(() => vi.fn())
const unregisterCustomPlatformOrigin = vi.hoisted(() => vi.fn())
const setupAiSession = vi.hoisted(() => vi.fn())
const deleteItem = vi.fn(async (_id: string) => true)
const destroyAiViewsForPlatform = vi.fn(async (_id: string) => undefined)
const events = vi.hoisted(() => [] as string[])
const deletionGuard = vi.hoisted(() => new Set<string>())
const destroyControl = vi.hoisted(() => {
  let resolveStarted: () => void = () => {}
  let resolveRelease: () => void = () => {}
  return {
    blockNext: false,
    started: new Promise<void>((resolve) => {
      resolveStarted = resolve
    }),
    released: new Promise<void>((resolve) => {
      resolveRelease = resolve
    }),
    markStarted: () => resolveStarted(),
    release: () => resolveRelease()
  }
})

const trustedMainFrame = { url: 'http://localhost:5173' }
const trustedSender = {
  id: 1,
  getURL: vi.fn(() => 'http://localhost:5173'),
  isDestroyed: () => false,
  mainFrame: trustedMainFrame
}
const trustedEvent = { sender: trustedSender, senderFrame: trustedMainFrame, type: 'invoke' }
const sessions = new Map<string, FakeSession>()

interface FakeSession {
  clearCache: ReturnType<typeof vi.fn>
  clearStorageData: ReturnType<typeof vi.fn>
  clearAuthCache: ReturnType<typeof vi.fn>
  flushStorageData: ReturnType<typeof vi.fn>
  cookies: { flushStore: ReturnType<typeof vi.fn> }
}

function makeSession(): FakeSession {
  return {
    clearCache: vi.fn(async () => {
      events.push('cache')
    }),
    clearStorageData: vi.fn(async () => {
      events.push('storage')
    }),
    clearAuthCache: vi.fn(async () => {
      events.push('auth')
    }),
    flushStorageData: vi.fn(async () => {
      events.push('flush-storage')
    }),
    cookies: {
      flushStore: vi.fn(async () => {
        events.push('flush-cookies')
      })
    }
  }
}

function sessionOf(partition: string): FakeSession {
  const existing = sessions.get(partition)
  if (existing) return existing
  const created = makeSession()
  sessions.set(partition, created)
  return created
}

vi.mock('electron', () => ({
  app: {
    // A folder that does not exist: the delete path removes the partition
    // directory from disk, and `force: true` makes that a no-op.
    getPath: vi.fn(() => '/tmp/studynative-delete-session-test'),
    getAppPath: vi.fn(() => ''),
    isPackaged: false,
    on: vi.fn()
  },
  BrowserWindow: {
    getFocusedWindow: vi.fn(() => null),
    getAllWindows: vi.fn(() => [])
  },
  safeStorage: {
    isEncryptionAvailable: vi.fn(() => false),
    encryptString: vi.fn(),
    decryptString: vi.fn()
  },
  session: {
    fromPartition: vi.fn((partition: string) => sessionOf(partition))
  },
  ipcMain: {
    handle: ipcHandle
  },
  shell: {
    openExternal: vi.fn()
  }
}))

vi.mock('../../../app/windowManager', () => ({
  getMainWindow: vi.fn(() => ({
    webContents: trustedSender
  }))
}))

vi.mock('../../../features/ai/customPlatformStore.js', () => ({
  filterLegacySitePlatforms: (platforms: Record<string, unknown>) => platforms,
  getCustomPlatformStore: () => ({
    deleteItem: async (id: string) => {
      events.push('delete')
      return deleteItem(id)
    },
    read: vi.fn(async () => ({})),
    setItem
  })
}))

vi.mock('../../../app/window/permissionPolicy.js', () => ({
  registerCustomPlatformOrigin,
  unregisterCustomPlatformOrigin
}))

vi.mock('../../../app/window/sessions.js', () => ({
  setupAiSession
}))

vi.mock('../../../features/ai-view/aiWebContentsViewManager.js', () => ({
  beginPlatformDeletion: (id: string) => {
    events.push(`begin:${id}`)
    if (deletionGuard.has(id)) return false
    deletionGuard.add(id)
    return true
  },
  endPlatformDeletion: (id: string) => {
    deletionGuard.delete(id)
    events.push(`end:${id}`)
  },
  isPlatformDeletionInProgress: (id: string) => deletionGuard.has(id),
  destroyAiViewsForPlatform: async (id: string) => {
    events.push(`destroy:${id}`)
    if (destroyControl.blockNext) {
      destroyControl.blockNext = false
      destroyControl.markStarted()
      await destroyControl.released
    }
    return destroyAiViewsForPlatform(id)
  }
}))

vi.mock('../../../features/web-session/siteSessionConfig.js', () => ({
  getSiteSessionConfig: () => ({ forget })
}))

import { APP_CONFIG } from '../../../app/constants.js'

describe('deleting a custom AI platform', () => {
  beforeEach(() => {
    ipcHandle.mockReset()
    forget.mockReset().mockResolvedValue(undefined)
    setItem.mockReset().mockResolvedValue(true)
    registerCustomPlatformOrigin.mockReset()
    unregisterCustomPlatformOrigin.mockReset()
    setupAiSession.mockReset()
    deleteItem.mockReset().mockResolvedValue(true)
    destroyAiViewsForPlatform.mockReset().mockResolvedValue(undefined)
    sessions.clear()
    events.length = 0
    deletionGuard.clear()
    destroyControl.blockNext = false
  })

  async function captureHandler(channel: string) {
    // The handler registers itself once per module instance, and every test
    // needs its own registration.
    vi.resetModules()
    const { registerAiRegistryHandlers } =
      await import('../../../features/ai/aiRegistryHandlers.js')
    registerAiRegistryHandlers()

    const handler = ipcHandle.mock.calls.find(
      ([registeredChannel]) => registeredChannel === channel
    )?.[1]
    if (!handler) throw new Error(`the handler was not registered: ${channel}`)
    return handler
  }

  async function deletePlatform(id: string) {
    const handler = await captureHandler(APP_CONFIG.IPC_CHANNELS.DELETE_CUSTOM_AI)
    return handler(trustedEvent, id)
  }

  it('closes the live view and wipes only its own dedicated partition', async () => {
    const result = await deletePlatform(DELETED_ID)

    expect(result).toMatchObject({ ok: true, data: true })
    expect(destroyAiViewsForPlatform).toHaveBeenCalledWith(DELETED_ID)
    expect(sessionOf(DELETED_PARTITION).clearStorageData).toHaveBeenCalledWith({
      storages: [...APP_CONFIG.CLEANUP.PARTITION_STORAGE_TYPES]
    })
    expect(sessionOf(DELETED_PARTITION).clearCache).toHaveBeenCalled()
    expect(sessionOf(DELETED_PARTITION).clearAuthCache).toHaveBeenCalled()
    expect(sessionOf(DELETED_PARTITION).flushStorageData).toHaveBeenCalled()
    expect(sessionOf(DELETED_PARTITION).cookies.flushStore).toHaveBeenCalled()

    // The neighbouring custom platform is never addressed at all.
    expect(sessions.has(KEPT_PARTITION)).toBe(false)
  })

  it('removes the platform record before wiping its session', async () => {
    await deletePlatform(DELETED_ID)

    expect(events).toEqual([
      `begin:${DELETED_ID}`,
      `destroy:${DELETED_ID}`,
      'delete',
      'cache',
      'storage',
      'auth',
      'flush-storage',
      'flush-cookies',
      `destroy:${DELETED_ID}`,
      `end:${DELETED_ID}`
    ])
  })

  it('returns a failure and releases the guard when the views cannot be closed', async () => {
    destroyAiViewsForPlatform.mockRejectedValueOnce(new Error('close failed'))

    const result = await deletePlatform(DELETED_ID)

    expect(result).toMatchObject({ ok: false, error: { code: 'internal_error' } })
    expect(deleteItem).not.toHaveBeenCalled()
    expect(deletionGuard.has(DELETED_ID)).toBe(false)
  })

  it('lets the platform be retried after a failed deletion', async () => {
    destroyAiViewsForPlatform.mockRejectedValueOnce(new Error('close failed'))
    expect(await deletePlatform(DELETED_ID)).toMatchObject({ ok: false })

    const retry = await deletePlatform(DELETED_ID)
    expect(retry).toMatchObject({ ok: true, data: true })
    expect(deleteItem).toHaveBeenCalledWith(DELETED_ID)
  })

  it('serialises two deletions of the same platform', async () => {
    destroyControl.blockNext = true

    const first = deletePlatform(DELETED_ID)
    await destroyControl.started

    const second = await deletePlatform(DELETED_ID)
    expect(second).toMatchObject({ ok: false, error: { code: 'internal_error' } })

    destroyControl.release()
    expect(await first).toMatchObject({ ok: true, data: true })
    expect(deleteItem).toHaveBeenCalledTimes(1)
    expect(deletionGuard.has(DELETED_ID)).toBe(false)
  })

  it('reports a failure when the session cannot be completely cleared', async () => {
    sessionOf(DELETED_PARTITION).clearStorageData.mockRejectedValue(
      new Error('the partition is locked')
    )

    const result = await deletePlatform(DELETED_ID)

    expect(result).toMatchObject({ ok: false, error: { code: 'internal_error' } })
    expect(deleteItem).toHaveBeenCalledWith(DELETED_ID)
    expect(forget).not.toHaveBeenCalled()
  })

  it('forgets the session switch only after the wipe and platform deletion succeed', async () => {
    sessionOf(DELETED_PARTITION).clearStorageData.mockRejectedValue(
      new Error('the partition is locked')
    )

    const result = await deletePlatform(DELETED_ID)

    expect(result).toMatchObject({ ok: false, error: { code: 'internal_error' } })
    expect(deleteItem).toHaveBeenCalledTimes(1)
    expect(forget).not.toHaveBeenCalled()
  })

  it('reports a failure when the session switch cannot be forgotten', async () => {
    forget.mockRejectedValueOnce(new Error('the state file is locked'))

    const result = await deletePlatform(DELETED_ID)

    expect(result).toMatchObject({ ok: false, error: { code: 'internal_error' } })
    expect(deleteItem).toHaveBeenCalledTimes(1)
    expect(forget).toHaveBeenCalledWith(`custom:${DELETED_ID}`)
  })

  it('removes the state of the deleted platform', async () => {
    await deletePlatform(DELETED_ID)

    expect(forget).toHaveBeenCalledWith(`custom:${DELETED_ID}`)
    expect(forget).not.toHaveBeenCalledWith(`custom:${KEPT_ID}`)
  })

  it('does not report success or touch the session when the platform record cannot be removed', async () => {
    deleteItem.mockResolvedValueOnce(false)

    const result = await deletePlatform(DELETED_ID)

    expect(result).toMatchObject({ ok: false, error: { code: 'internal_error' } })
    // The record survived, so its session, import switch and origin binding
    // must survive too; otherwise a retry cannot find the platform again.
    expect(sessions.has(DELETED_PARTITION)).toBe(false)
    expect(forget).not.toHaveBeenCalled()
    expect(unregisterCustomPlatformOrigin).not.toHaveBeenCalled()
  })
})

describe('adding a custom AI platform', () => {
  beforeEach(() => {
    ipcHandle.mockReset()
    setItem.mockReset().mockResolvedValue(true)
    registerCustomPlatformOrigin.mockReset()
    unregisterCustomPlatformOrigin.mockReset()
    setupAiSession.mockReset()
  })

  async function addPlatform(input: { name: string; url: string }) {
    vi.resetModules()
    const { registerAiRegistryHandlers } =
      await import('../../../features/ai/aiRegistryHandlers.js')
    registerAiRegistryHandlers()

    const handler = ipcHandle.mock.calls.find(
      ([channel]) => channel === APP_CONFIG.IPC_CHANNELS.ADD_CUSTOM_AI
    )?.[1]
    if (!handler) throw new Error('the add handler was not registered')

    return handler(trustedEvent, input)
  }

  it('saves the platform and registers its origin', async () => {
    const result = await addPlatform({ name: 'Example', url: 'https://example.com/chat' })

    expect(result).toMatchObject({
      ok: true,
      data: {
        ok: true,
        data: { platform: { name: 'Example', url: 'https://example.com/chat' } }
      }
    })
    expect(setItem).toHaveBeenCalledTimes(1)
    expect(registerCustomPlatformOrigin).toHaveBeenCalledTimes(1)
    expect(setupAiSession).toHaveBeenCalledTimes(1)
    expect(unregisterCustomPlatformOrigin).not.toHaveBeenCalled()
  })

  it('rolls back the origin and reports a failure when the platform cannot be saved', async () => {
    setItem.mockResolvedValueOnce(false)

    const result = await addPlatform({ name: 'Example', url: 'https://example.com/chat' })

    expect(result).toMatchObject({
      ok: true,
      data: { ok: false, error: { code: 'internal_error' } }
    })
    expect(registerCustomPlatformOrigin).toHaveBeenCalledTimes(1)
    expect(unregisterCustomPlatformOrigin).toHaveBeenCalledWith(
      expect.stringContaining('persist:ai_custom_')
    )
  })
})
