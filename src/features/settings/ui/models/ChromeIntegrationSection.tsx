import type { SiteSessionView } from '@shared-core/types/siteSession'

import { ConfirmDialog } from '@app/components/ui/confirm-dialog'
import type { ConfirmDialogProps } from '@shared/hooks/useConfirmDialog'
import {
  Button,
  InlineSpinner,
  SettingsSection,
  WithTooltip
} from '@shared/ui/components/primitives'
import { AppIcon, CloseIcon, SettingsIcon } from '@ui/components/Icons'

import { Accordion } from '@heroui/react'
import { ChromeIcon } from '@hugeicons/core-free-icons'
import { memo } from 'react'

import SettingsAccordionHeader from '../shared/SettingsAccordionHeader'
import {
  ExtensionPairingDialog,
  ExtensionProfileSelector,
  ExtensionStatusCard
} from '../siteSessions/components'
import SiteSessionRiskNotice from '../siteSessions/SiteSessionRiskNotice'
import type { SiteSessionTranslate } from '../siteSessions/types'

interface ChromeIntegrationSectionProps {
  t: SiteSessionTranslate
  isBusy: boolean
  canClearAll: boolean
  clearProgress: { done: number; total: number } | null
  failedClearSites: SiteSessionView[]
  onClearAll: () => void
  onRetryFailedClear: () => void
  confirmProps: ConfirmDialogProps
  riskItems: string[]
  mitigationItems: string[]
  pairingOpen: boolean
  openPairing: () => void
  closePairing: () => void
}

/**
 * The one place the Chrome bridge is managed.
 *
 * The extension card, the profile picker, pairing and the session maintenance
 * actions all live here, so the unified platform list does not repeat a
 * connection query or mount a second pairing dialog.
 */
const ChromeIntegrationSection = memo(function ChromeIntegrationSection({
  t,
  isBusy,
  canClearAll,
  clearProgress,
  failedClearSites,
  onClearAll,
  onRetryFailedClear,
  confirmProps,
  riskItems,
  mitigationItems,
  pairingOpen: isPairingOpen,
  openPairing,
  closePairing
}: ChromeIntegrationSectionProps) {
  return (
    <SettingsSection
      icon={<AppIcon icon={ChromeIcon} size={16} />}
      title={t('chrome_integration_title')}
      detail={t('chrome_integration_description')}
    >
      <ExtensionStatusCard t={t} onShowPairing={openPairing} embedded />

      <ExtensionProfileSelector t={t} embedded />

      <Accordion hideSeparator className="flex flex-col">
        <Accordion.Item
          id="chrome-integration-management"
          className="border-border/80 bg-surface overflow-hidden rounded-xl border border-solid transition-colors"
        >
          <SettingsAccordionHeader
            icon={<SettingsIcon className="h-4 w-4" />}
            title={t('chrome_integration_management')}
          />

          <Accordion.Panel>
            <Accordion.Body className="border-border/40 flex flex-col gap-3 border-t px-4 pt-3 pb-4">
              <SiteSessionRiskNotice
                t={t}
                riskItems={riskItems}
                mitigationItems={mitigationItems}
                embedded
              />

              <div className="border-border flex flex-col gap-2 rounded-xl border p-3">
                <WithTooltip label={!canClearAll ? t('ws_clear_all_disabled_hint') : undefined}>
                  <Button
                    type="button"
                    variant="destructive-outline"
                    size="sm"
                    onClick={onClearAll}
                    disabled={isBusy || !canClearAll}
                    aria-busy={Boolean(clearProgress)}
                    className="gap-2 self-start"
                  >
                    {clearProgress ? (
                      <InlineSpinner className="size-3.5" aria-hidden />
                    ) : (
                      <CloseIcon className="h-4 w-4" />
                    )}
                    <span className="text-sn-12 font-semibold">
                      {clearProgress
                        ? t('ws_clear_all_progress', {
                            done: String(clearProgress.done),
                            total: String(clearProgress.total)
                          })
                        : t('ws_clear_all_btn')}
                    </span>
                  </Button>
                </WithTooltip>

                <p className="text-sn-11 text-muted leading-relaxed">{t('ws_clear_all_hint')}</p>

                {failedClearSites.length > 0 && (
                  <div
                    role="alert"
                    className="border-danger/30 bg-danger/5 flex flex-col gap-2 rounded-lg border p-3"
                  >
                    <p className="text-sn-12 text-danger leading-relaxed">
                      {t('ws_clear_all_failed_notice', {
                        count: String(failedClearSites.length),
                        sites: failedClearSites.map((view) => t(view.labelKey)).join(', ')
                      })}
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void onRetryFailedClear()}
                      disabled={isBusy}
                      className="self-start"
                    >
                      <span className="text-sn-11 font-semibold">
                        {t('ws_clear_all_retry_btn')}
                      </span>
                    </Button>
                  </div>
                )}
              </div>
            </Accordion.Body>
          </Accordion.Panel>
        </Accordion.Item>
      </Accordion>

      <ExtensionPairingDialog open={isPairingOpen} onClose={closePairing} />
      <ConfirmDialog {...confirmProps} />
    </SettingsSection>
  )
})

export default ChromeIntegrationSection
