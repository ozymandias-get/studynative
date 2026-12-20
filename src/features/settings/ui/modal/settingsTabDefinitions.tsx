import type { IconSvgElement } from '@ui/components/Icons'

import {
  Activity01Icon,
  InformationCircleIcon,
  MagicWand01Icon,
  Robot01Icon,
  Settings02Icon
} from '@hugeicons/core-free-icons'

export const SETTINGS_SIDEBAR_GROUP_ORDER = [
  'workspace',
  'integration',
  'preferences',
  'app'
] as const

type SettingsTabGroup = (typeof SETTINGS_SIDEBAR_GROUP_ORDER)[number]

interface SettingsTabMeta {
  id: string
  group: SettingsTabGroup
  labelKey: string
  descriptionKey: string
  icon: IconSvgElement
  accent: string
  glow: string
}

export const SETTINGS_TABS = [
  {
    id: 'prompts',
    group: 'workspace',
    labelKey: 'prompts',
    descriptionKey: 'prompts_description',
    icon: MagicWand01Icon,
    accent: 'from-warning/28 via-warning/12 to-transparent',
    glow: 'var(--warning)'
  },
  {
    id: 'models',
    group: 'workspace',
    labelKey: 'ai_platforms',
    descriptionKey: 'ai_platforms_description',
    icon: Robot01Icon,
    accent: 'from-success/28 via-success/12 to-transparent',
    glow: 'var(--success)'
  },
  {
    id: 'ai-lifecycle',
    group: 'workspace',
    labelKey: 'ai_lifecycle',
    descriptionKey: 'ai_lifecycle_description',
    icon: Activity01Icon,
    accent: 'from-accent/28 via-accent/12 to-transparent',
    glow: 'var(--accent)'
  },
  {
    id: 'general',
    group: 'preferences',
    labelKey: 'general',
    descriptionKey: 'general_description',
    icon: Settings02Icon,
    accent: 'from-danger/28 via-danger/10 to-transparent',
    glow: 'var(--danger)'
  },
  {
    id: 'about',
    group: 'app',
    labelKey: 'about',
    descriptionKey: 'about_description',
    icon: InformationCircleIcon,
    accent: 'from-foreground/20 via-border to-transparent',
    glow: 'var(--muted)'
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
  accent: string
  glow: string
}

export interface SettingsSidebarSection {
  id: SettingsTabGroup
  label: string
  tabs: TabDef[]
}

export const SETTINGS_MODAL_MAIN_PANEL_ID = 'settings-modal-main-panel'
export const getSettingsTabTriggerId = (tabId: string) => `settings-tab-trigger-${tabId}`
export const getSettingsTabPanelId = (tabId: string) => `settings-tab-panel-${tabId}`

/**
 * Tab ids that used to be separate screens.
 *
 * Selectors and session import now live inside AI Platforms, appearance and
 * language inside General, and storage inside About. A persisted id or an
 * external deep link from an older build still has to land somewhere useful
 * instead of opening an empty panel.
 */
const LEGACY_SETTINGS_TAB_IDS: Readonly<Record<string, SettingsTabId>> = {
  selectors: 'models',
  'site-sessions': 'models',
  appearance: 'general',
  language: 'general',
  storage: 'about',
  // The old Hub tab was removed with the floating dock; its persisted id or a
  // deep link from an older build lands on the general settings that replaced
  // its appearance controls.
  'bottom-bar': 'general'
}

export function toSettingsTabId(value?: string): SettingsTabId | null {
  if (!value) return null
  const matchedTab = SETTINGS_TABS.find((tab) => tab.id === value)
  if (matchedTab) return matchedTab.id
  // `in` and plain indexing would also answer for Object.prototype keys
  // (`constructor`, `toString`, `__proto__`). A persisted value is untrusted,
  // so only an own key may map to a tab.
  return Object.hasOwn(LEGACY_SETTINGS_TAB_IDS, value) ? LEGACY_SETTINGS_TAB_IDS[value] : null
}
