import { app, type BrowserWindow, shell } from 'electron'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

import { Logger } from '../../core/logger.js'
import { resolveExternalLink } from '../../core/systemHandlers/externalLinkPolicy.js'
import { DEV_SERVER_ORIGIN, isDev } from './environment.js'

/**
 * Hardening for the app's own renderer document.
 *
 * Remote third-party surfaces (AI provider sites, Google Drive, Gemini web
 * session apps) are no longer `<webview>` guests; they are main-process owned
 * `WebContentsView`s whose policy lives in `remoteContentSecurity.ts`. What is
 * left here is the boundary for the window that hosts the React app itself.
 */

const ALLOWED_EXTERNAL_PROTOCOLS = new Set(['https:'])

function isLoopbackHostname(hostname: string): boolean {
  const host = hostname.replaceAll(/^\[|\]$/g, '').toLowerCase()
  return host === 'localhost' || host === '127.0.0.1' || host === '::1'
}

export function isSafeExternalUrl(rawUrl: string) {
  try {
    const parsed = new URL(rawUrl)
    // The dev server is the only loopback exception, and only for the exact
    // origin configured at startup; every other URL still goes through the
    // external-link policy even in development mode.
    if (
      isDev &&
      DEV_SERVER_ORIGIN &&
      parsed.origin === DEV_SERVER_ORIGIN &&
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      isLoopbackHostname(parsed.hostname)
    ) {
      return true
    }
    if (ALLOWED_EXTERNAL_PROTOCOLS.has(parsed.protocol)) {
      return resolveExternalLink(rawUrl).allowed
    }
  } catch {
    return false
  }
  return false
}

const mainFrameUrlCache = new Map<string, boolean>()
const MAX_MAIN_FRAME_URL_CACHE_SIZE = 32

export function isAllowedMainFrameUrl(rawUrl: string) {
  const cacheKey = `${isDev ? '1' : '0'}:${rawUrl}`
  const cachedVerdict = mainFrameUrlCache.get(cacheKey)
  if (cachedVerdict !== undefined) {
    return cachedVerdict
  }

  let isAllowed = false
  // A verdict is only cacheable when the check actually ran to completion. A
  // parse failure or a throw from the path comparison is not a decision about
  // this URL — it is a failure to decide — and caching it would freeze a
  // transient failure into a permanent "denied" for the rest of the session.
  let hasDecided = false
  try {
    const parsed = new URL(rawUrl)

    if (isDev) {
      isAllowed = DEV_SERVER_ORIGIN !== null && parsed.origin === DEV_SERVER_ORIGIN
    } else if (parsed.protocol === 'file:') {
      // Resolve symlinks before the boundary check: a link inside dist that
      // points outside must not inherit the main-frame allowlist. Any
      // resolution failure fails closed.
      const targetPath = fs.realpathSync(path.resolve(path.normalize(fileURLToPath(parsed))))
      const distRoot = fs.realpathSync(path.resolve(path.join(app.getAppPath(), 'dist')))
      const rawRelativePath = path.relative(distRoot, targetPath)
      const relativePath =
        process.platform === 'win32' ? rawRelativePath.toLowerCase() : rawRelativePath
      isAllowed =
        relativePath === '' ||
        (relativePath !== '..' &&
          !relativePath.startsWith(`..${path.sep}`) &&
          !path.isAbsolute(relativePath))
    }
    hasDecided = true
  } catch {
    isAllowed = false
    hasDecided = false
  }

  if (hasDecided) {
    if (mainFrameUrlCache.size >= MAX_MAIN_FRAME_URL_CACHE_SIZE) {
      const oldestKey = mainFrameUrlCache.keys().next().value
      if (oldestKey !== undefined) {
        mainFrameUrlCache.delete(oldestKey)
      }
    }
    mainFrameUrlCache.set(cacheKey, isAllowed)
  }
  return isAllowed
}

async function openExternalUrl(rawUrl: string) {
  try {
    await shell.openExternal(rawUrl)
  } catch (error) {
    Logger.error('[Window] Failed to open external URL:', error)
  }
}

export function hardenWindowWebContents(window: BrowserWindow) {
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) {
      void openExternalUrl(url)
    }

    return { action: 'deny' }
  })

  const redirectExternalNavigation = (event: Electron.Event, url: string) => {
    if (isAllowedMainFrameUrl(url)) return

    event.preventDefault()
    if (isSafeExternalUrl(url)) {
      void openExternalUrl(url)
    }
  }

  window.webContents.on('will-navigate', redirectExternalNavigation)
  window.webContents.on('will-redirect', redirectExternalNavigation)

  // SECURITY: Block all certificate errors by default.  This prevents
  // Man-in-the-Middle attacks on loaded content where an attacker could present
  // a forged certificate intercepted via DNS poisoning or proxy.
  // Without this handler, Chromium shows a built-in interstitial page
  // that the app may not render correctly, and the user
  // receives no actionable warning.
  window.webContents.on('certificate-error', (event, _url, _error, _certificate, callback) => {
    event.preventDefault()
    callback(false) // Reject the certificate
  })
}
