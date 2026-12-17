import type { QuickPresetItem } from '@features/ai'

import { Input } from '@app/components/ui/input'
import { Label } from '@app/components/ui/label'
import { Textarea } from '@app/components/ui/textarea'
import { cn } from '@shared/lib/uiUtils'
import { Button } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { PencilEdit01Icon, RotateLeft01Icon, Tick02Icon } from '@hugeicons/core-free-icons'
import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

interface QuickPresetEditorCardProps {
  preset: QuickPresetItem
  onUpdate: (updates: { label?: string; value?: string }) => void
  onReset: () => void
}

function QuickPresetEditorCard({ preset, onUpdate, onReset }: QuickPresetEditorCardProps) {
  const { t } = useTranslation()
  const [labelError, setLabelError] = useState('')
  const [draftLabel, setDraftLabel] = useState(preset.label)
  const [isEditing, setIsEditing] = useState(false)
  const editButtonRef = useRef<HTMLButtonElement>(null)
  const labelInputRef = useRef<HTMLInputElement>(null)
  const wasEditingRef = useRef(false)

  useEffect(() => {
    setDraftLabel(preset.label)
  }, [preset.label])

  // Opening the editor moves focus into the form; closing it returns focus to
  // the control that opened it instead of dropping it on the document body.
  useEffect(() => {
    if (isEditing) labelInputRef.current?.focus()
    else if (wasEditingRef.current) editButtonRef.current?.focus()
    wasEditingRef.current = isEditing
  }, [isEditing])

  const handleLabelChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const nextLabel = e.target.value
      setDraftLabel(nextLabel)
      if (labelError) setLabelError(nextLabel.trim() ? '' : 'error_name_required')
    },
    [labelError]
  )

  const handleValueChange = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      onUpdate({ value: e.target.value })
    },
    [onUpdate]
  )

  const closeEditor = useCallback(() => {
    if (!draftLabel.trim()) {
      setLabelError('error_name_required')
      return
    }
    if (draftLabel !== preset.label) {
      onUpdate({ label: draftLabel })
    }
    setIsEditing(false)
  }, [draftLabel, onUpdate, preset.label])

  const handleReset = useCallback(() => {
    onReset()
    setDraftLabel(preset.defaultLabel)
    setLabelError('')
  }, [onReset, preset.defaultLabel])

  return (
    <div
      className={cn(
        'border-border bg-surface-secondary rounded-xl border transition-colors',
        isEditing && 'border-accent/30',
        preset.isCustomized && !isEditing && 'border-border-secondary'
      )}
    >
      <div className="flex items-center gap-2.5 px-4 py-3">
        <span
          aria-hidden
          className="flex size-8 shrink-0 items-center justify-center rounded-lg border"
          style={{
            color: 'var(--selection-color-source, var(--accent))',
            backgroundColor:
              'color-mix(in oklch, var(--selection-color-source, var(--accent)) 12%, transparent)',
            borderColor:
              'color-mix(in oklch, var(--selection-color-source, var(--accent)) 26%, transparent)'
          }}
        >
          <AppIcon icon={preset.icon} size={16} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="text-sn-13 text-foreground truncate font-semibold">
              {preset.label || preset.defaultLabel}
            </span>
            <span className="text-sn-10 text-muted border-border bg-default shrink-0 rounded-full border px-1.5 py-0.5 font-medium whitespace-nowrap">
              {preset.isPrimary ? t('preset_primary_short') : t('preset_menu_short')}
            </span>
          </div>
          {!isEditing && (
            <p
              className="text-sn-11 text-muted mt-0.5 line-clamp-2 leading-relaxed"
              title={preset.value || preset.defaultValue}
            >
              {preset.value || preset.defaultValue}
            </p>
          )}
        </div>
        {!isEditing && (
          <div className="flex shrink-0 items-center gap-1">
            {preset.isCustomized && (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={handleReset}
                className="text-muted hover:text-foreground shrink-0 gap-1 px-1.5"
              >
                <AppIcon icon={RotateLeft01Icon} size={12} />
                <span className="text-sn-11">{t('reset')}</span>
              </Button>
            )}
            <Button
              ref={editButtonRef}
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => {
                setDraftLabel(preset.label)
                setLabelError('')
                setIsEditing(true)
              }}
              className="text-muted hover:text-foreground shrink-0 gap-1 px-2"
            >
              <AppIcon icon={PencilEdit01Icon} size={12} />
              <span className="text-sn-11">{t('preset_edit')}</span>
            </Button>
          </div>
        )}
      </div>

      {isEditing && (
        <div className="border-border mx-4 border-t pb-3">
          <div className="space-y-2.5 pt-3">
            <div className="space-y-1">
              <Label
                htmlFor={`preset-label-${preset.key}`}
                className="text-sn-10 text-muted tracking-sn-label px-0.5 font-semibold uppercase"
              >
                {t('prompt_label')}
              </Label>
              <Input
                id={`preset-label-${preset.key}`}
                ref={labelInputRef}
                value={draftLabel}
                onChange={handleLabelChange}
                onBlur={() => setLabelError(draftLabel.trim() ? '' : 'error_name_required')}
                placeholder={preset.defaultLabel}
                className="text-sn-12 h-8"
                aria-invalid={!!labelError}
                aria-describedby={labelError ? `preset-label-error-${preset.key}` : undefined}
              />
              {labelError && (
                <span
                  id={`preset-label-error-${preset.key}`}
                  role="alert"
                  className="text-danger text-sn-11 block px-1"
                >
                  {t(labelError)}
                </span>
              )}
            </div>
            <div className="space-y-1">
              <Label
                htmlFor={`preset-value-${preset.key}`}
                className="text-sn-10 text-muted tracking-sn-label px-0.5 font-semibold uppercase"
              >
                {t('prompt_prompt')}
              </Label>
              <Textarea
                id={`preset-value-${preset.key}`}
                value={preset.value}
                onChange={handleValueChange}
                placeholder={preset.defaultValue}
                rows={2}
                size="sm"
                className="text-sn-12 min-h-[52px] resize-none py-1.5 leading-snug"
              />
            </div>
          </div>

          <div className="border-border mt-3 flex items-center justify-end gap-2 border-t pt-2.5">
            {preset.isCustomized && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleReset}
                className="text-muted hover:text-foreground h-7 shrink-0 gap-1.5 px-3"
              >
                <AppIcon icon={RotateLeft01Icon} size={14} />
                <span className="text-sn-11">{t('reset')}</span>
              </Button>
            )}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={closeEditor}
              className="h-7 shrink-0 gap-1.5 px-3"
            >
              <AppIcon icon={Tick02Icon} size={14} />
              <span className="text-sn-11">{t('preset_done')}</span>
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

export default memo(QuickPresetEditorCard)
