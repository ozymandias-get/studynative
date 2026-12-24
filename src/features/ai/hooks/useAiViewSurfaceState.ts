import { useAiLifecycleSettings } from '@features/ai/hooks/useAiLifecycleSettings'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

/**
 * Tab liveness for the AI panel, hoisted above the workspace / focus-mode split.
 *
 * Which tabs stay alive (the `maxAliveTabs` LRU) and what URL each tab was last
 * showing must survive a focus-mode switch. When that state lived inside the
 * panel component, entering focus mode unmounted it and every managed view had
 * to be rebuilt from scratch; keeping it here means a focus switch is purely a
 * geometry change.
 */

export interface AiTabUrlRequest {
  modelId: string
  url: string
  /** Monotonic id so the same URL can be requested again later. */
  nonce: number
}

export interface AiViewSurfaceState {
  /** Tabs that currently own a managed view, most-recently-used first. */
  aliveTabIds: string[]
  showHome: boolean
  showHideHome: {
    show: () => void
    hide: () => void
  }
  /**
   * Tabs with no live `AiSession` mounted, because they are not in the alive set.
   *
   * Presentation-only: it explains why a tab renders as a cold placeholder in the
   * strip. Teardown is *not* driven from here — the eviction itself is already
   * expressed by a tab leaving {@link aliveTabIds}, which is what
   * `useManagedViewRetirement` reconciles against the main process.
   */
  coldTabIds: Set<string>
  /**
   * Alive tabs whose main-process view was put to sleep after their idle
   * timeout. Kept above the workspace / focus-mode split so a surface remount
   * (focus enter/exit) does not wake every sleeping background tab.
   */
  sleepingTabIds: ReadonlySet<string>
  setTabSleeping: (tabId: string, isSleeping: boolean) => void
  recordTabUrl: (tabId: string, modelId: string, url: string) => void
  getRestoredUrl: (tabId: string, modelId: string) => string | undefined
  /**
   * One-shot navigation requests created by the home page. A session consumes
   * its request and loads the URL through the same attach/restore path used
   * when a tab is rebuilt, which keeps the request reliable for live, sleeping
   * and brand-new tabs alike.
   */
  tabUrlRequests: Record<string, AiTabUrlRequest | undefined>
  requestTabUrl: (tabId: string, modelId: string, url: string) => void
  /**
   * Clears the stored request. When `nonce` is supplied, a newer request for
   * the same tab is left untouched - an old async completion cannot delete it.
   */
  clearTabUrlRequest: (tabId: string, nonce?: number) => void
}

interface UseAiViewSurfaceStateOptions {
  tabIds: string[]
  activeTabId: string | null
  aiViewRequestNonce: number
}

function retainIds(
  current: ReadonlySet<string>,
  allowed: ReadonlySet<string>
): ReadonlySet<string> {
  if (current.size === 0) return current
  let next: Set<string> | null = null
  for (const id of current) {
    if (allowed.has(id)) continue
    next ??= new Set(current)
    next.delete(id)
  }
  return next ?? current
}

export function useAiViewSurfaceState({
  tabIds,
  activeTabId,
  aiViewRequestNonce
}: UseAiViewSurfaceStateOptions): AiViewSurfaceState {
  const { maxAliveTabs } = useAiLifecycleSettings()
  const [aliveTabIds, setAliveTabIds] = useState<string[]>(() => (activeTabId ? [activeTabId] : []))
  const [sleepingTabIds, setSleepingTabIds] = useState<ReadonlySet<string>>(() => new Set())
  const [isShowingHome, setIsShowingHome] = useState(() => tabIds.length === 0 || !activeTabId)
  const [tabUrlRequests, setTabUrlRequests] = useState<Record<string, AiTabUrlRequest | undefined>>(
    {}
  )
  const requestNonceRef = useRef(0)
  const urlCacheRef = useRef<Record<string, { url: string; modelId: string }>>({})

  const setTabSleeping = useCallback((tabId: string, isSleeping: boolean) => {
    setSleepingTabIds((current) => {
      if (current.has(tabId) === isSleeping) return current
      const next = new Set(current)
      if (isSleeping) next.add(tabId)
      else next.delete(tabId)
      return next
    })
  }, [])

  const recordTabUrl = useCallback((tabId: string, modelId: string, url: string) => {
    urlCacheRef.current[tabId] = { url, modelId }
  }, [])

  const getRestoredUrl = useCallback((tabId: string, modelId: string) => {
    const cached = urlCacheRef.current[tabId]
    if (!cached || cached.modelId !== modelId) return undefined
    return cached.url
  }, [])

  const requestTabUrl = useCallback((tabId: string, modelId: string, url: string) => {
    requestNonceRef.current += 1
    const nonce = requestNonceRef.current
    setTabUrlRequests((current) => ({ ...current, [tabId]: { modelId, url, nonce } }))
  }, [])

  const clearTabUrlRequest = useCallback((tabId: string, nonce?: number) => {
    setTabUrlRequests((current) => {
      const request = current[tabId]
      if (!request) return current
      if (nonce !== undefined && request.nonce !== nonce) return current
      const next = { ...current }
      delete next[tabId]
      return next
    })
  }, [])

  // Combine isShowingHome logic into one effect to avoid a cascade: when
  // activeTabId/tabIds change, two effects would fire separately and cause two
  // renders.
  useEffect(() => {
    if (tabIds.length === 0 || !activeTabId) {
      setIsShowingHome(true)
    } else if (aiViewRequestNonce > 0) {
      setIsShowingHome(false)
    }
  }, [tabIds.length, activeTabId, aiViewRequestNonce])

  useEffect(() => {
    const currentTabIds = new Set(tabIds)
    setTabUrlRequests((current) => {
      const stale = Object.keys(current).filter((id) => !currentTabIds.has(id))
      if (stale.length === 0) return current
      const next = { ...current }
      for (const id of stale) delete next[id]
      return next
    })
    setSleepingTabIds((current) => retainIds(current, currentTabIds))
  }, [tabIds])

  // A tab evicted from the alive set has no native view anymore; it is cold,
  // not sleeping. Prune here so revisiting it mounts/attaches normally.
  useEffect(() => {
    const alive = new Set(aliveTabIds)
    setSleepingTabIds((current) => retainIds(current, alive))
  }, [aliveTabIds])

  // Reconciles the alive set against the tab list on every change, including
  // when there is no active tab: a tab that was closed (or dropped by the LRU)
  // has to *leave* the set, otherwise its managed view would have no owner left
  // to retire it and would stay alive in the main process forever.
  //
  // The alive set is bounded by `maxAliveTabs`: these are the
  // `WebContentsView`s the setting exists to bound.
  useEffect(() => {
    const currentTabIds = new Set(tabIds)

    setAliveTabIds((prev) => {
      const survivors = prev.filter((id) => currentTabIds.has(id))
      const next: string[] =
        activeTabId && currentTabIds.has(activeTabId)
          ? [activeTabId, ...survivors.filter((id) => id !== activeTabId)]
          : survivors

      const cache = urlCacheRef.current
      for (const id of Object.keys(cache)) {
        if (!currentTabIds.has(id)) {
          delete cache[id]
        }
      }

      const boundedNext = next.slice(0, maxAliveTabs)

      const isUnchanged =
        boundedNext.length === prev.length && boundedNext.every((id, index) => id === prev[index])

      // Tab metadata changes (a rename, for example) re-run this effect without
      // changing which sessions are alive; preserving the reference avoids a
      // redundant render.
      return isUnchanged ? prev : boundedNext
    })
  }, [activeTabId, maxAliveTabs, tabIds])

  const show = useCallback(() => setIsShowingHome(true), [])
  const hide = useCallback(() => setIsShowingHome(false), [])
  const showHideHome = useMemo(() => ({ show, hide }), [show, hide])
  const coldTabIds = useMemo(() => {
    const aliveSet = new Set(aliveTabIds)
    return new Set(tabIds.filter((id) => !aliveSet.has(id)))
  }, [tabIds, aliveTabIds])

  return useMemo(
    () => ({
      aliveTabIds,
      showHome: isShowingHome,
      showHideHome,
      coldTabIds,
      sleepingTabIds,
      setTabSleeping,
      recordTabUrl,
      getRestoredUrl,
      tabUrlRequests,
      requestTabUrl,
      clearTabUrlRequest
    }),
    [
      aliveTabIds,
      isShowingHome,
      showHideHome,
      coldTabIds,
      sleepingTabIds,
      setTabSleeping,
      recordTabUrl,
      getRestoredUrl,
      tabUrlRequests,
      requestTabUrl,
      clearTabUrlRequest
    ]
  )
}
