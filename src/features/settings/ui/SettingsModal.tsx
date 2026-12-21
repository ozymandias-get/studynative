import { ConfirmDialog } from '@app/components/ui/confirm-dialog'
import { DialogBackdrop } from '@app/components/ui/dialog'
import { Separator } from '@app/components/ui/separator'
import { useConfirmDialog, useDialogBehavior } from '@shared/hooks'
import { IconButton, SettingsRowIcon, WithTooltip } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { Cancel01Icon, Settings02Icon } from '@hugeicons/core-free-icons'
import { memo, useCallback, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { useHasDirtySettings } from './modal/settingsDirtyGuard'
import SettingsModalContent from './modal/SettingsModalContent'
import SettingsModalSidebar from './modal/SettingsModalSidebar'
import { useSettingsModalState } from './modal/useSettingsModalState'
import { useSettingsSidebarLayout } from './modal/useSettingsSidebarLayout'

interface SettingsModalProps {
  isOpen: boolean
  onClose: () => void
  initialTab?: string
}

const SettingsModal = memo(function SettingsModal({
  isOpen,
  onClose,
  initialTab
}: SettingsModalProps) {
  const { activeTab, setActiveTab, sidebarScrollRef, sidebarSections } = useSettingsModalState({
    isOpen,
    initialTab
  })
  const { t } = useTranslation()

  const dialogRef = useRef<HTMLDivElement>(null)

  const hasUnsavedChanges = useHasDirtySettings()
  const { confirm, props: confirmProps } = useConfirmDialog()

  /**
   * The single close path — the header button, Escape and any tab that asks the
   * modal to close (the selector flow does) all end here. Discarding is the
   * only destructive possibility, so it is the only one that asks. Form
   * registrations are cleaned up by their own unmount effects.
   */
  const handleRequestClose = useCallback(async () => {
    if (hasUnsavedChanges) {
      const hasConfirmedDiscard = await confirm({
        title: t('settings_unsaved_changes_title'),
        description: t('settings_unsaved_changes_description'),
        confirmLabel: t('settings_discard_changes'),
        cancelLabel: t('settings_keep_editing'),
        variant: 'destructive'
      })
      if (!hasConfirmedDiscard) return
    }
    onClose()
  }, [confirm, hasUnsavedChanges, onClose, t])

  useDialogBehavior({
    isOpen,
    onClose: handleRequestClose,
    dialogRef,
    initialFocusRef: dialogRef
  })

  const { containerRef, isCompact } = useSettingsSidebarLayout(isOpen)

  if (!isOpen) {
    return null
  }

  return (
    <>
      <DialogBackdrop
        className={confirmProps.isOpen ? 'bg-transparent' : undefined}
        onClick={(event) => {
          // The backdrop closes the window; clicks that started inside the panel
          // (or inside the confirm dialog) bubble here and must not.
          if (event.target === event.currentTarget) void handleRequestClose()
        }}
      >
        <div
          ref={dialogRef}
          role="dialog"
          tabIndex={-1}
          aria-modal="true"
          aria-labelledby="settings-dialog-title"
          className="animate-surface-in border-border-secondary bg-background shadow-overlay mx-2 flex h-[85dvh] max-h-[calc(100dvh-2rem)] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border focus:outline-none sm:mx-4"
        >
          <div className="flex h-full min-h-0 flex-col">
            <header className="bg-background-secondary flex shrink-0 items-center justify-between px-5 py-3.5">
              <div className="flex min-w-0 items-center gap-3">
                <SettingsRowIcon>
                  <AppIcon icon={Settings02Icon} className="h-4 w-4" />
                </SettingsRowIcon>
                <div className="min-w-0 space-y-0.5">
                  <h2
                    id="settings-dialog-title"
                    className="text-foreground tracking-sn-tight text-sn-16 truncate font-semibold"
                  >
                    {t('settings_title')}
                  </h2>
                  <p className="text-muted text-sn-12 hidden truncate sm:block">
                    {t('settings_header_description')}
                  </p>
                </div>
              </div>
              <WithTooltip label={t('close')}>
                <IconButton
                  size="default"
                  variant="ghost"
                  onClick={handleRequestClose}
                  aria-label={t('close')}
                  className="text-muted hover:bg-surface-secondary hover:text-foreground shrink-0 rounded-lg"
                >
                  <AppIcon icon={Cancel01Icon} size={16} aria-hidden="true" />
                </IconButton>
              </WithTooltip>
            </header>

            <Separator />
            <div ref={containerRef} className="flex min-h-0 flex-1 overflow-hidden">
              <SettingsModalSidebar
                activeTab={activeTab}
                setActiveTab={setActiveTab}
                sidebarScrollRef={sidebarScrollRef}
                sidebarSections={sidebarSections}
                isCompact={isCompact}
              />

              <SettingsModalContent
                activeTab={activeTab}
                onClose={handleRequestClose}
                setActiveTab={setActiveTab}
              />
            </div>
          </div>
        </div>
      </DialogBackdrop>

      <ConfirmDialog {...confirmProps} />
    </>
  )
})

export default SettingsModal
