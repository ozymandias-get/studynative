import { app, type BrowserWindow, ipcMain } from 'electron'

import { failure, success } from '../../../shared/lib/typedIpc.js'
import { isPersistableSelector } from '../../../shared/selectorRepair/selectorValidation.js'
import type { AiViewAttachRequest, AiViewEvent } from '../../../shared/types/aiView.js'
import { APP_CONFIG } from '../../app/constants.js'
import { getMainWindow } from '../../app/windowManager.js'
import { hasTrustedIpcSender } from '../../core/ipcSecurity.js'
import { Logger } from '../../core/logger.js'
import { registerIpcHandler } from '../../core/typedIpcMain.js'
import { sanitizeFingerprint } from '../ai/aiConfigFingerprint.js'
import { discoverSelectorsForHost } from '../ai/selectorAutoDiscovery.js'
import { resetToastOverlayForRendererReload } from '../toast-overlay/toastOverlayView.js'
import { applyImageViaCdp } from './aiViewCdpImage.js'
import { applyTextViaCdp } from './aiViewCdpText.js'
import { cleanupAllCdpUploads, releaseCdpUpload } from './aiViewCdpUploads.js'
import {
  parseCdpImageRequest,
  parseCdpReleaseRequest,
  parseCdpTextRequest,
  parseDelta,
  parseHostRequest,
  parseHostSyncRequest,
  parseInputEvent,
  parseRestoredUrl,
  parseScript,
  parseSource,
  parseTabRequest,
  parseText,
  parseViewId
} from './aiViewContract.js'
import { isAllowedAiViewScript, logRejectedAiViewScript } from './aiViewScriptAllowlist.js'
import {
  attachAiView,
  destroyAiView,
  destroyAllAiViews,
  detachAiViewHost,
  executeAiViewScript,
  focusAiView,
  getAiViewUrl,
  insertAiViewText,
  loadAiViewUrl,
  navigateAiView,
  pasteAiView,
  releaseAllAiViewHosts,
  reloadAiView,
  sendAiViewInputEvent,
  setAiViewEventSink,
  syncAiViewHost
} from './aiWebContentsViewManager.js'

const { IPC_CHANNELS } = APP_CONFIG

const DENIED = success(false)
const VALID_SUBMIT_MODES = new Set(['click', 'enter_key', 'mixed'])

let isHandlersRegistered = false
let detachAiViewEventSink: (() => void) | null = null

function sendEvent(event: AiViewEvent): void {
  const window = getMainWindow()
  if (!window || window.isDestroyed() || window.webContents.isDestroyed()) return
  window.webContents.send(IPC_CHANNELS.AI_VIEW_EVENT, event)
}

export function registerAiViewHandlers(): void {
  if (isHandlersRegistered) return
  isHandlersRegistered = true
  detachAiViewEventSink = setAiViewEventSink(sendEvent) ?? null

  registerIpcHandler(
    IPC_CHANNELS.AI_VIEW_ATTACH,
    async (_event, request: AiViewAttachRequest) => {
      const viewId = parseTabRequest(request)?.viewId
      const source = parseSource(request?.source)
      const rawRestoredUrl = request?.restoredUrl
      const restoredUrl = parseRestoredUrl(rawRestoredUrl)
      if (!viewId || !source) return failure('invalid_input', 'Invalid attach request')
      if (rawRestoredUrl !== undefined && restoredUrl === null) {
        Logger.warn('[AiView] Rejected an invalid restored URL in an attach request')
        return failure('invalid_input', 'Invalid attach request')
      }

      try {
        return success(
          await attachAiView({ viewId, source, ...(restoredUrl ? { restoredUrl } : {}) })
        )
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        Logger.warn('[AiView] attach rejected:', message)
        return failure('not_found', message)
      }
    },
    hasTrustedIpcSender,
    failure('unauthorized', 'Not authorized')
  )

  registerIpcHandler(
    IPC_CHANNELS.AI_VIEW_DETACH,
    (_event, request: unknown) => {
      const parsed = parseHostRequest(request)
      if (!parsed) return success(false)
      return success(detachAiViewHost(parsed.viewId, parsed.hostToken))
    },
    hasTrustedIpcSender,
    DENIED
  )

  registerIpcHandler(
    IPC_CHANNELS.AI_VIEW_DESTROY,
    async (_event, request: unknown) => {
      const parsed = parseTabRequest(request)
      if (!parsed) return success(false)
      // Queued behind a pending attach for the same id, so it cannot race past a
      // view that does not exist yet and orphan its WebContents.
      return success(await destroyAiView(parsed.viewId))
    },
    hasTrustedIpcSender,
    DENIED
  )

  registerIpcHandler(
    IPC_CHANNELS.AI_VIEW_RELOAD,
    (_event, request: unknown) => {
      const parsed = parseTabRequest(request)
      if (!parsed) return success(false)
      return success(reloadAiView(parsed.viewId))
    },
    hasTrustedIpcSender,
    DENIED
  )

  registerIpcHandler(
    IPC_CHANNELS.AI_VIEW_LOAD_URL,
    (_event, request: unknown) => {
      const parsed = parseTabRequest(request)
      if (!parsed) return success(false)
      const rawUrl = (request as { url?: unknown } | null)?.url
      const restoredUrl = parseRestoredUrl(rawUrl)
      if (restoredUrl === null) return success(false)
      return success(loadAiViewUrl(parsed.viewId, restoredUrl))
    },
    hasTrustedIpcSender,
    DENIED
  )

  registerIpcHandler(
    IPC_CHANNELS.AI_VIEW_NAVIGATE,
    (_event, request: unknown) => {
      const parsed = parseTabRequest(request)
      const delta = parseDelta((request as { delta?: unknown } | null)?.delta)
      if (!parsed || delta === null) return success(false)
      return success(navigateAiView(parsed.viewId, delta))
    },
    hasTrustedIpcSender,
    DENIED
  )

  registerIpcHandler(
    IPC_CHANNELS.AI_VIEW_GET_URL,
    (_event, request: unknown) => {
      const parsed = parseTabRequest(request)
      if (!parsed) return success(null)
      return success(getAiViewUrl(parsed.viewId))
    },
    hasTrustedIpcSender,
    success(null)
  )

  registerIpcHandler(
    IPC_CHANNELS.AI_VIEW_EXECUTE_SCRIPT,
    async (_event, request: unknown) => {
      const parsed = parseTabRequest(request)
      const script = parseScript((request as { script?: unknown } | null)?.script)
      if (!parsed || script === null) {
        return failure('invalid_input', 'Invalid script request')
      }
      if (!isAllowedAiViewScript(script)) {
        logRejectedAiViewScript(parsed.viewId)
        return failure('invalid_input', 'Invalid script request')
      }
      try {
        return success(await executeAiViewScript(parsed.viewId, script))
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        return failure('internal_error', message)
      }
    },
    hasTrustedIpcSender,
    failure('unauthorized', 'Not authorized')
  )

  registerIpcHandler(
    IPC_CHANNELS.AI_VIEW_INSERT_TEXT,
    (_event, request: unknown) => {
      const parsed = parseTabRequest(request)
      const text = parseText((request as { text?: unknown } | null)?.text)
      if (!parsed || text === null) return success(false)
      return success(insertAiViewText(parsed.viewId, text))
    },
    hasTrustedIpcSender,
    DENIED
  )

  registerIpcHandler(
    IPC_CHANNELS.AI_VIEW_SEND_INPUT_EVENT,
    (_event, request: unknown) => {
      const parsed = parseTabRequest(request)
      const inputEvent = parseInputEvent((request as { inputEvent?: unknown } | null)?.inputEvent)
      if (!parsed || !inputEvent) return success(false)
      return success(sendAiViewInputEvent(parsed.viewId, inputEvent))
    },
    hasTrustedIpcSender,
    DENIED
  )

  registerIpcHandler(
    IPC_CHANNELS.AI_VIEW_PASTE,
    (_event, request: unknown) => {
      const parsed = parseTabRequest(request)
      if (!parsed) return success(false)
      return success(pasteAiView(parsed.viewId))
    },
    hasTrustedIpcSender,
    DENIED
  )

  registerIpcHandler(
    IPC_CHANNELS.AI_VIEW_FOCUS,
    (_event, request: unknown) => {
      const parsed = parseTabRequest(request)
      if (!parsed) return success(false)
      return success(focusAiView(parsed.viewId))
    },
    hasTrustedIpcSender,
    DENIED
  )

  // Dar kapsamlı CDP aktarımları: renderer komut adı veya dosya yolu
  // gönderemez; yalnızca viewId + metin/görsel içeriği taşır. Hedef,
  // origin ve belge kilidi main process'te yeniden doğrulanır.
  registerIpcHandler(
    IPC_CHANNELS.AI_VIEW_CDP_INSERT_TEXT,
    async (_event, request: unknown) => {
      const parsed = parseCdpTextRequest(request)
      if (!parsed) {
        return success({ status: 'unsupported', reason: 'invalid_request' })
      }
      try {
        return success(await applyTextViaCdp(parsed))
      } catch (error) {
        Logger.warn('[AiViewCdp] insert text failed:', error)
        return success({ status: 'uncertain', reason: 'transfer_failed' })
      }
    },
    hasTrustedIpcSender,
    failure('unauthorized', 'Not authorized')
  )

  registerIpcHandler(
    IPC_CHANNELS.AI_VIEW_CDP_SET_IMAGE,
    async (_event, request: unknown) => {
      const parsed = parseCdpImageRequest(request)
      if (!parsed) {
        return success({ status: 'unsupported', reason: 'invalid_request' })
      }
      try {
        return success(await applyImageViaCdp(parsed))
      } catch (error) {
        Logger.warn('[AiViewCdp] set image failed:', error)
        return success({ status: 'uncertain', reason: 'transfer_failed' })
      }
    },
    hasTrustedIpcSender,
    failure('unauthorized', 'Not authorized')
  )

  registerIpcHandler(
    IPC_CHANNELS.AI_VIEW_CDP_RELEASE_UPLOAD,
    (_event, request: unknown) => {
      const parsed = parseCdpReleaseRequest(request)
      if (!parsed) return success(false)
      return success(releaseCdpUpload(parsed.uploadToken, parsed.disposition))
    },
    hasTrustedIpcSender,
    DENIED
  )

  ipcMain.on(IPC_CHANNELS.AI_VIEW_SYNC_HOST, (event, request: unknown) => {
    if (!hasTrustedIpcSender(event)) return
    const parsed = parseHostSyncRequest(request)
    if (!parsed) return
    syncAiViewHost(parsed.viewId, parsed.hostToken, parsed.bounds, parsed.visible)
  })

  registerIpcHandler(
    IPC_CHANNELS.AI_SELECTOR_DISCOVER,
    async (_event, hostname: unknown, options: unknown) => {
      try {
        const parsedOptions =
          options && typeof options === 'object' && !Array.isArray(options)
            ? {
                ...(() => {
                  const viewId = parseViewId((options as { viewId?: unknown }).viewId)
                  return viewId ? { viewId } : {}
                })(),
                ...(() => {
                  const submitMode = (options as { submitMode?: unknown }).submitMode
                  return typeof submitMode === 'string' && VALID_SUBMIT_MODES.has(submitMode)
                    ? { submitMode }
                    : {}
                })(),
                ...(Array.isArray((options as { missingFields?: unknown }).missingFields)
                  ? {
                      missingFields: (
                        (options as { missingFields: unknown[] }).missingFields ?? []
                      ).filter(
                        (field): field is 'input' | 'button' =>
                          field === 'input' || field === 'button'
                      )
                    }
                  : {}),
                ...(() => {
                  const parsePreserved = (value: unknown) => {
                    if (!value || typeof value !== 'object' || Array.isArray(value)) {
                      return null
                    }
                    const selector = (value as { selector?: unknown }).selector
                    if (typeof selector !== 'string' || !selector.trim()) return null
                    const trimmedSelector = selector.trim().slice(0, 2000)
                    if (!trimmedSelector || !isPersistableSelector(trimmedSelector)) return null
                    const rawCandidates = (value as { candidates?: unknown }).candidates
                    const candidates = Array.isArray(rawCandidates)
                      ? rawCandidates
                          .filter((candidate): candidate is string => typeof candidate === 'string')
                          .map((candidate) => candidate.trim())
                          .filter(
                            (candidate) =>
                              candidate.length > 0 &&
                              candidate.length <= 2000 &&
                              isPersistableSelector(candidate)
                          )
                          .slice(0, 12)
                      : undefined
                    const rawFingerprint = (value as { fingerprint?: unknown }).fingerprint
                    const fingerprint = sanitizeFingerprint(rawFingerprint)
                    if (rawFingerprint !== undefined && rawFingerprint !== null && !fingerprint) {
                      return null
                    }
                    return {
                      selector: trimmedSelector,
                      ...(candidates ? { candidates } : {}),
                      ...(fingerprint ? { fingerprint } : {})
                    }
                  }
                  const preservedInput = parsePreserved(
                    (options as { preservedInput?: unknown }).preservedInput
                  )
                  const preservedButton = parsePreserved(
                    (options as { preservedButton?: unknown }).preservedButton
                  )
                  return {
                    ...(preservedInput ? { preservedInput } : {}),
                    ...(preservedButton ? { preservedButton } : {})
                  }
                })()
              }
            : undefined
        return success(await discoverSelectorsForHost(hostname, parsedOptions))
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        Logger.warn('[SelectorDiscovery] automatic discovery failed:', message)
        return failure('internal_error', 'discovery_failed')
      }
    },
    hasTrustedIpcSender,
    failure('unauthorized', 'Not authorized')
  )

  watchForRendererReloads()
}

/**
 * Treats a main-frame navigation of the main window as "every host let go".
 *
 * The managed views live in this process, so they outlive the renderer that
 * positions them. A reload (Vite in development, a crash recovery in a packaged
 * build) replaces that renderer without running one of its cleanups, which
 * leaves `hostToken` pointing at a host that no longer exists — and since
 * `AI_VIEW_SYNC_HOST` is fire-and-forget with no acknowledgement, the new
 * renderer's first rectangle is dropped against that stale owner and nothing
 * ever re-sends it. The view then keeps painting the previous rectangle, which
 * is invisible to the DOM underneath it and therefore also unfixable by hand:
 * it covers the divider, so no event can reach the code that would move it.
 *
 * Bound per window rather than per main-window reference so a recreated window
 * is watched too; the identity check filters out the picker windows, which share
 * the `BrowserWindow` class and would otherwise be treated as the renderer that
 * owns the AI panels.
 */
const watchedRendererWindows = new WeakSet<BrowserWindow>()

function watchWindowForRendererReloads(window: BrowserWindow): void {
  if (watchedRendererWindows.has(window)) return
  watchedRendererWindows.add(window)
  window.webContents.on('did-start-navigation', (_navigation, _url, isInPlace, isMainFrame) => {
    // In-place navigations (`#hash` changes) keep the same document, so the
    // React tree and its hosts survive them.
    if (!isMainFrame || isInPlace) return
    // `browser-window-created` fires from inside the constructor, before
    // `createWindow` has published the instance — but by the time anything
    // navigates it has, so this comparison is only meaningful here.
    if (getMainWindow() !== window) return
    releaseAllAiViewHosts()
    // The toast mirror belongs to the document that owned the store. The
    // replacement renderer starts empty, so the old stack must not stay on
    // top of the AI page.
    resetToastOverlayForRendererReload()
  })
}

let rendererReloadListener: ((event: unknown, window: BrowserWindow) => void) | null = null

function watchForRendererReloads(): void {
  if (rendererReloadListener) return
  rendererReloadListener = (_event, window) => {
    watchWindowForRendererReloads(window)
  }
  app.on('browser-window-created', rendererReloadListener)
  // A window created before this registration (for example in a future
  // startup order or a reused module instance) must still be watched.
  const existingWindow = getMainWindow()
  if (existingWindow && !existingWindow.isDestroyed()) {
    watchWindowForRendererReloads(existingWindow)
  }
}

/** Called from the app cleanup chain so no managed WebContents outlives the window. */
export async function disposeAiViewHandlers(): Promise<void> {
  if (rendererReloadListener) {
    if (typeof app.off === 'function') app.off('browser-window-created', rendererReloadListener)
    else if (typeof app.removeListener === 'function') {
      app.removeListener('browser-window-created', rendererReloadListener)
    }
    rendererReloadListener = null
  }
  detachAiViewEventSink?.()
  detachAiViewEventSink = null
  setAiViewEventSink(null)
  await destroyAllAiViews()
  await cleanupAllCdpUploads()
}
