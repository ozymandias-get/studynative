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

export const APP_SETTINGS_SYNC_KEYS = [
  APP_SETTINGS_SYNC_KEY.APPEARANCE_STORAGE,
  APP_SETTINGS_SYNC_KEY.CUSTOM_PROMPTS,
  APP_SETTINGS_SYNC_KEY.SELECTED_PROMPT_ID,
  APP_SETTINGS_SYNC_KEY.LAST_SELECTED_AI,
  APP_SETTINGS_SYNC_KEY.ENABLED_MODELS,
  APP_SETTINGS_SYNC_KEY.FAVORITE_AI_MODELS,
  APP_SETTINGS_SYNC_KEY.DEFAULT_AI_MODEL,
  APP_SETTINGS_SYNC_KEY.AUTO_SEND_ENABLED,
  APP_SETTINGS_SYNC_KEY.AI_TABS,
  APP_SETTINGS_SYNC_KEY.PINNED_AI_PROJECTS,
  APP_SETTINGS_SYNC_KEY.QUICK_AI_PRESETS,
  APP_SETTINGS_SYNC_KEY.AI_MAX_ALIVE_TABS,
  APP_SETTINGS_SYNC_KEY.AI_SLEEP_TIMEOUT_MS,
  APP_SETTINGS_SYNC_KEY.AI_NEVER_SLEEP_SITES,
  APP_SETTINGS_SYNC_KEY.LEFT_PANEL_WIDTH,
  APP_SETTINGS_SYNC_KEY.APP_LANGUAGE,
  APP_SETTINGS_SYNC_KEY.APP_LANGUAGE_ONBOARDING_DONE,
  APP_SETTINGS_SYNC_KEY.LAST_PDF_READING
] as const
