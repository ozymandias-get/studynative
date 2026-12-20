import type { AiPlatform } from '@shared-core/types'
import type { AiContentController } from '@shared-core/types/aiContent'

import type { AiSendOptions } from '@features/ai'
import {
  createRecentAiWorkEntry,
  nowMs as diagNowMs,
  recordRecentAiWork,
  replaceRecentAiWork,
  roundMs as diagRoundMs,
  useAiSender
} from '@features/ai'

import type { AiSendResult, Tab } from '@app/providers/ai/types'
import { NO_SEND_RESULT } from '@app/providers/ai/types'
import { getElectronApi } from '@shared/lib/electronApi'
import { reportSuppressedError } from '@shared/lib/logger'

import { useCallback, useEffect, useMemo, useRef } from 'react'

import { waitForContentReadyForSend } from './aiContentSendReadiness'
import { toErrorToastKey } from './errorToastKey'

/**
 * İçerik hazırlık ve uçtan uca süreleri sonuca işler.
 *
 * `contentReadyMs` beklemesi `useAiSender`'ın `requestStartedAt`'inden **önce**
 * gerçekleşir; bu yüzden `totalMs`/`queueWaitMs` içinde görünmez ve ayrı bir
 * metrik olarak taşınır. `endToEndMs` ise kullanıcı gönderim eyleminin
 * başlangıcından (bu hazırlık dahil) sonuca kadar geçen süredir;
 * `contentReadyMs` onun içindedir ve ayrıca toplanmaz. Sonuç bir diagnostics
 * nesnesi getirmiyorsa (ör. `NO_SEND_RESULT` yedek sonucu) hiçbir şey
 * yapılmaz — paylaşılan sabit nesne mutate edilmez.
 */
function attachWebSendTimings(
  result: AiSendResult,
  contentReadyMs: number,
  endToEndMs: number
): AiSendResult {
  if (result.diagnostics) {
    result.diagnostics.timings.contentReadyMs = contentReadyMs
    result.diagnostics.timings.endToEndMs = endToEndMs
  }
  return result
}

const RECENT_URL_POLL_ATTEMPTS = 20
const RECENT_URL_POLL_INTERVAL_MS = 300

function waitForPoll(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve) => {
    if (signal?.aborted) {
      resolve()
      return
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    const onAbort = () => {
      if (timer !== undefined) clearTimeout(timer)
      resolve()
    }
    timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

/**
 * Records the conversation a send landed in.
 *
 * The pipeline resolves the URL before submitting, so a brand-new chat is still
 * on the provider's landing page at that point. A provisional entry is stored
 * immediately (the user should see the card right away) and swapped for the
 * real conversation URL once the provider navigates. The swap is a background
 * task: it never delays the send result or the home page.
 */
async function captureRecentAiWork(
  modelId: string,
  tabId: string | undefined,
  baselineUrl: string | undefined,
  readLiveUrl: () => string | undefined,
  documentName?: string,
  signal?: AbortSignal,
  isTabAlive?: () => boolean
): Promise<void> {
  const initialUrl = readLiveUrl() ?? baselineUrl
  const initialEntry = initialUrl
    ? createRecentAiWorkEntry(modelId, initialUrl, Date.now(), documentName)
    : null
  if (!initialEntry) return
  recordRecentAiWork(initialEntry)

  let finalUrl = initialEntry.url
  const api = getElectronApi()
  for (let attempt = 0; attempt < RECENT_URL_POLL_ATTEMPTS; attempt++) {
    await waitForPoll(RECENT_URL_POLL_INTERVAL_MS, signal)
    if (signal?.aborted) return
    if (isTabAlive && !isTabAlive()) return
    const currentUrl =
      tabId && api?.aiView?.getUrl
        ? ((await api.aiView.getUrl({ viewId: tabId }).catch(() => null)) ?? readLiveUrl())
        : readLiveUrl()
    if (signal?.aborted) return
    if (currentUrl && currentUrl !== initialEntry.url) {
      finalUrl = currentUrl
      break
    }
  }

  // The conversation stayed on the initial URL: the provisional entry already
  // has the right URL, so rewriting it would only churn persisted history.
  if (finalUrl === initialEntry.url) return
  if (signal?.aborted) return
  const finalEntry = createRecentAiWorkEntry(modelId, finalUrl, Date.now(), documentName)
  if (finalEntry) replaceRecentAiWork(initialEntry, finalEntry)
}

interface UseAiMessagingParams {
  getContentController: (tabId?: string) => AiContentController | null
  /** Reads the active tab, or undefined when there is none. */
  getActiveTab: () => Tab | undefined
  currentAI: string
  activeTabId: string
  autoSend: boolean
  aiRegistry: Record<string, AiPlatform>
  showWarning: (message: string, title?: string) => void
  openAiWorkspace: (modelId: string) => string | void
}

interface ContentSendContext {
  targetTab: Tab | undefined
  pinToken: symbol
  contentReadyMs: number
  endToEndStartedAt: number
}

interface PinnedSendTarget {
  tabId: string | undefined
  token: symbol
}

/**
 * Başarılı gönderim **sessizdir**.
 *
 * İçerik hedefe ulaştığında kullanıcı zaten sonucu kendi gözüyle görür: site
 * kutusunda mesaj belirir, taslak kuyruğu boşalır, panel kapanır. Ek bir
 * "Gönderildi!" balonu aynı olayı ikinci kez anlatır ve gönderim sırasında
 * ekranın köşesini kapatarak bir sonraki adımı gizler. Bu yüzden bu katman
 * yalnızca **hatayı** konuşur; başarı sessizdir.
 */
export function useAiMessaging({
  getContentController,
  getActiveTab,
  currentAI,
  activeTabId,
  autoSend: isAutoSend,
  aiRegistry,
  showWarning,
  openAiWorkspace
}: UseAiMessagingParams) {
  // The send target is pinned when preparation starts, not when readiness
  // resolves. Switching AI tabs while the content is loading must not redirect
  // the in-flight send (or its diagnostics/recording) to the new active tab.
  const pinnedTargetsRef = useRef<Map<symbol, PinnedSendTarget>>(new Map())
  const selectedPinTokenRef = useRef<symbol | null>(null)
  const sendTargetRef = useRef({ currentAI, activeTabId })
  sendTargetRef.current = { currentAI, activeTabId }
  const getSendTarget = useCallback(() => sendTargetRef.current, [])
  const mountedRef = useRef(true)
  const captureAbortControllersRef = useRef<Set<AbortController>>(new Set())

  useEffect(() => {
    mountedRef.current = true
    const controllers = captureAbortControllersRef.current
    return () => {
      mountedRef.current = false
      for (const controller of controllers) controller.abort()
      controllers.clear()
    }
  }, [])
  const contentRefProxy = useMemo(() => {
    const resolvePinned = (pinned: PinnedSendTarget): AiContentController | null =>
      pinned.tabId ? getContentController(pinned.tabId) : getContentController()
    return {
      get current(): AiContentController | null {
        const selectedToken = selectedPinTokenRef.current
        const selected = selectedToken ? pinnedTargetsRef.current.get(selectedToken) : undefined
        if (selected) return resolvePinned(selected)
        const latest = [...pinnedTargetsRef.current.values()].at(-1)
        return latest ? resolvePinned(latest) : getContentController()
      },
      isContentAlive(content: AiContentController): boolean {
        for (const pinned of pinnedTargetsRef.current.values()) {
          if (resolvePinned(pinned) === content) return true
        }
        return false
      }
    }
  }, [getContentController])
  const {
    sendTextToAI: rawSendText,
    sendImageToAI: rawSendImage,
    sendBulkToAI: rawSendBulk,
    cancelOngoing
  } = useAiSender(contentRefProxy, currentAI, isAutoSend, aiRegistry, activeTabId, getSendTarget)

  const pinTarget = useCallback((tabId: string | undefined): symbol => {
    const token = Symbol('ai-send-target')
    pinnedTargetsRef.current.set(token, { tabId, token })
    selectedPinTokenRef.current = token
    return token
  }, [])
  const releasePin = useCallback((token: symbol) => {
    pinnedTargetsRef.current.delete(token)
    if (selectedPinTokenRef.current === token) selectedPinTokenRef.current = null
  }, [])
  /**
   * Runs the synchronous start of one send with its own pin selected. The
   * content ref is read before the first await, so restoring the selection
   * immediately keeps concurrent prepares from redirecting this send.
   */
  const runWithPinnedTarget = useCallback(<T>(token: symbol, run: () => Promise<T>): Promise<T> => {
    const previous = selectedPinTokenRef.current
    selectedPinTokenRef.current = token
    let result: Promise<T>
    try {
      result = run()
    } catch (error) {
      if (selectedPinTokenRef.current === token) selectedPinTokenRef.current = previous
      return Promise.reject(error)
    }
    // Keep this pin selected until the whole async send settles, not just
    // until it starts: the content proxy is read again after the first await.
    return result.finally(() => {
      if (selectedPinTokenRef.current === token) selectedPinTokenRef.current = previous
    })
  }, [])

  /** `waitForContentReady` + ölçüm: ek IPC/log yok, yalnızca süre kaydı. */
  const waitForContentReadyMeasured = useCallback(
    async (getController: () => AiContentController | null, timeoutMs = 10_000) => {
      const readyStartedAt = diagNowMs()
      const isReady = await waitForContentReadyForSend(getController, timeoutMs)
      return { ready: isReady, contentReadyMs: diagRoundMs(diagNowMs() - readyStartedAt) }
    },
    []
  )

  /**
   * The part every site send shares: make sure a content controller exists,
   * wait for it, and freeze the tab and timings the send will report against.
   * Returns `null` after warning when the target never became ready.
   */
  const prepareContentSend = useCallback(
    async (notReadyMessage: string): Promise<ContentSendContext | null> => {
      // Uçtan uca ölçümün başlangıcı: içerik hazırlığı (`contentReadyMs`) bu
      // sürenin parçasıdır ve ayrıca toplanmaz.
      const endToEndStartedAt = diagNowMs()

      // For content-based models, ensure a content instance is available.
      // In normal split view, the user may not have an AI tab open yet.
      let targetTab = getActiveTab()
      let targetTabId = targetTab?.id
      const targetController = targetTabId
        ? getContentController(targetTabId)
        : getContentController()
      if (!targetController) {
        const openedTabId = openAiWorkspace(currentAI)
        const activeAfterOpen = getActiveTab()
        if (openedTabId) {
          targetTabId = openedTabId
          targetTab =
            activeAfterOpen?.id === openedTabId
              ? activeAfterOpen
              : { id: openedTabId, modelId: currentAI }
        } else {
          // `openAiWorkspace` updates the tab refs synchronously; read the tab
          // that was just activated before pinning it.
          targetTab = activeAfterOpen
          targetTabId = activeAfterOpen?.id
        }
      }

      // `useAiSender` still closes over the previous render's target when
      // `openAiWorkspace` just opened a tab in the same call. Publish the
      // pinned target synchronously so diagnostics and the pipeline address
      // the tab this send will actually use.
      sendTargetRef.current = {
        currentAI: targetTab?.modelId ?? currentAI,
        activeTabId: targetTabId ?? ''
      }

      const pinToken = pinTarget(targetTabId)
      const getPinnedController = () =>
        targetTabId ? getContentController(targetTabId) : getContentController()

      const { ready: isReady, contentReadyMs } =
        await waitForContentReadyMeasured(getPinnedController)
      if (!isReady) {
        releasePin(pinToken)
        reportSuppressedError('useAiMessaging.waitForContent', {
          cause: new Error(notReadyMessage)
        })
        showWarning('error_webview_not_ready')
        return null
      }

      return { targetTab, pinToken, contentReadyMs, endToEndStartedAt }
    },
    [
      currentAI,
      getActiveTab,
      getContentController,
      openAiWorkspace,
      pinTarget,
      releasePin,
      showWarning,
      waitForContentReadyMeasured
    ]
  )

  const finalizeContentSend = useCallback(
    (
      rawResult: AiSendResult | null | undefined,
      context: ContentSendContext,
      options: AiSendOptions | undefined
    ): AiSendResult => {
      const result = attachWebSendTimings(
        rawResult ?? NO_SEND_RESULT,
        context.contentReadyMs,
        diagRoundMs(diagNowMs() - context.endToEndStartedAt)
      )
      if (result.success && mountedRef.current) {
        const controller = new AbortController()
        const controllers = captureAbortControllersRef.current
        controllers.add(controller)
        const targetTabId = context.targetTab?.id
        void captureRecentAiWork(
          context.targetTab?.modelId ?? currentAI,
          targetTabId,
          result.diagnostics?.currentUrl,
          () => getContentController(targetTabId)?.getURL?.(),
          options?.sourceDocument?.name,
          controller.signal,
          targetTabId ? () => getContentController(targetTabId) !== null : undefined
        ).finally(() => {
          controllers.delete(controller)
        })
      }
      if (!result.success && result.error !== 'cancelled') {
        showWarning(toErrorToastKey(result.error))
      }
      return result
    },
    [currentAI, getContentController, showWarning]
  )

  const sendTextToAI = useCallback(
    async (text: string, options?: AiSendOptions): Promise<AiSendResult> => {
      const context = await prepareContentSend('Content did not become ready in time')
      if (!context) return { success: false, error: 'webview_not_ready' }
      try {
        const result = await runWithPinnedTarget(context.pinToken, () => rawSendText(text, options))
        return finalizeContentSend(result, context, options)
      } finally {
        releasePin(context.pinToken)
      }
    },
    [finalizeContentSend, prepareContentSend, rawSendText, releasePin, runWithPinnedTarget]
  )

  const sendImageToAI = useCallback(
    async (imageData: string, options?: AiSendOptions): Promise<AiSendResult> => {
      const context = await prepareContentSend(
        'Content did not become ready in time for image send'
      )
      if (!context) return { success: false, error: 'webview_not_ready' }
      try {
        const result = await runWithPinnedTarget(context.pinToken, () =>
          rawSendImage(imageData, options)
        )
        return finalizeContentSend(result, context, options)
      } finally {
        releasePin(context.pinToken)
      }
    },
    [finalizeContentSend, prepareContentSend, rawSendImage, releasePin, runWithPinnedTarget]
  )

  /**
   * Tek mesajlık toplu gönderim: metin gövdesi + N görsel eki, tek prompt,
   * tek submit. Hedef sekme gönderim başında sabitlenir; gönderim sırasında
   * aktif sekme değişse bile içerik yanlış sekmeye gitmez.
   *
   * Bu, tek mesaj ilkesinin **yegane** uygulama noktasıdır: N ek, tek gövde,
   * tek submit. Sağlayıcı tek mesajda çoklu eki taşıyamıyorsa çağıran bunu
   * `bulk_not_supported` ile önceden reddeder (bkz. `bulkSendPlan`); burada
   * sessizce birden fazla mesaja bölme yapılmaz.
   */
  const sendBulkToAI = useCallback(
    async (imageDataUrls: string[], options?: AiSendOptions): Promise<AiSendResult> => {
      const context = await prepareContentSend('Content did not become ready in time for bulk send')
      if (!context) return { success: false, error: 'webview_not_ready' }
      if (!rawSendBulk) {
        releasePin(context.pinToken)
        return { success: false, error: 'bulk_not_supported' }
      }
      try {
        const result = await runWithPinnedTarget(context.pinToken, () =>
          rawSendBulk(imageDataUrls, options)
        )
        return finalizeContentSend(result, context, options)
      } finally {
        releasePin(context.pinToken)
      }
    },
    [finalizeContentSend, prepareContentSend, rawSendBulk, releasePin, runWithPinnedTarget]
  )

  return {
    sendTextToAI,
    sendImageToAI,
    sendBulkToAI,
    cancelOngoing
  }
}
