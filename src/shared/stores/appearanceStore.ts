import { create } from 'zustand'
import { persist } from 'zustand/middleware'

import { createDebouncedStorageAdapter } from './storeUtils'

type FocusMode = 'pdf' | 'ai' | null

const HEX_COLOR_PATTERN = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i

function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_COLOR_PATTERN.test(value)
}

const DEFAULT_ACCENT_COLOR = '#7b84ff'

interface AppearanceState {
  selectionColor: string
  setSelectionColor: (color: string) => void
  accentColor: string
  setAccentColor: (color: string) => void
  isLayoutSwapped: boolean
  setIsLayoutSwapped: (isLayoutSwapped: boolean) => void
  toggleLayoutSwap: () => void
  // Transient focus mode (NOT persisted). When set, the matching panel
  // (PDF or AI) takes over the full screen until the user exits.
  focusMode: FocusMode
  setFocusMode: (mode: FocusMode) => void
  toggleFocusMode: (mode: Exclude<FocusMode, null>) => void
}

export const useAppearance = create<AppearanceState>()(
  persist<AppearanceState, [], [], Partial<AppearanceState>>(
    (set) => ({
      selectionColor: '#EAB308',
      setSelectionColor: (color) => {
        if (!isValidHexColor(color)) return
        set({ selectionColor: color })
      },
      accentColor: DEFAULT_ACCENT_COLOR,
      setAccentColor: (color) => set({ accentColor: color }),
      isLayoutSwapped: false,
      setIsLayoutSwapped: (isLayoutSwapped) => set({ isLayoutSwapped }),
      toggleLayoutSwap: () => set((state) => ({ isLayoutSwapped: !state.isLayoutSwapped })),

      focusMode: null,
      setFocusMode: (mode) => set({ focusMode: mode }),
      toggleFocusMode: (mode) =>
        set((state) => ({ focusMode: state.focusMode === mode ? null : mode }))
    }),
    {
      name: 'appearance-storage',
      storage: createDebouncedStorageAdapter<Partial<AppearanceState>>(300),
      partialize: (state) => ({
        selectionColor: state.selectionColor,
        accentColor: state.accentColor,
        isLayoutSwapped: state.isLayoutSwapped
      }),
      /**
       * Re-hydrates only the fields this store still owns (the same three
       * `partialize` writes), never a spread of the whole persisted entry.
       *
       * Older profiles carry removed keys on disk — the ambient glow
       * (`bgMode`, `bgSolidColor`), the old dock preferences
       * (`bottomBarOpacity`, `bottomBarScale`, `bottomBarMaxIcons`,
       * `visibleTools`, `visibleModels`), the removed colour-theme preference
       * (`themeMode`, plus the pre-HeroUI `theme` key), and the transient
       * `focusMode`. An allowlist drops all of them by construction, where a
       * denylist would re-hydrate any future removed key as an untyped property
       * nothing reads. The removed keys stay on disk until the next normal
       * persist write: rewriting the entry during hydration would need
       * `version` + `migrate`, and `migrate` marking the state dirty makes the
       * persist middleware write back — including after `settingsSync` restores
       * state from the main process, which is a restore that must not re-persist.
       *
       * Values come from disk, so they are validated: a wrong-typed
       * `selectionColor` / `accentColor` / `isLayoutSwapped` keeps the current
       * value. A stored theme preference is simply ignored, never applied.
       */
      merge: (persistedState, currentState) => {
        const persisted = persistedState as
          | {
              selectionColor?: unknown
              accentColor?: unknown
              isLayoutSwapped?: unknown
            }
          | undefined
          | null
        return {
          ...currentState,
          selectionColor: isValidHexColor(persisted?.selectionColor)
            ? persisted.selectionColor
            : currentState.selectionColor,
          accentColor: isValidHexColor(persisted?.accentColor)
            ? persisted.accentColor
            : currentState.accentColor,
          isLayoutSwapped:
            typeof persisted?.isLayoutSwapped === 'boolean'
              ? persisted.isLayoutSwapped
              : currentState.isLayoutSwapped
        }
      }
    }
  )
)
