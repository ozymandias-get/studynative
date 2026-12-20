import {
  useShellIntegrationInstall,
  useShellIntegrationRemove,
  useShellIntegrationStatus
} from '@platform/electron/api/useShellIntegrationApi'

import { getElectronApi } from '@shared/lib/electronApi'
import { Logger } from '@shared/lib/logger'
import { useToastActions } from '@shared/stores/toastStore'
import { Button, InlineSpinner } from '@shared/ui/components/primitives'

import { memo, useCallback } from 'react'
import { useTranslation } from 'react-i18next'

import SettingsToggleSwitch from '../shared/SettingsToggleSwitch'

const SHELL_SWITCH_ID = 'about-shell-integration-switch'
const SHELL_DESCRIPTION_ID = 'about-shell-integration-description'
const SHELL_TITLE_ID = 'about-shell-integration-title'

/** Section heading shared by the loading, error and ready states. */
function SectionTitle({ title }: { title: string }) {
  return (
    <h3 id={SHELL_TITLE_ID} className="text-sn-12 text-foreground tracking-sn-tight font-semibold">
      {title}
    </h3>
  )
}

const ShellIntegrationCard = memo(() => {
  const { t, i18n } = useTranslation()
  const { showSuccess, showError } = useToastActions()
  const { data: status, isLoading, isError, isFetching, refetch } = useShellIntegrationStatus()
  const { mutateAsync: install, isPending: isInstalling } = useShellIntegrationInstall()
  const { mutateAsync: remove, isPending: isRemoving } = useShellIntegrationRemove()

  const runMutation = useCallback(
    async (action: () => Promise<{ success: boolean }>, successMessageKey: string) => {
      try {
        const result = await action()
        if (result?.success) {
          showSuccess(t(successMessageKey), t('toast_system_title'))
        } else {
          showError(t('shell_integration_failed'), t('toast_error_title'))
        }
      } catch (error) {
        Logger.warn('[ShellIntegrationCard] Shell integration action failed:', error)
        showError(t('shell_integration_failed'), t('toast_error_title'))
      }
    },
    [showError, showSuccess, t]
  )

  const runInstall = useCallback(
    () => runMutation(() => install(i18n.language), 'shell_integration_installed'),
    [install, i18n.language, runMutation]
  )
  const runRemove = useCallback(
    () => runMutation(() => remove(), 'shell_integration_removed'),
    [remove, runMutation]
  )

  // Web modunda veya Windows dışında bölümü hiç gösterme. Status yüklenirken
  // switch'i "kapalı" gibi göstermek yerine bölüm başlığı + spinner çizilir.
  const platform = getElectronApi()?.platform
  if (platform !== 'win32') return null

  if (isLoading) {
    return (
      <section
        aria-labelledby={SHELL_TITLE_ID}
        aria-busy="true"
        className="border-border flex items-center justify-between gap-3 border-t px-4 py-3"
      >
        <SectionTitle title={t('shell_integration_section')} />
        <InlineSpinner size="sm" aria-label={t('loading')} />
      </section>
    )
  }

  if (isError && !status) {
    return (
      <section
        aria-labelledby={SHELL_TITLE_ID}
        className="border-border flex items-start justify-between gap-3 border-t px-4 py-3"
      >
        <div className="min-w-0">
          <SectionTitle title={t('shell_integration_section')} />
          <p role="alert" className="text-sn-11 text-danger mt-1">
            {t('shell_integration_unknown')}
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => void refetch()}
          className="shrink-0"
        >
          {t('try_again')}
        </Button>
      </section>
    )
  }

  if (!status || !status.supported) return null

  const state = status.state
  const isEnabledOrRepair = state === 'enabled' || state === 'repair'
  const canModify = status.canModify
  const isPending = isInstalling || isRemoving
  const isDisabled = !canModify || isPending || isFetching

  const handleToggle = (shouldEnable: boolean) => {
    if (isDisabled) return
    if (shouldEnable) {
      void runInstall()
    } else {
      void runRemove()
    }
  }

  return (
    <section
      aria-labelledby={SHELL_TITLE_ID}
      className="border-border flex flex-col gap-1 border-t px-4 py-3"
    >
      <SectionTitle title={t('shell_integration_section')} />

      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <label
            htmlFor={SHELL_SWITCH_ID}
            className="text-sn-12 text-foreground block cursor-pointer font-medium"
          >
            {t('shell_integration_title')}
          </label>
          <p id={SHELL_DESCRIPTION_ID} className="text-sn-11 text-muted mt-0.5">
            {t('shell_integration_description')}
          </p>

          {state === 'repair' && canModify && (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1">
              <span className="text-sn-11 text-warning font-medium">
                {t('shell_integration_repair_needed')}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => void runInstall()}
                disabled={isPending || isFetching}
                className="text-sn-11 text-accent hover:text-foreground h-auto px-1 py-0 underline underline-offset-2"
              >
                {t('shell_integration_repair')}
              </Button>
            </div>
          )}

          {state === 'unknown' && (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1">
              <span role="alert" className="text-sn-11 text-danger font-medium">
                {t('shell_integration_unknown')}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => void refetch()}
                className="text-sn-11 text-accent hover:text-foreground h-auto px-1 py-0 underline underline-offset-2"
              >
                {t('try_again')}
              </Button>
            </div>
          )}

          {!canModify && (
            <p className="text-sn-11 text-muted mt-1">{t('shell_integration_dev_read_only')}</p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2 pt-0.5">
          {isPending && <InlineSpinner size="xs" aria-label={t('saving')} />}
          {state !== 'unknown' && (
            <SettingsToggleSwitch
              id={SHELL_SWITCH_ID}
              checked={isEnabledOrRepair}
              onChange={handleToggle}
              disabled={isDisabled}
              size="sm"
              aria-label={t('shell_integration_title')}
              aria-describedby={SHELL_DESCRIPTION_ID}
            />
          )}
        </div>
      </div>
    </section>
  )
})

ShellIntegrationCard.displayName = 'ShellIntegrationCard'
export default ShellIntegrationCard
