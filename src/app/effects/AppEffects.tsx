import { SYSTEM_UPDATE_KEY, UPDATE_CHECK_STALE_TIME_MS } from '@platform/electron/api/useSystemApi'

import { getStorageItem, removeStorageItem, setStorageItem } from '@shared/hooks/localStorageUtils'
import { getElectronApi } from '@shared/lib/electronApi'
import { getAccentForegroundColor, hexToRgba } from '@shared/lib/uiUtils'
import { useAppearance } from '@shared/stores/appearanceStore'
import { DEFAULT_LANGUAGE, LANGUAGES, useLanguage } from '@shared/stores/languageStore'

import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

const UPDATE_CHECK_DELAY_MS = 5000
const LEGACY_STORAGE_CLEANUP_KEY = 'studynative_legacy_storage_cleanup_v1'
const LEGACY_STORAGE_KEYS = [
  'useCustomPdfEngine',
  'ocr-storage',
  'has_seen_tour_v1',
  'tutorial-storage',
  'textInputMode',
  'typingSpeed'
] as const

function applyLanguage(lng: string) {
  const langConfig = LANGUAGES[lng] || LANGUAGES[DEFAULT_LANGUAGE]
  document.documentElement.dir = langConfig?.dir || 'ltr'
  document.documentElement.lang = lng
}

function applySelectionColorTheme(color: string) {
  const root = document.documentElement
  root.style.setProperty('--selection-color-strong', hexToRgba(color, 0.7))
  /* The user's hue with no alpha baked in, so a surface that wants a translucent
     selection derives its own alpha from it instead of inheriting whichever of the
     opaque tokens above happens to suit its background. The PDF text layer is the
     first such consumer: it paints the tint over the canvas's own glyphs, so its
     alpha has to be chosen for legibility over arbitrary page content rather than
     for a themed UI surface. Nothing here is a new preference — the value is the
     same `selectionColor` the rest of this function already reads. */
  root.style.setProperty('--selection-color-source', color)
}

function applyAccentColorTheme(color: string) {
  const root = document.documentElement
  root.style.setProperty('--accent', color)
  root.style.setProperty('--accent-foreground', getAccentForegroundColor(color))
}

function AppEffects() {
  const queryClient = useQueryClient()
  const language = useLanguage((state) => state.language)
  const selectionColor = useAppearance((state) => state.selectionColor)
  const accentColor = useAppearance((state) => state.accentColor)

  useEffect(() => {
    applyLanguage(language)
  }, [language])

  useEffect(() => {
    applySelectionColorTheme(selectionColor)
  }, [selectionColor])

  useEffect(() => {
    applyAccentColorTheme(accentColor)
  }, [accentColor])

  // Trigger the startup update check once, after the shell has settled. The
  // update hook itself only observes this shared query cache.
  useEffect(() => {
    const timer = setTimeout(() => {
      const api = getElectronApi()
      if (!api) return
      void queryClient.prefetchQuery({
        queryKey: SYSTEM_UPDATE_KEY,
        queryFn: () => api.checkForUpdates(),
        staleTime: UPDATE_CHECK_STALE_TIME_MS
      })
    }, UPDATE_CHECK_DELAY_MS)
    return () => clearTimeout(timer)
  }, [queryClient])

  // Remove legacy keys from removed experiments/features once per profile.
  // `ocr-storage` is left behind on disks that ran a version with the local
  // OCR integration. The tutorial keys belong to the removed usage-guide
  // system; `textInputMode` and `typingSpeed` belonged to the removed Human
  // Typing setting. Removing them is idempotent and touches nothing else the
  // user has stored.
  useEffect(() => {
    if (getStorageItem(LEGACY_STORAGE_CLEANUP_KEY) === 'true') return
    for (const key of LEGACY_STORAGE_KEYS) removeStorageItem(key)
    setStorageItem(LEGACY_STORAGE_CLEANUP_KEY, 'true')
  }, [])

  return null
}

export default AppEffects
