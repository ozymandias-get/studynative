import { STORAGE_KEYS } from '@shared/constants/storageKeys'
import { getStorageItem, removeStorageItem, setStorageItem } from '@shared/hooks/localStorageUtils'
import { ensureErrorMessage } from '@shared/lib/errorUtils'
import { Logger } from '@shared/lib/logger'

import i18next from 'i18next'
import { useEffect } from 'react'
import { create } from 'zustand'

interface LanguageInfo {
  code: string
  name: string
  nativeName: string
  flag: string
  dir: 'ltr' | 'rtl'
}

export const LANGUAGES: Record<string, LanguageInfo> = {
  en: {
    code: 'en',
    name: 'English',
    nativeName: 'English',
    flag: '\u{1F1EC}\u{1F1E7}',
    dir: 'ltr'
  },
  tr: {
    code: 'tr',
    name: 'Turkish',
    nativeName: 'Türkçe',
    flag: '\u{1F1F9}\u{1F1F7}',
    dir: 'ltr'
  }
} as const

export const DEFAULT_LANGUAGE = 'en'
const VALID_LANGUAGES = Object.keys(LANGUAGES)

interface LanguageState {
  language: string
  setLanguage: (lang: string) => Promise<void>
  languages: typeof LANGUAGES
  _requestSeq: number
  lastError: string | null
  isOnboardingDone: boolean
  completeOnboarding: () => void
}

/** Number of `setLanguage` calls whose i18next switch is still in flight. */
let pendingLanguageRequests = 0
/** The language requested by the most recent non-reset `setLanguage` call. */
let lastRequestedLanguage: string | null = null

export function getInitialLanguage(): string {
  const saved = getStorageItem(STORAGE_KEYS.APP_LANGUAGE)
  return saved && VALID_LANGUAGES.includes(saved) ? saved : DEFAULT_LANGUAGE
}

export function getInitialOnboardingDone(): boolean {
  return getStorageItem(STORAGE_KEYS.APP_LANGUAGE_ONBOARDING_DONE) === 'true'
}

const persistOnboardingDone = (isDone: boolean): boolean =>
  isDone
    ? setStorageItem(STORAGE_KEYS.APP_LANGUAGE_ONBOARDING_DONE, 'true')
    : removeStorageItem(STORAGE_KEYS.APP_LANGUAGE_ONBOARDING_DONE)

export const useLanguage = create<LanguageState>((set, get) => ({
  language: getInitialLanguage(),
  languages: LANGUAGES,
  _requestSeq: 0,
  lastError: null,
  isOnboardingDone: getInitialOnboardingDone(),
  setLanguage: async (newLang: string): Promise<void> => {
    if (!VALID_LANGUAGES.includes(newLang)) return
    const seq = get()._requestSeq + 1
    set({ _requestSeq: seq })
    pendingLanguageRequests += 1
    lastRequestedLanguage = newLang
    try {
      await i18next.changeLanguage(newLang)
      if (get()._requestSeq !== seq) return

      const isPersisted = setStorageItem(STORAGE_KEYS.APP_LANGUAGE, newLang)
      if (!isPersisted) {
        Logger.warn('LocalStorage language save failed')
        set({ lastError: 'Language preference could not be saved persistently' })
      }
      // A successful save also clears a stale error from an earlier failure;
      // a failed save keeps its error visible.
      set(isPersisted ? { language: newLang, lastError: null } : { language: newLang })
    } catch (error) {
      Logger.warn('Language change failed:', error)
      if (get()._requestSeq === seq) {
        // A failed switch must not leave this language pinned as the only
        // accepted `languageChanged` value; external changes would be ignored
        // for the rest of the session.
        if (lastRequestedLanguage === newLang) lastRequestedLanguage = null
        set({ lastError: ensureErrorMessage(error, 'Language change failed') })
      }
    } finally {
      pendingLanguageRequests = Math.max(0, pendingLanguageRequests - 1)
    }
  },
  completeOnboarding: () => {
    if (!persistOnboardingDone(true)) {
      Logger.warn('LocalStorage onboarding save failed')
    }
    set({ isOnboardingDone: true })
  }
}))

/** Syncs i18next language changes back to the Zustand store on first load. */
export function useLanguageInit() {
  useEffect(() => {
    const savedLang = getInitialLanguage()
    if (savedLang !== i18next.language) {
      void i18next.changeLanguage(savedLang).catch((error: unknown) => {
        Logger.warn('Initial language change failed:', error)
      })
    }
    const handleChange = (lng: string) => {
      const state = useLanguage.getState()
      // While setLanguage requests are in flight, the sequence-guarded write
      // in setLanguage owns the store update. After they settle, reject stale
      // languageChanged events from an older changeLanguage response.
      if (pendingLanguageRequests > 0 && state._requestSeq > 0) return
      if (
        state._requestSeq > 0 &&
        lastRequestedLanguage !== null &&
        lng !== lastRequestedLanguage
      ) {
        return
      }
      const nextLanguage = VALID_LANGUAGES.includes(lng) ? lng : DEFAULT_LANGUAGE
      if (state.language !== nextLanguage) {
        useLanguage.setState({ language: nextLanguage })
      }
    }
    i18next.on('languageChanged', handleChange)
    return () => {
      i18next.off('languageChanged', handleChange)
    }
  }, [])
}
