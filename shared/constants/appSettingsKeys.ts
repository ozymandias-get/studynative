/**
 * Preference keys mirrored between renderer `localStorage` and main-process
 * `app_settings.json`. Kept in `shared/` so both `settingsSync.ts` (renderer)
 * and `appSettingsHandlers.ts` (main) enforce the exact same allowlist.
 */
export const APP_SETTINGS_SYNC_KEY = {
  // Appearance (zustand persist under `appearance-storage`)
  APPEARANCE_STORAGE: 'appearance-storage',
  // Prompt templates
  CUSTOM_PROMPTS: 'customPrompts',
  SELECTED_PROMPT_ID: 'selectedPromptId',
  // Selector / AI lifecycle preferences
  LAST_SELECTED_AI: 'lastSelectedAI',
  ENABLED_MODELS: 'enabledModels',
  FAVORITE_AI_MODELS: 'favoriteAiModels',
  DEFAULT_AI_MODEL: 'defaultAiModel',
  AUTO_SEND_ENABLED: 'autoSendEnabled',
  AI_TABS: 'pinnedAiTabs',
  PINNED_AI_PROJECTS: 'pinnedAiProjects',
  QUICK_AI_PRESETS: 'quickAiPresets',
  AI_MAX_ALIVE_TABS: 'aiMaxAliveTabs',
  AI_SLEEP_TIMEOUT_MS: 'aiSleepTimeoutMs',
  AI_NEVER_SLEEP_SITES: 'aiNeverSleepSites',
  // UI layout + misc
  LEFT_PANEL_WIDTH: 'leftPanelWidth',
  APP_LANGUAGE: 'appLanguage',
  APP_LANGUAGE_ONBOARDING_DONE: 'app-language-onboarding-done',
  LAST_PDF_READING: 'lastPdfReading'
} as const

export type AppSettingsSyncKey = (typeof APP_SETTINGS_SYNC_KEY)[keyof typeof APP_SETTINGS_SYNC_KEY]

export const APP_SETTINGS_SYNC_KEYS: readonly AppSettingsSyncKey[] =
  Object.values(APP_SETTINGS_SYNC_KEY)
