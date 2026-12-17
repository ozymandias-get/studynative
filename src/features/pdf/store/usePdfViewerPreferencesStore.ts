import type { Dispatch, SetStateAction } from 'react'
import { create } from 'zustand'

interface PdfViewerPreferencesState {
  /**
   * Counter used by Reload to start a fresh document lifecycle. Kept above the
   * workspace/focus split so a focus transition does not reset it.
   */
  viewerReloadKey: number
  isPanMode: boolean
  /** Wheel turns the page when true; free continuous scrolling when false. */
  isWheelPageTurnEnabled: boolean
  isThumbnailRailOpen: boolean
  setViewerReloadKey: Dispatch<SetStateAction<number>>
  setPanMode: (value: boolean) => void
  togglePanMode: () => void
  setWheelPageTurnEnabled: (value: boolean) => void
  toggleWheelPageTurn: () => void
  setThumbnailRailOpen: (value: boolean) => void
  toggleThumbnailRail: () => void
}

/**
 * Singleton viewer preferences shared by the workspace and focus-mode PDF
 * surfaces.
 *
 * Focus mode replaces `MainWorkspace` instead of stacking a second native view
 * host underneath it, so the PDF viewer unmounts and remounts. Preferences that
 * used to live in component-local `useState` would reset on that transition;
 * keeping them here makes them survive the swap while still returning defaults
 * for a fresh app session.
 */
export const usePdfViewerPreferencesStore = create<PdfViewerPreferencesState>((set) => ({
  viewerReloadKey: 0,
  isPanMode: false,
  isWheelPageTurnEnabled: true,
  isThumbnailRailOpen: false,
  setViewerReloadKey: (action) =>
    set((state) => ({
      viewerReloadKey: typeof action === 'function' ? action(state.viewerReloadKey) : action
    })),
  setPanMode: (value) => set({ isPanMode: value }),
  togglePanMode: () => set((state) => ({ isPanMode: !state.isPanMode })),
  setWheelPageTurnEnabled: (value) => set({ isWheelPageTurnEnabled: value }),
  toggleWheelPageTurn: () =>
    set((state) => ({ isWheelPageTurnEnabled: !state.isWheelPageTurnEnabled })),
  setThumbnailRailOpen: (value) => set({ isThumbnailRailOpen: value }),
  toggleThumbnailRail: () => set((state) => ({ isThumbnailRailOpen: !state.isThumbnailRailOpen }))
}))

export function resetPdfViewerPreferences(): void {
  usePdfViewerPreferencesStore.setState({
    viewerReloadKey: 0,
    isPanMode: false,
    isWheelPageTurnEnabled: true,
    isThumbnailRailOpen: false
  })
}
