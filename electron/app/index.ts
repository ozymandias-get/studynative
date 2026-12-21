import { app, BrowserWindow, dialog, ipcMain, nativeTheme } from 'electron'
import { existsSync, mkdirSync, promises as fs, writeFileSync } from 'fs'
import path from 'path'

import { runStartupCleanup } from '../core/cacheCleanup/index.js'
import { startCacheScheduler, stopCacheScheduler } from '../core/cacheScheduler.js'
import { getErrnoCode } from '../core/coreHelpers.js'
import { hasTrustedIpcSender } from '../core/ipcSecurity.js'
import {
  flushToDisk,
  getRecentElectronLogs,
  initLogger,
  Logger,
  redactSensitive,
  stopDiskLogger
} from '../core/logger.js'
import { initUpdater } from '../core/updater.js'
import { disposeAiViewHandlers } from '../features/ai-view/aiViewHandlers.js'
import { destroyAllAiViews } from '../features/ai-view/aiWebContentsViewManager.js'
import {
  clearAllPdfPaths,
  registerPdfProtocol,
  registerPdfProtocolHandlers,
  registerPdfScheme,
  startPdfCleanupInterval,
  stopPdfCleanupInterval
} from '../features/pdf/pdfProtocol.js'
import { resetClipboardSnapshots } from '../features/screenshot/screenshotClipboardLedger.js'
import { extractShellPdfPaths } from '../features/shell-open/parseShellPdfPaths.js'
import { disposeToastOverlay } from '../features/toast-overlay/toastOverlayView.js'
import { APP_CONFIG } from './constants.js'
import {
  initializeNativeMessaging,
  registerGeneralHandlers,
  shutdownNativeMessaging
} from './ipcHandlers.js'
import { getProfileName, resolveUserDataProfile } from './userDataProfile.js'
import { DEV_SERVER_ORIGIN, isDev } from './window/environment.js'
import { configureAppDocumentRoot } from './window/permissionPolicy.js'
import { createWindow, getMainWindow } from './windowManager.js'

if (process.platform === 'win32') {
  app.setAppUserModelId('com.studynative.app')
}

resolveUserDataProfile()

app.commandLine.appendSwitch(
  'disable-features',
  'StorageAccessAPI,AutofillServerCommunication,VaapiVideoDecoder,VaapiVideoEncoder,CalculateNativeWinOcclusion,Vulkan'
)
app.commandLine.appendSwitch('enable-features', 'CanvasOopRasterization')

/** Pencere henüz hazır değilken gelen sağ-tık PDF yolları. */
const pendingShellPdfPaths: string[] = []
let isShellRendererReady = false
/** Set when the renderer signals readiness before the window was armed. */
let hasReceivedShellReadySignal = false
/** The flush callback of the currently armed window. */
let shellReadyFlush: (() => void) | null = null

let cleanupTask: (() => Promise<void>) | null = null
let cleanupPromise: Promise<void> | null = null
let isCleanupComplete = false

/**
 * Run the registered cleanup (if any) and wait for it to complete.
 * Safe to call multiple times — the cleanup runs at most once.
 */
async function runCleanup(): Promise<void> {
  if (isCleanupComplete) return
  if (cleanupPromise) {
    await cleanupPromise
    return
  }
  if (!cleanupTask) return

  cleanupPromise = Promise.resolve()
    .then(() => cleanupTask!())
    .catch((error: unknown) => {
      Logger.error('[AppCleanup] Cleanup failed:', error)
    })
    .finally(() => {
      isCleanupComplete = true
      cleanupPromise = null
    })

  await cleanupPromise
}

function deliverShellPdfPaths(filePaths: string[]) {
  if (filePaths.length === 0) return
  const mainWindow = getMainWindow()
  if (
    isShellRendererReady &&
    mainWindow &&
    !mainWindow.isDestroyed() &&
    mainWindow.webContents &&
    !mainWindow.webContents.isDestroyed() &&
    // A reload keeps the old readiness flag for a moment; the new document has
    // no listener yet, so queue instead of sending into the navigation.
    !mainWindow.webContents.isLoadingMainFrame()
  ) {
    // Uygulama zaten açıkken: her PDF yeni sekmede açılır (renderer tarafı),
    // pencere öne getirilir.
    for (const filePath of filePaths) {
      mainWindow.webContents.send(APP_CONFIG.IPC_CHANNELS.OPEN_PDF_FROM_SHELL, filePath)
    }
  } else {
    pendingShellPdfPaths.push(...filePaths)
  }
}

function flushPendingShellPdfPaths() {
  if (pendingShellPdfPaths.length === 0) return
  const paths = pendingShellPdfPaths.splice(0, pendingShellPdfPaths.length)
  deliverShellPdfPaths(paths)
}

function handleShellArgv(argv: string[]) {
  try {
    const pdfPaths = extractShellPdfPaths(argv, { existsSync })
    if (pdfPaths.length > 0) {
      deliverShellPdfPaths(pdfPaths)
    }
  } catch (error) {
    Logger.warn('[App] Shell argv parse failed:', error)
  }
}

/**
 * Arms shell-PDF delivery for one main window.
 *
 * `createWindow` awaits `loadFile`, so the renderer is loaded when this runs;
 * it still has not subscribed to the shell channel until React mounts. The
 * delayed flush covers that gap. The same helper is used when macOS recreates
 * the window, and closing it clears the readiness flag so queued paths wait
 * for the next renderer instead of being sent into a destroyed one.
 */
function armShellPdfDelivery(window: BrowserWindow | null): void {
  if (!window || window.isDestroyed()) return
  isShellRendererReady = false
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null

  const flush = () => {
    if (fallbackTimer) {
      clearTimeout(fallbackTimer)
      fallbackTimer = null
    }
    if (window.isDestroyed() || window.webContents.isDestroyed()) return
    isShellRendererReady = true
    flushPendingShellPdfPaths()
  }
  shellReadyFlush = flush

  const armFallback = () => {
    if (fallbackTimer) clearTimeout(fallbackTimer)
    fallbackTimer = setTimeout(flush, 3000)
  }

  // A full reload destroys the document that owned the listener; its paths
  // must wait for the next document's ready signal instead of being sent into
  // the navigation. The fallback belongs to a document, so it is restarted
  // when the next one finishes loading.
  window.webContents.on('did-start-loading', () => {
    isShellRendererReady = false
    if (fallbackTimer) {
      clearTimeout(fallbackTimer)
      fallbackTimer = null
    }
  })
  window.webContents.on('did-finish-load', () => {
    if (!isShellRendererReady) armFallback()
  })
  window.webContents.on('did-stop-loading', () => {
    // If SHELL_PDF_READY arrived before loading finished, deliverShellPdfPaths
    // re-queued the paths; flush them as soon as the main frame stops loading.
    if (isShellRendererReady) flushPendingShellPdfPaths()
  })

  // The renderer sends the ready signal from the effect that installs the
  // listener, so this is the real guarantee. The timer is only a fallback for
  // a renderer that never signals; it is no longer the first-delivery path.
  if (hasReceivedShellReadySignal) {
    hasReceivedShellReadySignal = false
    flush()
  } else {
    armFallback()
  }

  window.once('closed', () => {
    isShellRendererReady = false
    hasReceivedShellReadySignal = false
    if (shellReadyFlush === flush) shellReadyFlush = null
    if (fallbackTimer) {
      clearTimeout(fallbackTimer)
      fallbackTimer = null
    }
    // A crashed/reloaded renderer cannot run its clipboard `finally`; release
    // any images it left behind before the next window inherits the ledger.
    void resetClipboardSnapshots()
    // On macOS closing the main window does not trigger `before-quit`; destroy
    // managed guest views so they do not stay alive until the next activate.
    void destroyAllAiViews()
  })
}

// The renderer's subscription is the readiness boundary. A sender other than
// the current main window is ignored so a managed view cannot mark the shell
// listener ready on the window's behalf.
ipcMain.on(APP_CONFIG.IPC_CHANNELS.SHELL_PDF_READY, (event) => {
  if (!hasTrustedIpcSender(event)) {
    return
  }
  if (shellReadyFlush) {
    shellReadyFlush()
  } else {
    hasReceivedShellReadySignal = true
  }
})

if (getProfileName() === 'stable') {
  const hasGottenTheLock = app.requestSingleInstanceLock()
  if (!hasGottenTheLock) {
    app.quit()
    process.exit(0)
  }

  app.on('second-instance', (_event, argv) => {
    const mainWindow = getMainWindow()
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
    handleShellArgv(argv)
  })
}

// macOS: Finder'dan "Birlikte Aç" ile gelen dosya.
app.on('open-file', (event, filePath) => {
  event.preventDefault()
  handleShellArgv([process.execPath, filePath])
})

registerPdfScheme()

app.commandLine.appendSwitch('enable-gpu-rasterization')
app.commandLine.appendSwitch('enable-accelerated-2d-canvas')
app.commandLine.appendSwitch('enable-zero-copy')
// Note: ignore-gpu-blocklist omitted intentionally — it causes
// SharedImageManager::ProduceSkia mailbox errors on Linux/ANGLE
app.commandLine.appendSwitch('enable-parallel-downloading')
app.commandLine.appendSwitch('enable-quic')
app.commandLine.appendSwitch('disable-gpu-process-crash-limit')

if (process.env.STUDYNATIVE_DISABLE_GPU === '1') {
  app.disableHardwareAcceleration()
}

app.commandLine.appendSwitch('log-level', '3')

app.commandLine.appendSwitch('high-dpi-support', '1')

let shouldQuitAfterCleanup = false
let isQuitRequested = false

async function initializeApp() {
  initLogger({ userDataPath: app.getPath('userData'), logToDisk: true })
  configureAppDocumentRoot(app.getAppPath(), isDev ? DEV_SERVER_ORIGIN : null)

  // StudyNative is dark-only. The native source stays `system` so external AI sites
  // keep their own `prefers-color-scheme`, while the app window and renderer are
  // painted dark by their own fixed surfaces and `color-scheme: dark`.
  nativeTheme.themeSource = 'system'

  registerGeneralHandlers()

  // The `before-quit` path runs the orderly shutdown sequence before the
  // process terminates.
  cleanupTask = async () => {
    stopDiskLogger()
    stopPdfCleanupInterval()
    stopCacheScheduler()
    clearAllPdfPaths()
    await disposeAiViewHandlers()
    disposeToastOverlay()
    shutdownNativeMessaging()
    await flushToDisk()
  }

  registerPdfProtocol()
  registerPdfProtocolHandlers()

  startPdfCleanupInterval()

  await initializeNativeMessaging()
  await createWindow()

  // İlk açılışta sağ-tık ile gelen PDF varsa pencere hazır olunca ilet.
  armShellPdfDelivery(getMainWindow())
  handleShellArgv(process.argv)

  initUpdater()

  setTimeout(async () => {
    await runStartupCleanup().catch((error) => {
      Logger.error('[App] Startup cache cleanup failed:', error)
    })

    // Migration: Eski Playwright profil dizinini temizle (artık kullanılmıyor)
    const oldPlaywrightProfile = path.join(app.getPath('userData'), 'gemini-web-login-browser')
    await fs.rm(oldPlaywrightProfile, { recursive: true, force: true }).catch((error: unknown) => {
      if (getErrnoCode(error) !== 'ENOENT') {
        Logger.warn('[App] Failed to remove legacy Playwright profile:', error)
      }
    })
  }, 5000)

  // Periyodik önbellek temizliği: foreground 15dk, idle 30dk tekrar
  startCacheScheduler()
}

app.whenReady().then(() => {
  void initializeApp().catch((error) => {
    void handleSeriousError('Startup Failure', error).finally(() => {
      app.quit()
    })
  })
})

app.on('activate', async () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    try {
      const mw = await createWindow()
      armShellPdfDelivery(mw)
      mw?.show()
    } catch (error) {
      void handleSeriousError('Window Activation Failure', error)
    }
  }
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' || (isQuitRequested && shouldQuitAfterCleanup)) {
    app.quit()
  }
})

app.on('before-quit', (event) => {
  isQuitRequested = true
  if (shouldQuitAfterCleanup) return
  event.preventDefault()
  void (async () => {
    try {
      // `runCleanup` already logs its own failure: it must not leave the app
      // half-quit with no way out, so the quit still runs in `finally`.
      await runCleanup()
    } finally {
      shouldQuitAfterCleanup = true
      app.quit()
    }
  })()
})

const MAX_CRASH_ERROR_CHARS = 2_000
const MAX_CRASH_STACK_CHARS = 8_000
const MAX_CRASH_LOGS_CHARS = 20_000
const CRASH_REPORT_LOG_LIMIT = 200

function redactAndLimit(value: string, maxChars: number): string {
  const sanitized = redactSensitive(value)
  return sanitized.length > maxChars ? `${sanitized.slice(0, maxChars)}\n…[truncated]` : sanitized
}

async function handleSeriousError(type: string, error: unknown) {
  Logger.error(type, error)

  // Flush logs and persist the crash report before showing the dialog or
  // letting the caller quit, so neither race can lose diagnostics.
  await flushToDisk().catch((flushError: unknown) => {
    console.error('[App] Failed to flush logs during critical error handling:', flushError)
  })
  try {
    saveCrashReport(type, error)
  } catch (reportError: unknown) {
    console.error('[App] Failed to save crash report:', reportError)
  }

  if (app.isReady()) {
    const message = error instanceof Error ? error.message : String(error)
    dialog.showErrorBox(
      type,
      ` The app encountered a critical error.\n\n` + `Error: ${redactAndLimit(message, 500)}`
    )
  }
}

function saveCrashReport(type: string, error: unknown): void {
  const userDataPath = app.getPath('userData')
  const logsDir = path.join(userDataPath, 'logs')
  // The report must be on disk before the quit/dialog path continues; an async
  // fire-and-forget write could lose it when a startup failure quits at once.
  mkdirSync(logsDir, { recursive: true })

  const errorMessage = redactAndLimit(
    error instanceof Error ? error.message : String(error),
    MAX_CRASH_ERROR_CHARS
  )
  const errorStack =
    error instanceof Error && error.stack ? redactAndLimit(error.stack, MAX_CRASH_STACK_CHARS) : ''
  const now = new Date().toISOString()

  const logs = getRecentElectronLogs(CRASH_REPORT_LOG_LIMIT)
  const logsBlock =
    logs.length > 0
      ? redactAndLimit(
          logs
            .map((entry) => `[${entry.timestamp}] [${entry.level.toUpperCase()}] ${entry.message}`)
            .join('\n'),
          MAX_CRASH_LOGS_CHARS
        )
      : 'No buffered logs yet.'

  const crashReport = [
    `# Crash Report: ${redactSensitive(type)}`,
    `- Timestamp: ${now}`,
    `- App Version: ${app.getVersion()}`,
    `- Locale: ${app.getLocale()}`,
    `- Error: ${errorMessage}`,
    errorStack ? `\`\`\`\n${errorStack}\n\`\`\`` : '',
    '',
    '## App Logs',
    '```text',
    logsBlock,
    '```'
  ].join('\n')

  const crashFile = path.join(logsDir, `crash-${now.replaceAll(/[.:]/g, '-')}.md`)
  writeFileSync(crashFile, crashReport, 'utf-8')
}

function isRemoteNavigationError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const code = getErrnoCode(error)
  if (code === 'ERR_ABORTED') return true
  const errno = 'errno' in error ? (error as NodeJS.ErrnoException).errno : undefined
  if (errno === -3) return true
  const message = error instanceof Error ? error.message : ''
  return (
    message.includes('GUEST_VIEW_MANAGER_CALL') ||
    message.includes('Render frame was disposed before WebFrameMain could be accessed')
  )
}

process.on('uncaughtException', (err: unknown) => {
  if (getErrnoCode(err) === 'EPIPE') return
  if (isRemoteNavigationError(err)) {
    Logger.warn('[App] Suppressed remote view navigation error:', err)
    return
  }
  void handleSeriousError('Uncaught Exception', err)
})

process.on('unhandledRejection', (reason: unknown) => {
  if (isRemoteNavigationError(reason)) {
    Logger.warn('[App] Suppressed remote view navigation rejection:', reason)
    return
  }
  void handleSeriousError('Unhandled Rejection', reason)
})
