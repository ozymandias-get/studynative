import type { AiContentController } from '@shared-core/types/aiContent'

import { useCallback, useRef, useState } from 'react'

/**
 * Maps a tab id to the controller for its managed remote view.
 *
 * The controller itself is main-process backed; this registry only decides
 * which tab the automation / messaging consumers are allowed to talk to.
 */
export function useAiContentRegistry(activeTabId: string) {
  const contentControllersRef = useRef<Record<string, AiContentController>>({})
  const activeTabIdRef = useRef(activeTabId)
  // Monotonic revision, not the map size: replacing a controller or swapping
  // one tab for another can keep the count the same and still change whether
  // the active tab has content.
  const [contentRegistryRevision, setContentRegistryRevision] = useState(0)

  // Keep ref in sync with latest activeTabId without triggering callback recreation
  activeTabIdRef.current = activeTabId

  const registerContent = useCallback(
    (id: string, controller: AiContentController | null, expected?: AiContentController) => {
      const prev = contentControllersRef.current
      if (prev[id] === controller) {
        return
      }

      if (controller === null) {
        if (!(id in prev)) {
          return
        }
        if (expected && prev[id] !== expected) {
          return
        }
        delete prev[id]
      } else {
        prev[id] = controller
      }
      setContentRegistryRevision((revision) => revision + 1)
    },
    []
  )

  const getContentController = useCallback((tabId?: string): AiContentController | null => {
    return contentControllersRef.current[tabId || activeTabIdRef.current] || null
  }, [])

  // The revision is read below so recomputation tracks every registration
  // change, including a replacement that keeps the map size unchanged.
  const hasActiveContent =
    contentRegistryRevision >= 0 && Boolean(contentControllersRef.current[activeTabId])

  return {
    registerContent,
    getContentController,
    // The answer is scoped to the active tab, so an alive background tab cannot
    // enable actions that would address a different tab. Sleeping hosts do not
    // register a controller at all (see `useManagedContentView`).
    hasActiveContent
  }
}
