import { useCallback, useRef } from 'react'

interface UseTabStripRovingOptions<T extends { id: string }> {
  visibleTabs: T[]
  activeTabId: string
  onSetActiveTab: (tabId: string) => void
  /**
   * When a tab nests another control (the AI close button), keys pressed inside
   * that control must not navigate the strip. PDF tabs keep the close control
   * outside the tab, so they leave this false.
   */
  requireDirectTabTarget?: boolean
  /** Resolves the focusable element for a tab; defaults to the registered refs. */
  getTabElement?: (tabId: string, index: number) => HTMLElement | null
}

/**
 * WAI-ARIA tabs roving tabindex: the active tab is the single tab stop and
 * ArrowLeft/ArrowRight/Home/End move focus and activation along the strip.
 */
export function useTabStripRoving<T extends { id: string }>({
  visibleTabs,
  activeTabId,
  onSetActiveTab,
  requireDirectTabTarget: shouldRequireDirectTabTarget = false,
  getTabElement
}: UseTabStripRovingOptions<T>) {
  const tabButtonRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const setTabButtonRef = useCallback((element: HTMLButtonElement | null, tabId: string) => {
    if (element) {
      tabButtonRefs.current.set(tabId, element)
      return
    }
    tabButtonRefs.current.delete(tabId)
  }, [])

  const handleRowKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (
        event.key !== 'ArrowLeft' &&
        event.key !== 'ArrowRight' &&
        event.key !== 'Home' &&
        event.key !== 'End'
      ) {
        return
      }
      if (visibleTabs.length === 0) return

      const target = event.target
      if (!(target instanceof Element)) return
      const targetTab = target.closest('[role="tab"]')
      if (!targetTab || !event.currentTarget.contains(targetTab)) return
      if (shouldRequireDirectTabTarget && target !== targetTab) return

      event.preventDefault()

      // Navigate from the tab that currently has focus, not from the active
      // tab: when the active tab is hidden in the overflow menu its index is
      // -1 and an arrow key would jump to the wrong edge of the strip.
      const focusedTabId = targetTab.getAttribute('data-tab-id')
      let currentIndex = focusedTabId ? visibleTabs.findIndex((tab) => tab.id === focusedTabId) : -1
      if (currentIndex === -1) {
        currentIndex = visibleTabs.findIndex((tab) => tab.id === activeTabId)
      }
      if (currentIndex === -1) currentIndex = 0

      let nextIndex: number
      if (event.key === 'Home') {
        nextIndex = 0
      } else if (event.key === 'End') {
        nextIndex = visibleTabs.length - 1
      } else {
        const isRtl =
          typeof document !== 'undefined' &&
          (document.documentElement.dir === 'rtl' ||
            window.getComputedStyle(targetTab).direction === 'rtl')
        const forwardKey = isRtl ? 'ArrowLeft' : 'ArrowRight'
        const step = event.key === forwardKey ? 1 : -1
        nextIndex = Math.max(0, Math.min(visibleTabs.length - 1, currentIndex + step))
      }

      const nextTab = visibleTabs[nextIndex]
      if (!nextTab) return
      onSetActiveTab(nextTab.id)
      const element =
        getTabElement?.(nextTab.id, nextIndex) ?? tabButtonRefs.current.get(nextTab.id) ?? null
      element?.focus()
    },
    [visibleTabs, activeTabId, onSetActiveTab, shouldRequireDirectTabTarget, getTabElement]
  )

  return { setTabButtonRef, handleRowKeyDown }
}
