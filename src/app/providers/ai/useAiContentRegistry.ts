import type { AiContentController } from '@shared-core/types/aiContent'

import { useCallback, useReducer, useRef } from 'react'

/**
 * Maps a tab id to the controller for its managed remote view.
 *
 * The controller itself is main-process backed; this registry only decides
 * which tab the automation / messaging consumers are allowed to talk to.
 */
export function useAiContentRegistry(activeTabId: string) {
  const contentControllersRef = useRef<Record<string, AiContentController>>({})
  const activeTabIdRef = useRef(activeTabId)
  // Only an active-tab presence change bumps this revision. The boolean is
  // then derived synchronously from the map and the activeTabId prop, so
  // switching tabs and background registrations stay render-safe.
  const [, forceContentUpdate] = useReducer((revision: number) => revision + 1, 0)
  activeTabIdRef.current = activeTabId

  const registerContent = useCallback(
    (id: string, controller: AiContentController | null, expected?: AiContentController) => {
      const prev = contentControllersRef.current
      if (prev[id] === controller) {
        return
      }

      const hadContent = Boolean(prev[id])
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

      if (id === activeTabIdRef.current && hadContent !== Boolean(prev[id])) {
        forceContentUpdate()
      }
    },
    []
  )

  const getContentController = useCallback((tabId?: string): AiContentController | null => {
    return contentControllersRef.current[tabId || activeTabIdRef.current] || null
  }, [])

  // The answer is scoped to the active tab, so an alive background tab cannot
  // enable actions that would address a different tab. Sleeping hosts do not
  // register a controller at all (see `useManagedContentView`).
  const hasActiveContent = Boolean(contentControllersRef.current[activeTabId])

  return {
    registerContent,
    getContentController,
    hasActiveContent
  }
}
