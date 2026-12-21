import { type ComponentType, lazy } from 'react'

import type { SettingsContext, SettingsTabId } from './settingsTabDefinitions'

const AboutTab = lazy(() => import('../AboutTab'))
const GeneralTab = lazy(() => import('../GeneralTab'))
const ModelsTab = lazy(() => import('../ModelsTab'))
const PromptsTab = lazy(() => import('../PromptsTab'))
const AiLifecycleTab = lazy(() => import('../AiLifecycleTab'))

export const SETTINGS_TAB_COMPONENTS: Record<SettingsTabId, ComponentType<SettingsContext>> = {
  prompts: PromptsTab,
  models: ModelsTab,
  'ai-lifecycle': AiLifecycleTab,
  general: GeneralTab,
  about: AboutTab
}
