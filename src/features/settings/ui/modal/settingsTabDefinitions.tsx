import type { IconSvgElement } from '@ui/components/Icons'

import {
  Activity01Icon,
  InformationCircleIcon,
  MagicWand01Icon,
  Robot01Icon,
  Settings02Icon
} from '@hugeicons/core-free-icons'

export const SETTINGS_SIDEBAR_GROUP_ORDER = ['workspace', 'preferences', 'app'] as const

type SettingsTabGroup = (typeof SETTINGS_SIDEBAR_GROUP_ORDER)[number]

interface SettingsTabMeta {
  id: string
  group: SettingsTabGroup
  labelKey: string
  descriptionKey: string
  icon: IconSvgElement
}

export const SETTINGS_TABS = [
  {
    id: 'prompts',
    group: 'workspace',
    labelKey: 'prompts',
    descriptionKey: 'prompts_description',
    icon: MagicWand01Icon
  },
  {
    id: 'models',
    group: 'workspace',
    labelKey: 'ai_platforms',
    descriptionKey: 'ai_platforms_description',
    icon: Robot01Icon
  },
  {
    id: 'ai-lifecycle',
    group: 'workspace',
    labelKey: 'ai_lifecycle',
    descriptionKey: 'ai_lifecycle_description',
    icon: Activity01Icon
  },
  {
    id: 'general',
    group: 'preferences',
    labelKey: 'general',
    descriptionKey: 'general_description',
    icon: Settings02Icon
  },
  {
    id: 'about',
    group: 'app',
    labelKey: 'about',
    descriptionKey: 'about_description',
    icon: InformationCircleIcon
  }
] as const satisfies readonly SettingsTabMeta[]

export type SettingsTabId = (typeof SETTINGS_TABS)[number]['id']

export interface SettingsContext {
  onClose: () => void
  setActiveTab?: (id: string) => void
}

export interface TabDef {
  id: SettingsTabId
  group: SettingsTabGroup
  label: string
  description: string
  icon: (typeof SETTINGS_TABS)[number]['icon']
}

export interface SettingsSidebarSection {
  id: SettingsTabGroup
  label: string
  tabs: TabDef[]
}

export const SETTINGS_MODAL_MAIN_PANEL_ID = 'settings-modal-main-panel'
export const getSettingsTabTriggerId = (tabId: string) => `settings-tab-trigger-${tabId}`
export const getSettingsTabPanelId = (tabId: string) => `settings-tab-panel-${tabId}`

export function toSettingsTabId(value?: string): SettingsTabId | null {
  if (!value) return null
  return SETTINGS_TABS.find((tab) => tab.id === value)?.id ?? null
}
