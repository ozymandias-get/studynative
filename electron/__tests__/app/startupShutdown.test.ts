import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const app = Object.assign(new EventEmitter(), {
  commandLine: { appendSwitch: vi.fn() },
  setAppUserModelId: vi.fn(),
  disableHardwareAcceleration: vi.fn(),
  getAppPath: () => '',
  getPath: () => '',
  whenReady: async () => {},
  quit: vi.fn()
})
const initializeNativeMessaging = vi.fn(async () => {})
const shutdownNativeMessaging = vi.fn()
const createWindow = vi.fn(async () => {})
const startCacheScheduler = vi.fn()
const runStartupCleanup = vi.fn(async () => {})
const initUpdater = vi.fn()

vi.mock('electron', () => ({
  app,
  BrowserWindow: { getAllWindows: () => [] },
  nativeTheme: {},
  ipcMain: { on: vi.fn() }
}))
vi.mock('../../app/userDataProfile.js', () => ({
  resolveUserDataProfile: vi.fn(),
  getProfileName: () => 'test'
}))
vi.mock('../../app/window/environment.js', () => ({ isDev: false }))
vi.mock('../../app/window/permissionPolicy.js', () => ({ configureAppDocumentRoot: vi.fn() }))
vi.mock('../../app/windowManager.js', () => ({ createWindow, getMainWindow: () => null }))
vi.mock('../../app/ipcHandlers.js', () => ({
  initializeNativeMessaging,
  registerGeneralHandlers: vi.fn(),
  shutdownNativeMessaging
}))
vi.mock('../../core/cacheCleanup/index.js', () => ({ runStartupCleanup }))
vi.mock('../../core/cacheScheduler.js', () => ({
  startCacheScheduler,
  stopCacheScheduler: vi.fn()
}))
vi.mock('../../core/ipcSecurity.js', () => ({}))
vi.mock('../../core/logger.js', () => ({
  initLogger: vi.fn(),
  stopDiskLogger: vi.fn(),
  flushToDisk: vi.fn(),
  Logger: { error: vi.fn() }
}))
vi.mock('../../core/updater.js', () => ({ initUpdater }))
vi.mock('../../features/ai-view/aiViewHandlers.js', () => ({ disposeAiViewHandlers: vi.fn() }))
vi.mock('../../features/ai-view/aiWebContentsViewManager.js', () => ({}))
vi.mock('../../features/pdf/pdfProtocol.js', () => ({
  registerPdfScheme: vi.fn(),
  registerPdfProtocol: vi.fn(),
  registerPdfProtocolHandlers: vi.fn(),
  startPdfCleanupInterval: vi.fn(),
  stopPdfCleanupInterval: vi.fn(),
  clearAllPdfPaths: vi.fn()
}))
vi.mock('../../features/screenshot/screenshotClipboardLedger.js', () => ({}))
vi.mock('../../features/shell-open/parseShellPdfPaths.js', () => ({
  extractShellPdfPaths: () => []
}))
vi.mock('../../features/toast-overlay/toastOverlayView.js', () => ({
  disposeToastOverlay: vi.fn()
}))

function requestQuit() {
  app.emit('before-quit', { preventDefault: vi.fn() })
}

describe('main process shutdown during startup', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
    vi.useFakeTimers()
    vi.stubGlobal('process', Object.assign(Object.create(process), { on: vi.fn() }))
  })

  afterEach(() => {
    app.removeAllListeners()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('does not create a window after quitting during native messaging startup', async () => {
    let finishStartup!: () => void
    initializeNativeMessaging.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishStartup = resolve
      })
    )
    await import('../../app/index.js')
    await vi.advanceTimersByTimeAsync(0)
    expect(initializeNativeMessaging).toHaveBeenCalledOnce()
    requestQuit()
    await vi.advanceTimersByTimeAsync(0)
    expect(app.quit).toHaveBeenCalled()
    expect(shutdownNativeMessaging).toHaveBeenCalledOnce()
    finishStartup()
    await vi.advanceTimersByTimeAsync(0)
    expect(shutdownNativeMessaging).toHaveBeenCalledTimes(2)
    expect(createWindow).not.toHaveBeenCalled()
  })

  it('does not restart background services when the window finishes loading during quit', async () => {
    createWindow.mockImplementationOnce(async () => requestQuit())
    await import('../../app/index.js')
    await vi.advanceTimersByTimeAsync(0)
    expect(app.quit).toHaveBeenCalled()
    expect(initUpdater).not.toHaveBeenCalled()
    expect(startCacheScheduler).not.toHaveBeenCalled()
  })

  it('cancels delayed cleanup and ignores activation after shutdown starts', async () => {
    await import('../../app/index.js')
    await vi.advanceTimersByTimeAsync(0)
    expect(startCacheScheduler).toHaveBeenCalledOnce()
    requestQuit()
    app.emit('activate')
    await vi.advanceTimersByTimeAsync(5000)
    expect(runStartupCleanup).not.toHaveBeenCalled()
    expect(createWindow).toHaveBeenCalledOnce()
  })
})
