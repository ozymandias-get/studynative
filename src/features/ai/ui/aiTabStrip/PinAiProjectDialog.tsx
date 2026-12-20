import type { AiPlatform } from '@shared-core/types'

import { Dialog, DialogDescription, DialogFooter, DialogTitle } from '@app/components/ui/dialog'
import { Input } from '@app/components/ui/input'
import type { Tab } from '@app/providers/ai-context'
import { getElectronApi } from '@shared/lib/electronApi'
import { Button, InlineSpinner } from '@shared/ui/components/primitives'
import { AppIcon, getAiIcon } from '@ui/components/Icons'

import { Radio, RadioGroup } from '@heroui/react'
import { AlertCircleIcon, ArrowLeft01Icon, PinIcon } from '@hugeicons/core-free-icons'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

interface PinAiProjectDialogProps {
  aiSites: Record<string, AiPlatform>
  getTabUrl: (tabId: string, modelId: string) => string | undefined
  initialTabId: string
  isOpen: boolean
  tabs: Tab[]
  onClose: () => void
  onSave: (input: { modelId: string; name: string; url: string }) => void
}

function getTabLabel(tab: Tab, aiSites: Record<string, AiPlatform>): string {
  const site = aiSites[tab.modelId]
  return site?.displayName || site?.name || tab.modelId
}

const MAX_NAME_LENGTH = 80

const PinAiProjectDialog = function PinAiProjectDialog({
  aiSites,
  getTabUrl,
  initialTabId,
  isOpen,
  tabs,
  onClose,
  onSave
}: PinAiProjectDialogProps) {
  const { t } = useTranslation()
  const titleId = useId()
  const descriptionId = useId()
  const nameErrorId = useId()
  const nameInputRef = useRef<HTMLInputElement>(null)
  const wasOpenRef = useRef(false)
  const isNameEditedRef = useRef(false)
  const [step, setStep] = useState<'tab' | 'name'>('name')
  const [selectedTabId, setSelectedTabId] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  const pinnableTabs = tabs

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false
      return
    }
    if (wasOpenRef.current) return
    wasOpenRef.current = true

    const initial =
      pinnableTabs.find((tab) => tab.id === initialTabId) ?? pinnableTabs[0] ?? undefined
    isNameEditedRef.current = false
    setSelectedTabId(initial?.id ?? '')
    setStep(pinnableTabs.length > 1 ? 'tab' : 'name')
    setName(initial ? getTabLabel(initial, aiSites) : '')
    setError(null)
    setIsSaving(false)
  }, [aiSites, initialTabId, isOpen, pinnableTabs])

  useEffect(() => {
    if (!isOpen || step !== 'name') return
    const frame = requestAnimationFrame(() => nameInputRef.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [isOpen, step])

  const selectedTab = pinnableTabs.find((tab) => tab.id === selectedTabId) ?? pinnableTabs[0]
  const selectedTabUrl = selectedTab
    ? (getTabUrl(selectedTab.id, selectedTab.modelId) ?? aiSites[selectedTab.modelId]?.url)
    : undefined

  const handleSelectTab = useCallback(
    (value: string) => {
      setSelectedTabId(value)
      const nextTab = pinnableTabs.find((tab) => tab.id === value)
      if (!nextTab) return
      // Choosing another tab replaces the suggested name from the first tab;
      // any manual edit in the name step still wins when it is preserved.
      isNameEditedRef.current = false
      setName(getTabLabel(nextTab, aiSites))
    },
    [aiSites, pinnableTabs]
  )

  const handleContinue = useCallback(() => {
    if (!selectedTab) return
    setName((current) =>
      isNameEditedRef.current && current.trim() ? current.trim() : getTabLabel(selectedTab, aiSites)
    )
    setError(null)
    setStep('name')
  }, [aiSites, selectedTab])

  const handleChooseTabAndContinue = useCallback(
    (tab: Tab) => {
      setSelectedTabId(tab.id)
      isNameEditedRef.current = false
      setName(getTabLabel(tab, aiSites))
      setError(null)
      setStep('name')
    },
    [aiSites]
  )

  const handleSave = useCallback(async () => {
    if (!selectedTab || !name.trim() || isSaving) return
    setIsSaving(true)
    setError(null)

    let url = getTabUrl(selectedTab.id, selectedTab.modelId)
    if (!url) {
      url =
        (await getElectronApi()
          ?.aiView.getUrl({ viewId: selectedTab.id })
          .catch(() => null)) ?? undefined
    }
    url ??= aiSites[selectedTab.modelId]?.url

    if (!url) {
      setError(t('ai_home.pin_url_missing'))
      setIsSaving(false)
      return
    }

    onSave({ modelId: selectedTab.modelId, name: name.trim(), url })
    onClose()
  }, [aiSites, getTabUrl, isSaving, name, onClose, onSave, selectedTab, t])

  const handleRequestClose = useCallback(() => {
    if (isSaving) return
    onClose()
  }, [isSaving, onClose])

  const cancelButton = (
    <Button variant="outline" size="sm" onClick={handleRequestClose} disabled={isSaving}>
      {t('cancel')}
    </Button>
  )

  return (
    <Dialog
      isOpen={isOpen}
      onClose={handleRequestClose}
      size="sm"
      ariaLabelledBy={titleId}
      ariaDescribedBy={descriptionId}
      panelClassName="px-6 py-5"
    >
      <DialogTitle id={titleId}>{t('ai_home.pin_dialog_title')}</DialogTitle>
      <DialogDescription id={descriptionId}>
        {step === 'tab' ? t('ai_home.pin_choose_tab') : t('ai_home.pin_dialog_description')}
      </DialogDescription>

      {step === 'tab' ? (
        <RadioGroup
          value={selectedTabId}
          onChange={handleSelectTab}
          aria-label={t('ai_home.pin_choose_tab')}
          className="custom-scrollbar mt-4 flex max-h-64 flex-col gap-1.5 overflow-y-auto overscroll-contain pe-1"
        >
          {pinnableTabs.map((tab) => {
            const site = aiSites[tab.modelId]
            const label = getTabLabel(tab, aiSites)
            const icon = getAiIcon(site?.icon || tab.modelId)
            const tabUrl = getTabUrl(tab.id, tab.modelId)
            return (
              <Radio
                key={tab.id}
                value={tab.id}
                className="motion-normal ease-standard data-[selected]:border-accent/60 data-[selected]:bg-surface-secondary not-data-[selected]:hover:bg-surface-secondary mt-0 w-full cursor-pointer rounded-xl border border-transparent px-3 py-2 transition-colors"
                onDoubleClick={() => handleChooseTabAndContinue(tab)}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
                  event.preventDefault()
                  handleChooseTabAndContinue(tab)
                }}
              >
                <Radio.Content className="flex w-full items-center gap-2.5 text-start">
                  <div className="border-border bg-default flex size-7 shrink-0 items-center justify-center rounded-lg border">
                    {icon ?? (
                      <span className="text-accent text-sn-12 font-bold uppercase" aria-hidden>
                        {label.charAt(0)}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sn-13 text-foreground truncate font-medium">{label}</div>
                    {tabUrl && (
                      <div dir="ltr" className="text-sn-10 text-muted mt-0.5 truncate font-mono">
                        {tabUrl.replace(/^https?:\/\//, '')}
                      </div>
                    )}
                  </div>
                  <Radio.Control>
                    <Radio.Indicator />
                  </Radio.Control>
                </Radio.Content>
              </Radio>
            )
          })}
        </RadioGroup>
      ) : (
        <div className="mt-4">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label
              htmlFor={`${titleId}-name`}
              className="text-sn-12 text-foreground block font-medium"
            >
              {t('ai_home.pin_name_label')}
            </label>
            <span className="text-sn-10 text-muted tabular-nums">
              {name.length}/{MAX_NAME_LENGTH}
            </span>
          </div>
          <Input
            ref={nameInputRef}
            id={`${titleId}-name`}
            value={name}
            disabled={isSaving}
            onChange={(event) => {
              isNameEditedRef.current = true
              setName(event.target.value)
              if (error) setError(null)
            }}
            placeholder={t('ai_home.pin_name_placeholder')}
            maxLength={MAX_NAME_LENGTH}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? nameErrorId : undefined}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                if (event.nativeEvent.isComposing || event.keyCode === 229) return
                event.preventDefault()
                void handleSave()
              }
            }}
          />
          {selectedTab && (
            <div className="text-sn-11 text-muted mt-2 flex min-w-0 items-start gap-1.5">
              <AppIcon icon={PinIcon} size={12} className="mt-0.5 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="truncate">{getTabLabel(selectedTab, aiSites)}</div>
                {selectedTabUrl && (
                  <div dir="ltr" className="text-sn-10 mt-0.5 truncate font-mono">
                    {selectedTabUrl.replace(/^https?:\/\//, '')}
                  </div>
                )}
              </div>
            </div>
          )}
          {error && (
            <div
              id={nameErrorId}
              role="alert"
              className="border-danger/25 bg-danger/10 text-danger text-sn-11 mt-2 flex items-start gap-1.5 rounded-lg border px-2.5 py-1.5 font-medium"
            >
              <AppIcon icon={AlertCircleIcon} size={13} className="mt-0.5 shrink-0" />
              <span className="min-w-0 flex-1 leading-snug break-words">{error}</span>
            </div>
          )}
        </div>
      )}

      <DialogFooter>
        {step === 'tab' ? (
          <>
            {cancelButton}
            <Button size="sm" onClick={handleContinue} disabled={!selectedTab}>
              {t('ai_home.pin_next')}
            </Button>
          </>
        ) : (
          <>
            {pinnableTabs.length > 1 && (
              <Button
                variant="ghost"
                size="sm"
                className="me-auto"
                onClick={() => !isSaving && setStep('tab')}
                disabled={isSaving}
              >
                <AppIcon icon={ArrowLeft01Icon} size={14} className="rtl:rotate-180" />
                {t('ai_home.pin_back')}
              </Button>
            )}
            {cancelButton}
            <Button
              size="sm"
              onClick={() => void handleSave()}
              disabled={!name.trim() || isSaving}
              aria-busy={isSaving || undefined}
            >
              {isSaving ? (
                <InlineSpinner size="xs" aria-hidden />
              ) : (
                <AppIcon icon={PinIcon} size={14} />
              )}
              {isSaving ? t('saving') : t('ai_home.pin_save')}
            </Button>
          </>
        )}
      </DialogFooter>
    </Dialog>
  )
}

export default PinAiProjectDialog
