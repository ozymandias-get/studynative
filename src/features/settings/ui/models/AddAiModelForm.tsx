import { useAddCustomAi } from '@platform/electron/api/useSettingsAiApi'

import { Input } from '@app/components/ui/input'
import { Label } from '@app/components/ui/label'
import { useToastActions } from '@app/providers'
import { Logger } from '@shared/lib/logger'
import { Button, SettingsSection } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { Disclosure } from '@heroui/react'
import { Add01Icon, AlertCircleIcon, Loading03Icon } from '@hugeicons/core-free-icons'
import { type FormEvent, memo, useEffect, useId, useRef, useState } from 'react'

import { useSettingsDirty } from '../modal/settingsDirtyGuard'
import { validateProviderBaseUrl } from './providerValidation'

interface AddAiModelFormProps {
  showAddForm: boolean
  setShowAddForm: (show: boolean) => void
  onSuccess: (id: string) => void
  t: (key: string) => string
}

const AddAiModelForm = memo(function AddAiModelForm({
  showAddForm: shouldShowAddForm,
  setShowAddForm: setShouldShowAddForm,
  onSuccess,
  t
}: AddAiModelFormProps) {
  const { mutateAsync: addCustomAi, isPending: isAdding } = useAddCustomAi()
  const { showError } = useToastActions()
  const [newAiName, setNewAiName] = useState('')
  const [newAiUrl, setNewAiUrl] = useState('')
  const [nameError, setNameError] = useState('')
  const [urlError, setUrlError] = useState('')
  const nameId = useId()
  const urlId = useId()
  const nameErrorId = useId()
  const urlErrorId = useId()
  const nameInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!shouldShowAddForm) return
    const input = nameInputRef.current
    if (!input) return
    input.focus()
    const frame = requestAnimationFrame(() => input.focus())
    return () => cancelAnimationFrame(frame)
  }, [shouldShowAddForm])

  // Only a visible form with typed content can lose data. Opening the form and
  // closing it again must not make the modal ask for confirmation.
  useSettingsDirty(
    'add-ai-model-form',
    shouldShowAddForm && Boolean(newAiName.trim() || newAiUrl.trim())
  )

  function validateName(value: string): string {
    if (!value.trim()) return t('error_name_required')
    if (value.trim().length < 2) return t('error_name_too_short')
    return ''
  }

  function validateUrl(value: string): string {
    const errorKey = validateProviderBaseUrl(value)
    return errorKey ? t(errorKey) : ''
  }

  function validateForm(): boolean {
    const nErr = validateName(newAiName)
    const uErr = validateUrl(newAiUrl)
    setNameError(nErr)
    setUrlError(uErr)
    return !nErr && !uErr
  }

  const handleAddAi = async (e: FormEvent) => {
    e.preventDefault()
    if (isAdding || !validateForm()) return

    try {
      const result = await addCustomAi({
        name: newAiName.trim(),
        url: newAiUrl.trim()
      })

      if (result.ok) {
        setNewAiName('')
        setNewAiUrl('')
        setNameError('')
        setUrlError('')
        setShouldShowAddForm(false)
        onSuccess(result.data.id)
      } else {
        showError(t('toast_custom_ai_failed'))
      }
    } catch (error) {
      Logger.error('[AddAiModelForm] addCustomAi failed', error)
      showError(t('toast_custom_ai_failed'))
    }
  }

  // The form is shown by the surrounding AI platforms toolbar, not by a
  // disclosure trigger of its own. A bare HeroUI `Disclosure` still owns the
  // height/opacity transition and keeps the form mounted (hidden) while closed,
  // so a half-typed draft survives hiding the panel.
  return (
    <Disclosure isExpanded={shouldShowAddForm}>
      <Disclosure.Content>
        <SettingsSection icon={<AppIcon icon={Add01Icon} size={16} />} title={t('add_custom_ai')}>
          <form
            onSubmit={handleAddAi}
            data-escape-owned=""
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return
              event.preventDefault()
              event.stopPropagation()
              setShouldShowAddForm(false)
            }}
            className="flex flex-col gap-4"
          >
            <div className="@container">
              <div className="grid grid-cols-1 gap-4 @min-[520px]:grid-cols-2">
                <div className="text-sn-12 space-y-1.5">
                  <Label
                    htmlFor={nameId}
                    className="text-sn-10 text-muted tracking-sn-label font-semibold uppercase"
                  >
                    {t('name')}
                  </Label>
                  <Input
                    ref={nameInputRef}
                    id={nameId}
                    value={newAiName}
                    disabled={isAdding}
                    onChange={(e) => {
                      setNewAiName(e.target.value)
                      if (nameError) setNameError(validateName(e.target.value))
                    }}
                    onBlur={() => setNameError(validateName(newAiName))}
                    placeholder={t('placeholder_ai_name')}
                    aria-invalid={nameError ? true : undefined}
                    aria-describedby={nameError ? nameErrorId : undefined}
                    className="text-sn-12"
                  />
                  {/* Reserved slot: validation never pushes the form down. */}
                  <span
                    id={nameErrorId}
                    role={nameError ? 'alert' : undefined}
                    aria-live={nameError ? 'polite' : undefined}
                    className="text-danger text-sn-11 flex min-h-[1.25rem] items-center gap-1 px-1"
                  >
                    {nameError && (
                      <>
                        <AppIcon icon={AlertCircleIcon} size={12} className="shrink-0" />
                        <span>{nameError}</span>
                      </>
                    )}
                  </span>
                </div>
                <div className="text-sn-12 space-y-1.5">
                  <Label
                    htmlFor={urlId}
                    className="text-sn-10 text-muted tracking-sn-label font-semibold uppercase"
                  >
                    {t('url')}
                  </Label>
                  <Input
                    id={urlId}
                    type="url"
                    inputMode="url"
                    dir="ltr"
                    value={newAiUrl}
                    disabled={isAdding}
                    onChange={(e) => {
                      setNewAiUrl(e.target.value)
                      if (urlError) setUrlError(validateUrl(e.target.value))
                    }}
                    onBlur={() => setUrlError(validateUrl(newAiUrl))}
                    placeholder="https://..."
                    aria-invalid={urlError ? true : undefined}
                    aria-describedby={urlError ? urlErrorId : undefined}
                    className="text-sn-12"
                  />
                  <span
                    id={urlErrorId}
                    role={urlError ? 'alert' : undefined}
                    aria-live={urlError ? 'polite' : undefined}
                    className="text-danger text-sn-11 flex min-h-[1.25rem] items-center gap-1 px-1"
                  >
                    {urlError && (
                      <>
                        <AppIcon icon={AlertCircleIcon} size={12} className="shrink-0" />
                        <span>{urlError}</span>
                      </>
                    )}
                  </span>
                </div>
              </div>
            </div>
            <div className="text-sn-12 flex justify-end">
              <Button
                type="submit"
                variant="secondary"
                disabled={isAdding}
                aria-busy={isAdding}
                size="sm"
                className="border-border-secondary bg-surface-tertiary text-foreground hover:bg-default-hover gap-1.5 border"
              >
                {isAdding ? (
                  <>
                    <AppIcon
                      icon={Loading03Icon}
                      size={14}
                      className="animate-spin motion-reduce:animate-none"
                    />
                    <span>{t('adding')}</span>
                  </>
                ) : (
                  <span>{t('save_platform')}</span>
                )}
              </Button>
            </div>
          </form>
        </SettingsSection>
      </Disclosure.Content>
    </Disclosure>
  )
})

export default AddAiModelForm
