import type { QuickPresetItem } from '@features/ai'

import { Input } from '@app/components/ui/input'
import { Label } from '@app/components/ui/label'
import { Textarea } from '@app/components/ui/textarea'
import { cn } from '@shared/lib/uiUtils'
import { Button, Tooltip, TooltipContent, TooltipTrigger } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import {
  AlertCircleIcon,
  PencilEdit01Icon,
  RotateLeft01Icon,
  Tick02Icon
} from '@hugeicons/core-free-icons'
import { type KeyboardEvent, memo, useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useSettingsDirty } from '../modal/settingsDirtyGuard'

interface QuickPresetEditorCardProps {
  preset: QuickPresetItem
  onUpdate: (updates: { label?: string; value?: string }) => void
  onReset: () => void
}

function QuickPresetEditorCard({ preset, onUpdate, onReset }: QuickPresetEditorCardProps) {
  const { t } = useTranslation()
  const [labelError, setLabelError] = useState('')
  const [draftLabel, setDraftLabel] = useState(preset.label)
  const [draftValue, setDraftValue] = useState(preset.value)
  const [isEditing, setIsEditing] = useState(false)
  const [isValueTruncated, setIsValueTruncated] = useState(false)
  const editButtonRef = useRef<HTMLButtonElement>(null)
  const labelInputRef = useRef<HTMLInputElement>(null)
  const valuePreviewRef = useRef<HTMLParagraphElement>(null)
  const wasEditingRef = useRef(false)
  const previewValue = preset.value || preset.defaultValue
  const hasUnsavedEdit = isEditing && (draftLabel !== preset.label || draftValue !== preset.value)
  useSettingsDirty(`quick-preset-${preset.key}`, hasUnsavedEdit)

  useEffect(() => {
    setDraftLabel(preset.label)
  }, [preset.label])

  useEffect(() => {
    setDraftValue(preset.value)
  }, [preset.value])

  useEffect(() => {
    if (isEditing) return
    const node = valuePreviewRef.current
    if (!node) return
    const measure = () => {
      setIsValueTruncated(node.scrollHeight > node.clientHeight + 1)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [isEditing, previewValue])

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

  const handleValueChange = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setDraftValue(e.target.value)
  }, [])

  const closeEditor = useCallback(() => {
    if (!draftLabel.trim()) {
      setLabelError('error_name_required')
      return
    }
    const updates: { label?: string; value?: string } = {}
    if (draftLabel !== preset.label) updates.label = draftLabel
    if (draftValue !== preset.value) updates.value = draftValue
    if (updates.label !== undefined || updates.value !== undefined) {
      onUpdate(updates)
    }
    setIsEditing(false)
  }, [draftLabel, draftValue, onUpdate, preset.label, preset.value])

  const cancelEditor = useCallback(() => {
    setDraftLabel(preset.label)
    setDraftValue(preset.value)
    setLabelError('')
    setIsEditing(false)
  }, [preset.label, preset.value])

  const handleEditorKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      cancelEditor()
    },
    [cancelEditor]
  )

  const handleReset = useCallback(() => {
    onReset()
    setDraftLabel(preset.defaultLabel)
    setDraftValue(preset.defaultValue)
    setLabelError('')
  }, [onReset, preset.defaultLabel, preset.defaultValue])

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
          className="border-accent/25 bg-accent/10 text-accent flex size-8 shrink-0 items-center justify-center rounded-lg border"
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
            <Tooltip disabled={!isValueTruncated}>
              <TooltipTrigger asChild>
                <p
                  ref={valuePreviewRef}
                  tabIndex={isValueTruncated ? 0 : undefined}
                  className="text-sn-11 text-muted focus-visible:ring-focus mt-0.5 line-clamp-2 rounded-sm leading-relaxed focus-visible:ring-2 focus-visible:outline-none"
                >
                  {previewValue}
                </p>
              </TooltipTrigger>
              <TooltipContent side="top">{previewValue}</TooltipContent>
            </Tooltip>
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
                setDraftValue(preset.value)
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
        // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- the form layer owns Escape while editing
        <div
          data-escape-owned=""
          onKeyDown={handleEditorKeyDown}
          className="border-border mx-4 border-t pb-3"
        >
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
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
                  event.preventDefault()
                  closeEditor()
                }}
                placeholder={preset.defaultLabel}
                className="text-sn-12 h-8"
                aria-invalid={!!labelError}
                aria-describedby={labelError ? `preset-label-error-${preset.key}` : undefined}
              />
              <span
                id={`preset-label-error-${preset.key}`}
                role={labelError ? 'alert' : undefined}
                className="text-danger text-sn-11 flex min-h-[1.125rem] items-center gap-1 px-1"
              >
                {labelError ? (
                  <>
                    <AppIcon icon={AlertCircleIcon} size={12} className="shrink-0" />
                    {t(labelError)}
                  </>
                ) : null}
              </span>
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
                value={draftValue}
                onChange={handleValueChange}
                placeholder={preset.defaultValue}
                rows={2}
                size="sm"
                className="text-sn-12 custom-scrollbar min-h-[52px] resize-none overscroll-contain py-1.5 leading-snug"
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
                className="text-muted hover:text-foreground me-auto shrink-0 gap-1.5 px-3"
              >
                <AppIcon icon={RotateLeft01Icon} size={14} />
                <span>{t('reset')}</span>
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={cancelEditor}
              className="text-muted hover:text-foreground shrink-0 px-3"
            >
              {t('cancel')}
            </Button>
            <Button
              type="button"
              variant="default"
              size="sm"
              onClick={closeEditor}
              className="shrink-0 gap-1.5 px-3"
            >
              <AppIcon icon={Tick02Icon} size={14} />
              <span>{t('preset_done')}</span>
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

export default memo(QuickPresetEditorCard)
