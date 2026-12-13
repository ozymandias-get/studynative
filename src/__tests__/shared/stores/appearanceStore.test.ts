/**
 * Tests for src/shared/stores/appearanceStore.ts
 *
 * Zustand store with persist middleware. Controls UI appearance:
 * panel layout, selection colour and focus mode.
 */
import { useAppearance } from '@shared/stores/appearanceStore'

import { beforeEach, describe, expect, it } from 'vitest'

beforeEach(() => {
  window.localStorage.clear()
  useAppearance.persist.clearStorage()
  useAppearance.setState({
    selectionColor: '#EAB308',
    isLayoutSwapped: false,
    focusMode: null
  })
})

/**
 * Starts from a settled adapter and a known fixture. Any earlier `setState`
 * leaves a debounced pending write that `getItem` prefers over disk, so
 * rehydrate once, then `clearStorage` (which also drops the pending entry)
 * before writing the payload the case wants to load.
 */
const rehydrateWith = async (state: Record<string, unknown>) => {
  await useAppearance.persist.rehydrate()
  window.localStorage.clear()
  useAppearance.persist.clearStorage()
  window.localStorage.setItem('appearance-storage', JSON.stringify({ state, version: 0 }))
  await useAppearance.persist.rehydrate()
}

describe('appearanceStore', () => {
  describe('removed background settings', () => {
    // The ambient glow was removed with its settings. `merge` used to spread the
    // whole persisted entry over the current state, which re-hydrated `bgMode`
    // and `bgSolidColor` as untyped properties nothing reads — keeping a removed
    // feature alive in memory on every install that had ever saved them.
    beforeEach(async () => {
      // The debounced adapter's `getItem` prefers a *pending* write over what is
      // on disk (see `storeUtils`), so any `setState` left a queued write that
      // would shadow the fixture written below. Rehydrating once flushes that
      // queue and starts each case from a known-settled storage.
      await useAppearance.persist.rehydrate()
      window.localStorage.clear()
      useAppearance.persist.clearStorage()
    })

    const persistEntry = (extra: Record<string, unknown>) =>
      window.localStorage.setItem(
        'appearance-storage',
        JSON.stringify({
          state: {
            selectionColor: '#ff0000',
            isLayoutSwapped: true,
            visibleTools: {},
            visibleModels: {},
            ...extra
          },
          version: 0
        })
      )

    it('does not re-hydrate the removed background settings', async () => {
      persistEntry({ bgMode: 'ambient', bgSolidColor: '#123456' })
      await useAppearance.persist.rehydrate()

      const state = useAppearance.getState()
      expect(state).not.toHaveProperty('bgMode')
      expect(state).not.toHaveProperty('bgSolidColor')
    })

    it('does not re-hydrate the removed theme preference', async () => {
      persistEntry({ theme: 'light', themeMode: 'light' })
      await useAppearance.persist.rehydrate()

      expect(useAppearance.getState()).not.toHaveProperty('theme')
      expect(useAppearance.getState()).not.toHaveProperty('themeMode')
    })

    it('still re-hydrates the settings that remain', async () => {
      persistEntry({ bgMode: 'solid', bgSolidColor: '#123456' })
      await useAppearance.persist.rehydrate()

      const state = useAppearance.getState()
      expect(state.selectionColor).toBe('#ff0000')
      expect(state.isLayoutSwapped).toBe(true)
    })

    it('ignores the removed dock opacity, scale and icon-limit values', async () => {
      persistEntry({
        bottomBarOpacity: 0.15,
        bottomBarScale: 1.3,
        bottomBarMaxIcons: 42
      })
      await useAppearance.persist.rehydrate()

      const state = useAppearance.getState()
      expect(state).not.toHaveProperty('bottomBarOpacity')
      expect(state).not.toHaveProperty('bottomBarScale')
      expect(state).not.toHaveProperty('bottomBarMaxIcons')
      // The rest of the profile is preserved.
      expect(state.selectionColor).toBe('#ff0000')
      expect(state.isLayoutSwapped).toBe(true)
    })

    it('does not re-hydrate the removed dock tool and model visibility maps', async () => {
      persistEntry({
        visibleTools: { 'tool-gemini-web': false },
        visibleModels: { poe: false }
      })
      await useAppearance.persist.rehydrate()

      const state = useAppearance.getState()
      expect(state).not.toHaveProperty('visibleTools')
      expect(state).not.toHaveProperty('visibleModels')
      expect(state.selectionColor).toBe('#ff0000')
      expect(state.isLayoutSwapped).toBe(true)
    })
  })

  describe('layout swap', () => {
    it('sets and toggles the layout swap', () => {
      useAppearance.getState().setIsLayoutSwapped(true)
      expect(useAppearance.getState().isLayoutSwapped).toBe(true)

      useAppearance.getState().toggleLayoutSwap()
      expect(useAppearance.getState().isLayoutSwapped).toBe(false)
      useAppearance.getState().toggleLayoutSwap()
      expect(useAppearance.getState().isLayoutSwapped).toBe(true)
    })
  })

  describe('focus mode', () => {
    it('stays transient across hydration', async () => {
      await rehydrateWith({ focusMode: 'pdf' })

      expect(useAppearance.getState().focusMode).toBeNull()
    })

    it('sets, clears and toggles focus mode', () => {
      useAppearance.getState().setFocusMode('pdf')
      expect(useAppearance.getState().focusMode).toBe('pdf')

      useAppearance.getState().setFocusMode('ai')
      expect(useAppearance.getState().focusMode).toBe('ai')

      useAppearance.getState().setFocusMode(null)
      expect(useAppearance.getState().focusMode).toBeNull()

      useAppearance.getState().toggleFocusMode('pdf')
      expect(useAppearance.getState().focusMode).toBe('pdf')

      useAppearance.getState().toggleFocusMode('pdf')
      expect(useAppearance.getState().focusMode).toBeNull()
    })
  })
})
