import type { AiContentController } from '@shared-core/types/aiContent'

import { BlurFade } from '@app/components/ui/blur-fade'
import { useToastActions } from '@app/providers'
import type { Tab } from '@app/providers/ai-context'
import { useAiContentHostActions, useAiSites } from '@app/providers/ai-context'
import { useManagedContentView } from '@shared/hooks/aiContent/useManagedContentView'
import { getElectronApi } from '@shared/lib/electronApi'
import { InlineSpinner } from '@shared/ui/components/primitives'
import AiSiteLoader from '@ui/components/AiSiteLoader'

import {
  type CSSProperties,
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import { useTranslation } from 'react-i18next'

import { useAiLifecycleSettings } from '../hooks/useAiLifecycleSettings'
import type { AiTabUrlRequest } from '../hooks/useAiViewSurfaceState'
import SleepPlaceholderView from './SleepPlaceholderView'
import {
  useAiSessionEntryUrl,
  useAiSessionSleep,
  useAiSessionStaleCheck
} from './useAiSessionContentView'

const AiErrorView = lazy(() => import('./AiErrorView'))

function normalizeNavigationUrl(url: string): string {
  try {
    return new URL(url).toString()
  } catch {
    return url
  }
}

interface AiSessionProps {
  tab: Tab
  isActive: boolean
  /**
   * True when this host lives on the surface the user is currently looking at.
   * Only the active surface may position the managed view, so a placeholder
   * that is still mounted behind a focus-mode animation cannot fight it.
   */
  isSurfaceActive: boolean
  /** True while a full-panel overlay (AI Home) is up. */
  isOverlayActive: boolean
  /**
   * True while a focus shell is above this host.
   *
   * The host may no longer position the view, but it must keep the *claim* long
   * enough to release it. A `WebContentsView` is not clipped or faded by the
   * DOM, so a surface that is animating out under the shell has to hand the
   * token over instead of letting it expire with its unmount — the surface that
   * took over is rejected while a stale token is held.
   */
  /** Last URL before cold unmount; must match current model (parent validates). */
  restoredUrl?: string
  /** One-shot "open this conversation" request coming from AI Home. */
  urlRequest?: AiTabUrlRequest
  /** Confirms the live view actually reached the requested navigation (or a newer one). */
  onUrlRequestHandled?: (tabId: string, nonce: number) => void
  onTabUrlRecorded?: (tabId: string, modelId: string, url: string) => void
  /** Reports the local sleep timer so the tab strip can show the sleeping state. */
  onSleepStateChange?: (tabId: string, isSleeping: boolean) => void
  /** True when this tab's view is currently asleep (placeholder shown). */
  isSleeping?: boolean
  /** Reports whether the guest has painted, so tab switching can skip the veil flash. */
  onReadyStateChange?: (tabId: string, isReady: boolean) => void
}

/**
 * One AI tab.
 *
 * The remote site is a `WebContentsView` owned by the main process; this
 * component contributes a sized placeholder and decides when that view may be on
 * screen. It never touches the remote page's internals, which is what lets a tab
 * switch, a sleep/wake cycle and a focus-mode handoff all be handled as geometry
 * changes instead of teardowns.
 */
const AiSession = memo(
  ({
    tab,
    isActive,
    isSurfaceActive,
    isOverlayActive,
    isSleeping: externalIsSleeping,
    restoredUrl,
    urlRequest,
    onUrlRequestHandled,
    onTabUrlRecorded,
    onSleepStateChange,
    onReadyStateChange
  }: AiSessionProps) => {
    const aiSites = useAiSites()
    const { registerContent } = useAiContentHostActions()
    const { t } = useTranslation()
    const { sleepTimeoutMs, isNeverSleepSite } = useAiLifecycleSettings()

    const siteConfig = aiSites[tab.modelId]

    const setSleepingForTab = useCallback(
      (nextIsSleeping: boolean) => {
        onSleepStateChange?.(tab.id, nextIsSleeping)
      },
      [onSleepStateChange, tab.id]
    )
    const { isSleeping, handleWakeUp } = useAiSessionSleep(
      isActive,
      sleepTimeoutMs,
      isNeverSleepSite,
      tab.modelId,
      externalIsSleeping === undefined
        ? undefined
        : { isSleeping: externalIsSleeping, setIsSleeping: setSleepingForTab }
    )

    const [entryOverride, setEntryOverride] = useState<{ url: string; seq: number } | null>(() =>
      urlRequest && urlRequest.modelId === tab.modelId
        ? { url: urlRequest.url, seq: urlRequest.nonce }
        : null
    )
    /**
     * Last one-shot request nonce this host saw.
     *
     * Kept apart from `entryOverride` because that state is cleared once the
     * navigation lands: the entry-generation key must not change then, or the
     * attach effect would run again and release the host for no reason.
     */
    const requestSeqRef = useRef(
      urlRequest && urlRequest.modelId === tab.modelId ? urlRequest.nonce : 0
    )
    interface PendingNavigation {
      url: string
      nonce: number
      /** URL the view was showing when main accepted this navigation. */
      startedFrom?: string
      /** Main accepted the load; renderer waits for the committed URL/loading outcome. */
      accepted: boolean
    }
    const pendingNavigationRef = useRef<PendingNavigation | null>(null)
    const [reportedUrl, setReportedUrl] = useState<string | undefined>(undefined)
    const reportedUrlRef = useRef<string | undefined>(undefined)
    const errorRef = useRef<string | null>(null)

    useEffect(() => {
      if (!urlRequest || urlRequest.modelId !== tab.modelId) return
      requestSeqRef.current = urlRequest.nonce
      pendingNavigationRef.current = {
        url: urlRequest.url,
        nonce: urlRequest.nonce,
        accepted: false
      }
      setEntryOverride((current) =>
        current?.seq === urlRequest.nonce ? current : { url: urlRequest.url, seq: urlRequest.nonce }
      )
      // The request is acknowledged by the parent only after the view commits
      // the navigation (or a newer one). Clearing it here lost the request on an
      // unmount or sleep that happened before the load even started.
    }, [tab.id, tab.modelId, urlRequest])

    const { entryUrl } = useAiSessionEntryUrl(
      tab.modelId,
      isSleeping,
      entryOverride?.url ?? restoredUrl,
      siteConfig?.url,
      requestSeqRef.current
    )
    // A page-settled stale probe is a guest operation with a 500 ms delay. Only
    // the surface the user is looking at may run it; during a focus-mode handoff
    // both hosts stay mounted for the exit animation, and running it twice used
    // to send the same navigation request to the same view twice.
    const { handlePageSettled } = useAiSessionStaleCheck(
      siteConfig?.url,
      isActive && isSurfaceActive
    )

    const canHostRemoteView = Boolean(siteConfig) && !isSleeping

    const reportNavigationUrl = useCallback(
      (url: string) => {
        reportedUrlRef.current = url
        setReportedUrl(url)
        onTabUrlRecorded?.(tab.id, tab.modelId, url)
      },
      [onTabUrlRecorded, tab.id, tab.modelId]
    )

    const registerInstance = useCallback(
      (instance: AiContentController | null, expected?: AiContentController) => {
        registerContent(tab.id, instance, expected)
      },
      [registerContent, tab.id]
    )

    const { showWarning } = useToastActions()
    const managed = useManagedContentView({
      viewId: tab.id,
      showWarning,
      source: { kind: 'ai-platform', modelId: tab.modelId },
      restoredUrl: entryUrl,
      modelId: tab.modelId,
      isEnabled: canHostRemoteView,
      // Ownership is deliberately NOT gated on `isActive`. Ownership answers
      // "which placeholder may position this view", and losing it while the view
      // is still on screen would leave nobody able to say `visible: false` — the
      // last rectangle would stay painted over whatever is now on top. Keeping
      // ownership lets an inactive tab hide itself, which is what makes AI Home
      // and tab switching clear the view instead of stranding it.
      isHostOwner: canHostRemoteView && isSurfaceActive,
      visible: canHostRemoteView && isActive && isSurfaceActive && !isOverlayActive,
      revealAfterFirstLoad: true,
      hideWhenError: true,
      onUrlChange: reportNavigationUrl,
      onPageSettled: handlePageSettled,
      registerContent: registerInstance
    })

    const { error, handleRetry, hasLoadedOnce, setHostElement } = managed
    const isReady = hasLoadedOnce && !error && !isSleeping
    errorRef.current = error

    useEffect(() => {
      onReadyStateChange?.(tab.id, isReady)
      return () => onReadyStateChange?.(tab.id, false)
    }, [isReady, onReadyStateChange, tab.id])

    const acknowledgePendingNavigation = useCallback(
      (nonce: number) => {
        const pending = pendingNavigationRef.current
        if (!pending || pending.nonce !== nonce) return
        // Clear only after the requested document reached the view (or the site
        // moved on to a newer URL). Clearing on acceptance made a sleep/unmount
        // before the commit restore the old conversation instead.
        pendingNavigationRef.current = null
        setEntryOverride(null)
        onUrlRequestHandled?.(tab.id, nonce)
      },
      [onUrlRequestHandled, tab.id]
    )

    const confirmPendingNavigation = useCallback(
      (url: string | undefined, currentError: string | null) => {
        const pending = pendingNavigationRef.current
        if (!pending?.accepted || currentError || !url) return
        const reported = normalizeNavigationUrl(url)
        if (reported === normalizeNavigationUrl(pending.url)) {
          acknowledgePendingNavigation(pending.nonce)
          return
        }
        if (pending.startedFrom && reported !== normalizeNavigationUrl(pending.startedFrom)) {
          // Redirects and canonical URL rewrites still mean the request was
          // consumed by the provider; only an unchanged old URL is not a commit.
          acknowledgePendingNavigation(pending.nonce)
        }
      },
      [acknowledgePendingNavigation]
    )

    useEffect(() => {
      confirmPendingNavigation(reportedUrl, error)
    }, [confirmPendingNavigation, error, reportedUrl])

    useEffect(() => {
      if (!error) return
      const pending = pendingNavigationRef.current
      if (!pending) return
      // A failed load must not leave the request looking accepted; the user's
      // explicit retry (or the next wake) may launch it again.
      pending.accepted = false
      pending.startedFrom = undefined
    }, [error])

    // A live view ignores `restoredUrl` on re-attach (the attach path only uses
    // it when it creates the view), so the one-shot request is applied here,
    // after the guest is actually mounted. Waiting for `hasLoadedOnce` removes
    // the race where the initial entry load overwrites a navigation issued
    // while the view was still being created.
    useEffect(() => {
      const pending = pendingNavigationRef.current
      if (
        !pending ||
        pending.accepted ||
        !isSurfaceActive ||
        isSleeping ||
        !canHostRemoteView ||
        !hasLoadedOnce
      ) {
        return
      }

      let isCancelled = false
      let retryTimer: ReturnType<typeof setTimeout> | null = null
      let cancelRetryWait: (() => void) | null = null
      const waitForRetry = () =>
        new Promise<void>((resolve) => {
          const finish = () => {
            retryTimer = null
            cancelRetryWait = null
            resolve()
          }
          cancelRetryWait = finish
          retryTimer = setTimeout(finish, 750)
        })
      const isCurrentRequest = () =>
        !isCancelled && pendingNavigationRef.current?.nonce === pending.nonce

      void (async () => {
        const api = getElectronApi()
        if (!api) return

        const loadPending = () =>
          api.aiView.loadUrl({ viewId: tab.id, url: pending.url }).catch(() => false)

        const currentUrl = await api.aiView.getUrl({ viewId: tab.id }).catch(() => null)
        if (!isCurrentRequest()) return

        if (
          !currentUrl ||
          normalizeNavigationUrl(currentUrl) !== normalizeNavigationUrl(pending.url)
        ) {
          let isLoaded = await loadPending()
          if (!isCurrentRequest()) return

          // One bounded retry for a transient failure. The request stays pending
          // on the second failure; a later wake/request can retry it, but this
          // effect must not spin.
          if (!isLoaded) {
            await waitForRetry()
            if (!isCurrentRequest()) return
            isLoaded = await loadPending()
            if (!isCurrentRequest()) return
          }

          if (!isLoaded) return
          // Acceptance is not completion. Keep the request (and the entry
          // override) until a reported URL proves the navigation committed, so
          // a sleep or host swap before then resumes this conversation rather
          // than the previous URL.
          pending.accepted = true
          pending.startedFrom = currentUrl ?? undefined
          confirmPendingNavigation(reportedUrlRef.current, errorRef.current)
          return
        }

        acknowledgePendingNavigation(pending.nonce)
      })()
      return () => {
        isCancelled = true
        if (retryTimer) clearTimeout(retryTimer)
        cancelRetryWait?.()
      }
    }, [
      acknowledgePendingNavigation,
      canHostRemoteView,
      confirmPendingNavigation,
      entryOverride?.seq,
      hasLoadedOnce,
      isSleeping,
      isSurfaceActive,
      tab.id
    ])

    const visibilityStyle = useMemo<CSSProperties>(
      () => ({
        visibility: isActive ? 'visible' : 'hidden',
        zIndex: isActive ? 1 : 0
      }),
      [isActive]
    )

    return (
      <div
        className="absolute inset-0 flex flex-col"
        style={visibilityStyle}
        inert={!isActive}
        aria-hidden={!isActive || undefined}
      >
        <div className="relative isolate flex min-h-0 flex-1 flex-col">
          {isSleeping ? (
            <SleepPlaceholderView
              onWakeUp={handleWakeUp}
              t={t}
              aiName={siteConfig?.displayName || siteConfig?.name || tab.modelId}
              iconKey={siteConfig?.icon || tab.modelId}
            />
          ) : (
            <div ref={setHostElement} className="h-full w-full flex-1" data-ai-view-host={tab.id} />
          )}

          {/*
            Keyed to the reveal gate, not to `isLoading`: `hasLoadedOnce` is
            exactly what keeps the native view hidden, so any moment the view is
            not on screen still shows its splash. Keying this to a transient
            loading flag left the panel with only its background whenever a
            redirect hop ended the flag before the first reveal.
          */}
          {!hasLoadedOnce && !error && isActive && !isSleeping && (
            <BlurFade duration={0.3} className="z-overlay absolute inset-0">
              <AiSiteLoader
                modelId={tab.modelId}
                iconKey={siteConfig?.icon}
                siteName={siteConfig?.displayName || siteConfig?.name}
              />
            </BlurFade>
          )}

          {error && isActive && !isSleeping && (
            <Suspense
              fallback={
                <div
                  role="status"
                  aria-busy="true"
                  aria-label={t('loading')}
                  className="bg-surface/80 z-overlay absolute inset-0 flex items-center justify-center"
                >
                  <InlineSpinner size="lg" className="text-accent" />
                </div>
              }
            >
              <AiErrorView error={error} onRetry={handleRetry} aiName={siteConfig?.displayName} />
            </Suspense>
          )}
        </div>
      </div>
    )
  }
)

AiSession.displayName = 'AiSession'

export default AiSession
