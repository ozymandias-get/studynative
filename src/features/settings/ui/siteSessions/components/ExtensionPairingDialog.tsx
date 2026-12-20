import {
  useNativeMessagingPairingCodeQuery,
  useNativeMessagingStatusQuery
} from '@platform/electron/api/useNativeMessagingApi'

import { Dialog, DialogFooter, DialogTitle } from '@app/components/ui/dialog'
import { useClipboard } from '@shared/hooks/useClipboard'
import { Button, WithTooltip } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { Copy01Icon, FolderImportIcon, Loading03Icon, Tick02Icon } from '@hugeicons/core-free-icons'
import { memo, useCallback, useId } from 'react'
import { useTranslation } from 'react-i18next'

import { extensionInstallView, useExtensionInstall } from './useExtensionInstall'

interface ExtensionPairingDialogProps {
  open: boolean
  onClose: () => void
}

/**
 * Installs and pairs the Chrome extension that ships with the app.
 *
 * The user presses "Install", the app copies the bundled folder to a stable
 * path and puts that path on the clipboard. The user loads it once from
 * `chrome://extensions` and pastes the pairing code below.
 */
function ExtensionPairingDialog({ open: isOpen, onClose }: ExtensionPairingDialogProps) {
  const { t } = useTranslation()
  const titleId = useId()
  const {
    data: pairingCode,
    isLoading,
    refetch: refetchPairingCode
  } = useNativeMessagingPairingCodeQuery(isOpen)
  const { data: extensionInfo } = useNativeMessagingStatusQuery()
  const {
    installed,
    installFailed: hasInstallFailed,
    isInstalling,
    isPathCopied,
    copyPath,
    install
  } = useExtensionInstall()
  const { copy, isCopied } = useClipboard()

  const handleCopy = useCallback(() => {
    if (!pairingCode) return
    void copy(pairingCode)
  }, [copy, pairingCode])

  const isConnected = extensionInfo?.status === 'connected'
  const isPaired = extensionInfo?.paired === true
  const hasPairingError = !isLoading && !pairingCode
  const {
    installStatusKey,
    installedPaired: hasInstalledPaired,
    installedLoaded: hasInstalledLoaded
  } = extensionInstallView(installed, extensionInfo)

  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      size="md"
      ariaLabelledBy={titleId}
      panelClassName="px-6 py-5"
    >
      <div className="flex flex-col gap-4 text-start">
        <DialogTitle id={titleId}>{t('ws_extension_pairing_title')}</DialogTitle>
        <p className="text-sn-13 text-muted leading-relaxed">{t('ws_extension_pairing_desc')}</p>

        <div className="flex flex-col gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => void install()}
            disabled={isInstalling}
            aria-busy={isInstalling}
            className="w-full gap-2"
          >
            {isInstalling ? (
              <AppIcon
                icon={Loading03Icon}
                size={16}
                className="animate-spin motion-reduce:animate-none"
              />
            ) : (
              <AppIcon icon={FolderImportIcon} size={16} />
            )}
            <span className="text-sn-12 font-semibold">{t('ws_extension_install_btn')}</span>
          </Button>

          {installed && installStatusKey && (
            <div
              className={`flex flex-col gap-2 rounded-lg border p-2.5 ${
                hasInstalledPaired
                  ? 'border-success/20 bg-success/[0.04]'
                  : 'border-warning/25 bg-warning/[0.04]'
              }`}
            >
              <span
                className={`text-sn-11 font-semibold ${
                  hasInstalledPaired ? 'text-success' : 'text-warning'
                }`}
              >
                {t('ws_extension_install_ready')} · v{installed.version}
              </span>
              <div className="flex items-center justify-between gap-2">
                <WithTooltip label={installed.path}>
                  <code
                    dir="ltr"
                    className="text-sn-10 text-muted min-w-0 flex-1 truncate font-mono select-all"
                  >
                    {installed.path}
                  </code>
                </WithTooltip>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => void copyPath(installed.path)}
                  className="shrink-0 gap-1.5"
                >
                  {isPathCopied ? (
                    <AppIcon icon={Tick02Icon} size={12} />
                  ) : (
                    <AppIcon icon={Copy01Icon} size={12} />
                  )}
                  <span className="text-sn-10 font-semibold">
                    {isPathCopied
                      ? t('ws_extension_install_copied')
                      : t('ws_extension_install_copy_btn')}
                  </span>
                </Button>
              </div>
              <p className="text-sn-11 text-muted leading-relaxed">{t(installStatusKey)}</p>
              {installed.refreshed && hasInstalledLoaded && (
                <p className="text-sn-11 text-warning leading-relaxed">
                  {t('ws_extension_install_reload_hint')}
                </p>
              )}
            </div>
          )}

          {hasInstallFailed && (
            <p role="alert" className="text-sn-11 text-danger">
              {t('ws_extension_install_error')}
            </p>
          )}
        </div>

        <ol className="flex list-decimal flex-col gap-2 ps-5">
          <li className="text-sn-12 text-muted leading-relaxed">
            {t('ws_extension_pairing_step1')}
          </li>
          <li className="text-sn-12 text-muted leading-relaxed">
            {t('ws_extension_pairing_step2')}
          </li>
          <li className="text-sn-12 text-muted leading-relaxed">
            {t('ws_extension_pairing_step3')}
          </li>
          <li className="text-sn-12 text-muted leading-relaxed">
            {t('ws_extension_pairing_step4')}
          </li>
        </ol>

        <div className="flex flex-col gap-2">
          <span className="text-sn-12 text-foreground font-semibold">
            {t('ws_extension_pairing_code_label')}
          </span>
          <div
            className={`flex items-center justify-between gap-2 rounded-lg border p-2 ${
              hasPairingError ? 'border-danger/30 bg-danger/5' : 'border-border bg-surface'
            }`}
          >
            <span
              data-testid="pairing-code"
              dir="ltr"
              // The code arrives asynchronously and can fail; the live region is
              // what tells a screen reader which of those happened.
              aria-live="polite"
              aria-busy={isLoading || undefined}
              className={`text-sn-12 min-w-0 flex-1 truncate select-all ${
                hasPairingError ? 'text-danger font-sans' : 'text-foreground font-mono'
              }`}
            >
              {isLoading ? (
                <>
                  <AppIcon
                    icon={Loading03Icon}
                    size={14}
                    className="animate-spin motion-reduce:animate-none"
                  />
                  <span className="sr-only">{t('loading')}</span>
                </>
              ) : (
                (pairingCode ?? t('ws_extension_pairing_error'))
              )}
            </span>
            {!isLoading && !pairingCode && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void refetchPairingCode?.()}
                className="shrink-0"
              >
                <span className="text-sn-11 font-semibold">{t('try_again')}</span>
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCopy}
              disabled={!pairingCode}
              aria-label={
                isCopied ? t('ws_extension_pairing_copied') : t('ws_extension_pairing_copy_btn')
              }
            >
              {isCopied ? (
                <span className="text-sn-11 text-success flex items-center gap-1 font-semibold">
                  <AppIcon icon={Tick02Icon} size={12} />
                  {t('ws_extension_pairing_copied')}
                </span>
              ) : (
                <span className="text-sn-11 flex items-center gap-1">
                  <AppIcon icon={Copy01Icon} size={12} />
                  {t('ws_extension_pairing_copy_btn')}
                </span>
              )}
            </Button>
            <span role="status" data-testid="pairing-copy-status" className="sr-only">
              {isCopied ? t('ws_extension_pairing_copied') : ''}
            </span>
          </div>
          <p className="text-sn-11 text-muted leading-relaxed">
            {t('ws_extension_pairing_code_hint')}
          </p>
        </div>

        <p role="status" className="text-sn-12 text-muted">
          {isPaired
            ? t('ws_extension_pairing_status_paired')
            : isConnected
              ? t('ws_extension_pairing_status_unpaired')
              : t('ws_extension_pairing_status_waiting')}
        </p>

        <DialogFooter>
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            {t('ws_extension_pairing_done_btn')}
          </Button>
        </DialogFooter>
      </div>
    </Dialog>
  )
}

export default memo(ExtensionPairingDialog)
