import { BlurFade } from '@app/components/ui/blur-fade'
import { DialogBackdrop } from '@app/components/ui/dialog'
import { MagicCard } from '@app/components/ui/magic-card'
import { useDialogBehavior } from '@shared/hooks'
import { Logger } from '@shared/lib/logger'
import { cn } from '@shared/lib/uiUtils'
import { useLanguage } from '@shared/stores/languageStore'
import { useToastActions } from '@shared/stores/toastStore'
import { Button } from '@shared/ui/components/primitives'
import { AppIcon, LanguageFlag } from '@ui/components/Icons'

import { Radio, RadioGroup } from '@heroui/react'
import { ArrowRight01Icon, Loading03Icon } from '@hugeicons/core-free-icons'
import { memo, useCallback, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

export function LanguageSelectionDialog() {
  const { isOnboardingDone, languages, language, setLanguage, completeOnboarding } = useLanguage()
  const { t, i18n } = useTranslation()
  const { showError } = useToastActions()
  const [selectedLang, setSelectedLang] = useState<string | null>(null)
  const [isContinuing, setIsContinuing] = useState(false)
  const [loadedLanguages, setLoadedLanguages] = useState<Record<string, boolean>>({})
  const titleId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const activeLanguage = selectedLang ?? language ?? 'en'

  useEffect(() => {
    if (typeof i18n?.loadLanguages !== 'function') return
    const codes = Object.values(languages).map((lang) => lang.code)
    let isCancelled = false
    void Promise.all(
      codes.map((code) =>
        i18n.loadLanguages(code).then(
          () => code,
          () => null
        )
      )
    ).then((loadedCodes) => {
      if (isCancelled) return
      setLoadedLanguages((previous) => {
        const next = { ...previous }
        for (const code of loadedCodes) {
          if (code) next[code] = true
        }
        return next
      })
    })
    return () => {
      isCancelled = true
    }
  }, [i18n, languages])

  const isLanguageReady = (code: string) =>
    loadedLanguages[code] === true ||
    typeof i18n?.loadLanguages !== 'function' ||
    i18n?.hasResourceBundle?.(code, 'translation') === true

  const titleLanguage = isLanguageReady(activeLanguage) ? activeLanguage : 'en'
  const onboardingTitle = t('onboarding_language_title', { lng: titleLanguage })
  const continueLabel = isLanguageReady(activeLanguage)
    ? t('continue', { lng: activeLanguage })
    : t('continue')

  const handleContinue = useCallback(async () => {
    if (!selectedLang || isContinuing) return
    setIsContinuing(true)
    try {
      await setLanguage(selectedLang)
      completeOnboarding()
    } catch (error) {
      Logger.error('[LanguageSelectionDialog] Continue failed:', error)
      showError(t('toast_settings_save_failed'))
    } finally {
      setIsContinuing(false)
    }
  }, [selectedLang, isContinuing, setLanguage, completeOnboarding, showError, t])

  const isVisible = !isOnboardingDone

  // Standardized focus-trap via useDialogBehavior — single source of truth for
  // all modals (dialog.tsx, SettingsModal, HistoryModal). Previously this dialog
  // had a bespoke useLayoutEffect + globalScrollLockCount + Tab handler that
  // diverged from the shared hook and allowed focus to escape to the embedded view
  // / PDF toolbar. Now it uses the same Escape-to-close, Tab trap, scroll lock
  // and focus-restore path as every other dialog.
  useDialogBehavior({
    isOpen: isVisible,
    onClose: () => {},
    dialogRef: dialogRef as React.RefObject<HTMLElement | null>,
    initialFocusRef: undefined
  })

  return (
    <>
      {isVisible &&
        createPortal(
          <DialogBackdrop key="language-onboarding">
            <div
              ref={dialogRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby={titleId}
              tabIndex={-1}
              className="animate-surface-in border-border bg-overlay text-foreground shadow-overlay custom-scrollbar max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-2xl border p-6 text-center outline-none"
            >
              <h2 id={titleId} className="text-sn-20 text-foreground font-semibold">
                {onboardingTitle}
              </h2>

              <form
                onSubmit={(event) => {
                  event.preventDefault()
                  void handleContinue()
                }}
                onKeyDownCapture={(event) => {
                  if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
                  if (!selectedLang || isContinuing) return
                  event.preventDefault()
                  void handleContinue()
                }}
              >
                <RadioGroup
                  value={selectedLang ?? ''}
                  onChange={(value) => setSelectedLang(value)}
                  aria-label={onboardingTitle}
                  className="mt-6 flex flex-col gap-2.5"
                >
                  {Object.values(languages).map((lang, index) => {
                    const isSelected = selectedLang === lang.code
                    return (
                      <BlurFade key={lang.code} delay={index * 0.06} className="w-full">
                        <MagicCard
                          className={cn(
                            'w-full rounded-xl',
                            isSelected &&
                              'border-accent/60 bg-surface-secondary hover:border-accent/60'
                          )}
                        >
                          <Radio
                            value={lang.code}
                            className="mt-0 w-full rounded-xl bg-transparent"
                          >
                            <Radio.Content className="flex w-full items-center gap-3.5 p-3 text-start">
                              <span
                                aria-hidden
                                className="border-border bg-default flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border p-1.5"
                              >
                                <LanguageFlag code={lang.code} />
                              </span>
                              <div className="flex min-w-0 flex-1 flex-col">
                                <span className="text-sn-13 text-foreground font-semibold">
                                  {lang.nativeName}
                                </span>
                                <span className="text-sn-12 text-muted">{lang.name}</span>
                              </div>
                              <Radio.Control className="ms-auto size-5">
                                <Radio.Indicator />
                              </Radio.Control>
                            </Radio.Content>
                          </Radio>
                        </MagicCard>
                      </BlurFade>
                    )
                  })}
                </RadioGroup>

                <Button
                  type="button"
                  onClick={handleContinue}
                  disabled={!selectedLang || isContinuing}
                  aria-busy={isContinuing || undefined}
                  size="default"
                  className="mt-6 w-full font-semibold"
                >
                  {continueLabel}
                  <AppIcon
                    icon={isContinuing ? Loading03Icon : ArrowRight01Icon}
                    size={14}
                    className={
                      isContinuing
                        ? 'shrink-0 animate-spin motion-reduce:animate-none'
                        : 'shrink-0 rtl:rotate-180'
                    }
                  />
                </Button>
              </form>
            </div>
          </DialogBackdrop>,
          document.body
        )}
    </>
  )
}

export default memo(LanguageSelectionDialog)
