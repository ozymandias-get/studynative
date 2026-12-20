import { type QuickPresetItem, type QuickPresetKey, useQuickAiPresets } from '@features/ai'

import { ConfirmDialog } from '@app/components/ui/confirm-dialog'
import { useConfirmDialog } from '@shared/hooks/useConfirmDialog'
import { Button } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { RotateLeft01Icon } from '@hugeicons/core-free-icons'
import { memo, useCallback } from 'react'
import { useTranslation } from 'react-i18next'

import QuickPresetEditorCard from './QuickPresetEditorCard'

interface QuickPresetRowProps {
  preset: QuickPresetItem
  updatePreset: (key: QuickPresetKey, updates: { label?: string; value?: string }) => void
  resetPreset: (key: QuickPresetKey) => void
}

const QuickPresetRow = memo(function QuickPresetRow({
  preset,
  updatePreset,
  resetPreset
}: QuickPresetRowProps) {
  const handleUpdate = useCallback(
    (updates: { label?: string; value?: string }) => updatePreset(preset.key, updates),
    [preset.key, updatePreset]
  )
  const handleReset = useCallback(() => resetPreset(preset.key), [preset.key, resetPreset])
  return <QuickPresetEditorCard preset={preset} onUpdate={handleUpdate} onReset={handleReset} />
})

function QuickPresetsSection() {
  const { t } = useTranslation()
  const { presets, hasAnyCustomized, updatePreset, resetPreset, resetAllPresets } =
    useQuickAiPresets()
  const { confirm, props: confirmProps } = useConfirmDialog()

  const handleResetAll = useCallback(async () => {
    const isConfirmed = await confirm({
      title: t('quick_preset_reset_all_title'),
      description: t('quick_preset_reset_all_confirm'),
      confirmLabel: t('quick_preset_reset_all'),
      cancelLabel: t('cancel'),
      variant: 'destructive'
    })
    if (isConfirmed) resetAllPresets()
  }, [confirm, resetAllPresets, t])

  return (
    <>
      <section className="flex flex-col gap-4">
        <div className="text-muted flex items-center gap-2">
          <span className="text-sn-10 tracking-sn-label shrink-0 font-semibold uppercase">
            {t('quick_presets_section_title')}
          </span>
          {hasAnyCustomized && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => void handleResetAll()}
              className="shrink-0 gap-1 px-2"
            >
              <AppIcon icon={RotateLeft01Icon} size={12} />
              <span className="text-sn-11">{t('quick_preset_reset_all')}</span>
            </Button>
          )}
          <span aria-hidden className="bg-border h-px flex-1" />
        </div>

        <p className="text-sn-12 text-muted leading-relaxed">{t('quick_presets_section_desc')}</p>

        <div className="space-y-3">
          {presets.map((preset) => (
            <QuickPresetRow
              key={preset.key}
              preset={preset}
              updatePreset={updatePreset}
              resetPreset={resetPreset}
            />
          ))}
        </div>
      </section>
      <ConfirmDialog {...confirmProps} />
    </>
  )
}

export default memo(QuickPresetsSection)
