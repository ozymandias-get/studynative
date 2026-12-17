import i18next from 'i18next'
import { initReactI18next } from 'react-i18next'

import enAi from './locales/en/ai.json'
import enAiSend from './locales/en/ai-send.json'
import enAppearance from './locales/en/appearance.json'
import enAutoSend from './locales/en/auto-send.json'
import enCommon from './locales/en/common.json'
import enCtx from './locales/en/ctx.json'
import enErrors from './locales/en/errors.json'
import enNavigation from './locales/en/navigation.json'
import enNotifications from './locales/en/notifications.json'
import enPdf from './locales/en/pdf.json'
import enPdfRecent from './locales/en/pdf-recent.json'
import enSelectors from './locales/en/selectors.json'
import enSettings from './locales/en/settings.json'
import enToasts from './locales/en/toasts.json'
import enWs from './locales/en/ws.json'

const enResources = {
  ...enCommon,
  ...enNavigation,
  ...enSettings,
  ...enAppearance,
  ...enPdf,
  ...enPdfRecent,
  ...enAi,
  ...enAiSend,
  ...enSelectors,
  ...enWs,
  ...enErrors,
  ...enToasts,
  ...enNotifications,
  ...enAutoSend,
  ...enCtx
}

/**
 * Turkish bundles are loaded on demand and cached by i18next via the language
 * resources. English stays bundled because it is the startup language and the
 * fallback for every key.
 */
const lazyTrBackend = {
  type: 'backend' as const,
  init() {},
  read(
    language: string,
    _namespace: string,
    callback: (error: unknown, data: Record<string, unknown> | null) => void
  ) {
    if (language !== 'tr') {
      callback(null, {})
      return
    }
    void import('./trResources').then(
      (module) => callback(null, module.trResources),
      (error: unknown) => callback(error, null)
    )
  }
}

void i18next
  .use(lazyTrBackend)
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: enResources }
    },
    partialBundledLanguages: true,
    lng: 'en',
    fallbackLng: 'en',
    interpolation: {
      prefix: '{',
      suffix: '}'
    },
    returnObjects: false,
    returnNull: false,
    returnEmptyString: false
  })
