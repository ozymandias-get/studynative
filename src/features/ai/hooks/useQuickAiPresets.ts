import { STORAGE_KEYS } from '@shared/constants/storageKeys'
import { useLocalStorage } from '@shared/hooks/useLocalStorage'
import type { IconSvgElement } from '@ui/components/Icons'

import {
  BookOpen02Icon,
  CpuIcon,
  File02Icon,
  HelpCircleIcon,
  Layers01Icon,
  RotateLeft01Icon,
  SparklesIcon,
  Stethoscope02Icon
} from '@hugeicons/core-free-icons'
import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'

export type QuickPresetKey =
  'explain' | 'summarize' | 'quiz' | 'flashcard' | 'terms' | 'mechanism' | 'clinical' | 'review'

interface QuickPresetConfig {
  key: QuickPresetKey
  defaultLabelKey: string
  defaultValueKey: string
  icon: IconSvgElement
  isPrimary: boolean
}

const QUICK_PRESET_CONFIGS: QuickPresetConfig[] = [
  {
    key: 'explain',
    defaultLabelKey: 'ai_preset_explain',
    defaultValueKey: 'ai_preset_explain_value',
    icon: SparklesIcon,
    isPrimary: true
  },
  {
    key: 'summarize',
    defaultLabelKey: 'ai_preset_summarize',
    defaultValueKey: 'ai_preset_summarize_value',
    icon: File02Icon,
    isPrimary: true
  },
  {
    key: 'quiz',
    defaultLabelKey: 'ai_preset_quiz',
    defaultValueKey: 'ai_preset_quiz_value',
    icon: HelpCircleIcon,
    isPrimary: true
  },
  {
    key: 'flashcard',
    defaultLabelKey: 'ai_preset_flashcard',
    defaultValueKey: 'ai_preset_flashcard_value',
    icon: Layers01Icon,
    isPrimary: false
  },
  {
    key: 'terms',
    defaultLabelKey: 'ai_preset_terms',
    defaultValueKey: 'ai_preset_terms_value',
    icon: BookOpen02Icon,
    isPrimary: false
  },
  {
    key: 'mechanism',
    defaultLabelKey: 'ai_preset_mechanism',
    defaultValueKey: 'ai_preset_mechanism_value',
    icon: CpuIcon,
    isPrimary: false
  },
  {
    key: 'clinical',
    defaultLabelKey: 'ai_preset_clinical',
    defaultValueKey: 'ai_preset_clinical_value',
    icon: Stethoscope02Icon,
    isPrimary: false
  },
  {
    key: 'review',
    defaultLabelKey: 'ai_preset_review',
    defaultValueKey: 'ai_preset_review_value',
    icon: RotateLeft01Icon,
    isPrimary: false
  }
]

type CustomPresetEntry = {
  label?: string
  value?: string
}

type CustomPresetsRecord = Partial<Record<QuickPresetKey, CustomPresetEntry>>

function normalizeCustomPresets(raw: unknown): CustomPresetsRecord {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return {}
  return raw as CustomPresetsRecord
}

function normalizePresetEntry(raw: unknown): CustomPresetEntry {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const entry = raw as { label?: unknown; value?: unknown }
  return {
    ...(typeof entry.label === 'string' ? { label: entry.label } : {}),
    ...(typeof entry.value === 'string' ? { value: entry.value } : {})
  }
}

export interface QuickPresetItem {
  key: QuickPresetKey
  label: string
  value: string
  defaultLabel: string
  defaultValue: string
  isCustomized: boolean
  isPrimary: boolean
  icon: IconSvgElement
}

export function useQuickAiPresets() {
  const { t } = useTranslation()
  const [customPresets, setCustomPresets] = useLocalStorage<CustomPresetsRecord>(
    STORAGE_KEYS.QUICK_AI_PRESETS,
    {}
  )

  const presets: QuickPresetItem[] = useMemo(() => {
    const safeCustomPresets = normalizeCustomPresets(customPresets)
    return QUICK_PRESET_CONFIGS.map((config) => {
      const defaultLabel = t(config.defaultLabelKey)
      const defaultValue = t(config.defaultValueKey)
      const saved = normalizePresetEntry(safeCustomPresets[config.key])

      const customLabel = saved.label?.trim()
      const customValue = saved.value?.trim()

      const isLabelCustomized = Boolean(customLabel && customLabel !== defaultLabel)
      const isValueCustomized = Boolean(customValue && customValue !== defaultValue)

      return {
        key: config.key,
        label: isLabelCustomized ? customLabel! : defaultLabel,
        value: isValueCustomized ? customValue! : defaultValue,
        defaultLabel,
        defaultValue,
        isCustomized: isLabelCustomized || isValueCustomized,
        isPrimary: config.isPrimary,
        icon: config.icon
      }
    })
  }, [customPresets, t])

  const primaryPresets = useMemo(() => presets.filter((p) => p.isPrimary), [presets])
  const secondaryPresets = useMemo(() => presets.filter((p) => !p.isPrimary), [presets])

  const hasAnyCustomized = useMemo(() => presets.some((p) => p.isCustomized), [presets])

  const updatePreset = useCallback(
    (key: QuickPresetKey, updates: { label?: string; value?: string }) => {
      setCustomPresets((prev) => {
        const next: CustomPresetsRecord = { ...normalizeCustomPresets(prev) }
        const existing = normalizePresetEntry(next[key])
        const rawLabel =
          updates.label !== undefined ? updates.label.trim() : (existing.label?.trim() ?? '')
        const rawValue =
          updates.value !== undefined ? updates.value.trim() : (existing.value?.trim() ?? '')
        const entry: { label?: string; value?: string } = {}
        if (rawLabel) entry.label = rawLabel
        if (rawValue) entry.value = rawValue

        if (!entry.label && !entry.value) {
          delete next[key]
        } else {
          next[key] = entry
        }
        return next
      })
    },
    [setCustomPresets]
  )

  const resetPreset = useCallback(
    (key: QuickPresetKey) => {
      setCustomPresets((prev) => {
        const next = { ...normalizeCustomPresets(prev) }
        delete next[key]
        return next
      })
    },
    [setCustomPresets]
  )

  const resetAllPresets = useCallback(() => {
    setCustomPresets({})
  }, [setCustomPresets])

  return {
    presets,
    primaryPresets,
    secondaryPresets,
    hasAnyCustomized,
    updatePreset,
    resetPreset,
    resetAllPresets
  }
}
