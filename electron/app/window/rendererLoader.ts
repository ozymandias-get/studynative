import { app, type BrowserWindow } from 'electron'
import path from 'path'

import { generateCspNonce, getDevCsp, getStrictCsp } from '../../core/csp.js'
import { Logger } from '../../core/logger.js'
import {
  DEV_SERVER_POLL_MS,
  DEV_SERVER_TIMEOUT_MS,
  DEV_SERVER_URL,
  isDev,
  shouldOpenDevToolsOnStart
} from './environment.js'

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function isDevServerReachable() {
  let timeoutId: NodeJS.Timeout | null = null
  try {
    const controller = new AbortController()
    timeoutId = setTimeout(() => controller.abort(), 1500)
    const response = await fetch(DEV_SERVER_URL, {
      signal: controller.signal,
      headers: { Accept: 'text/html' }
    })
    return response.ok
  } catch {
    return false
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId)
    }
  }
}

async function waitForDevServer() {
  const startedAt = performance.now()

  while (performance.now() - startedAt < DEV_SERVER_TIMEOUT_MS) {
    if (await isDevServerReachable()) {
      return true
    }
    await sleep(DEV_SERVER_POLL_MS)
  }

  return false
}

/**
 * Sessions whose CSP header rewrite is already installed.
 *
 * `window.webContents.session` is `session.defaultSession`, shared by every
 * window for the life of the process, and `webRequest.onHeadersReceived` keeps
 * only the most recently registered listener — so a second registration would
 * silently displace the first, and without a guard each window creation added
 * another full header rewrite for every response. Keyed by session because the
 * managed AI partitions are separate session objects.
 */
const cspSessionsInstalled = new WeakSet<Electron.Session>()

function installCspHeaderRewrite(session: Electron.Session): void {
  if (cspSessionsInstalled.has(session)) return
  cspSessionsInstalled.add(session)

  session.webRequest.onHeadersReceived((details, callback) => {
    // Build the policy per response so a shared session never pins the first
    // window's nonce onto every later window's document.
    const csp = isDev ? getDevCsp() : getStrictCsp(generateCspNonce())
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp]
      }
    })
  })
}

export async function loadRenderer(window: BrowserWindow) {
  installCspHeaderRewrite(window.webContents.session)

  if (!isDev) {
    window.setMenu(null)
    const indexPath = path.join(app.getAppPath(), 'dist', 'index.html')
    // Do not swallow a failed load. Converting it into a dialog and returning
    // let `createWindow` succeed with an empty frame, so startup continued into
    // updater/cache scheduling and the user was left with a window that never
    // paints. `windowReveal` already reports the `did-fail-load` (and owns the
    // dev-server message); rethrowing lands on the existing Startup Failure →
    // destroy window → quit path.
    await window.loadFile(indexPath).catch((error: unknown) => {
      Logger.error(`[Renderer] Could not load ${indexPath}:`, error)
      throw error
    })
    return
  }

  const isDevServerReady = await waitForDevServer()
  if (!isDevServerReady) {
    throw new Error(
      `Renderer dev server was not reachable at ${DEV_SERVER_URL} within ${DEV_SERVER_TIMEOUT_MS / 1000} seconds. ` +
        'Start the app with `npm run dev`, or run `npm run dev:web` before `npm run dev:electron`.'
    )
  }

  await window.loadURL(DEV_SERVER_URL)
  if (shouldOpenDevToolsOnStart) {
    window.webContents.openDevTools({ mode: 'detach' })
  }
}
