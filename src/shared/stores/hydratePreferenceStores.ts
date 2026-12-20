import { Logger } from '@shared/lib/logger'

import i18next from 'i18next'

import { useAppearance } from './appearanceStore'
import { getInitialLanguage, getInitialOnboardingDone, useLanguage } from './languageStore'

/** Refresh stores initialized by static imports before the main-process restore. */
export async function hydratePreferenceStores(): Promise<void> {
  await useAppearance.persist.rehydrate()
  const language = getInitialLanguage()
  useLanguage.setState({
    language,
    isOnboardingDone: getInitialOnboardingDone()
  })
  if (i18next.language !== language) {
    try {
      await i18next.changeLanguage(language)
    } catch (error) {
      Logger.warn('hydratePreferenceStores: i18next language sync failed:', error)
    }
  }
}
