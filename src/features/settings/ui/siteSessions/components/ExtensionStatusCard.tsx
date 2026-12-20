import type { NativeMessagingExtensionInfo } from '@shared-core/types'

import { useNativeMessagingStatusQuery } from '@platform/electron/api/useNativeMessagingApi'

import { getElectronApi } from '@shared/lib/electronApi'
import { Button, SettingsSection, WithTooltip } from '@shared/ui/components/primitives'
import { AppIcon, ExternalLinkIcon, SettingsIcon } from '@ui/components/Icons'

import {
  Copy01Icon,
  FolderImportIcon,
  Key01Icon,
  Loading03Icon,
  Tick02Icon
} from '@hugeicons/core-free-icons'
import { memo } from 'react'

import { extensionInstallView, useExtensionInstall } from './useExtensionInstall'

interface ExtensionStatusCardProps {
  t: (key: string) => string
  onShowPairing: () => void
  /** Render without a Section card when another section already groups it. */
  embedded?: boolean
}

function ExtensionStatusCard({
  t,
  onShowPairing,
  embedded: isEmbedded = false
}: ExtensionStatusCardProps) {
  // Polling + connect/disconnect invalidation live in the platform hook (STD-014).
  const { data: extensionInfo } = useNativeMessagingStatusQuery()
  const {
    installed,
    installFailed: hasInstallFailed,
    isInstalling,
    isPathCopied,
    copyPath,
    install
  } = useExtensionInstall()

  const statusKey = (info: NativeMessagingExtensionInfo | null): string => {
    if (!info) return 'ws_extension_status_disconnected'

    if (info.status === 'connected') {
      return info.paired ? 'ws_extension_status_connected' : 'ws_extension_status_unpaired'
    }

    if (info.status === 'error') {
      return 'ws_extension_status_error'
    }

    if (info.status === 'connecting') {
      const hint = info.userHint
      if (hint === 'waiting_long') {
        return 'ws_extension_status_waiting_long'
      }
      if (hint === 'waiting') {
        return 'ws_extension_status_waiting'
      }
      return 'ws_extension_status_connecting'
    }

    return 'ws_extension_status_disconnected'
  }

  const dotColor = (info: NativeMessagingExtensionInfo | null): string => {
    if (!info) return 'bg-muted/40'
    if (info.status === 'connected') {
      return info.paired ? 'bg-success' : 'bg-warning'
    }
    if (info.status === 'error') return 'bg-danger'
    if (info.status === 'connecting') return 'bg-warning'
    return 'bg-muted/40'
  }

  // The files being ready is not the same as Chrome loading them, and loading
  // is not the same as pairing. The block only turns green when the extension
  // really paired; otherwise it says what the user still has to do.
  const {
    installStatusKey,
    installedPaired: hasInstalledPaired,
    installedLoaded: hasInstalledLoaded
  } = extensionInstallView(installed, extensionInfo)
  const isDevBuild = extensionInfo?.environment === 'dev'

  const content = (
    <>
      <div className="border-border bg-surface @container flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span
            aria-hidden="true"
            className={`size-2 shrink-0 rounded-full ${dotColor(extensionInfo ?? null)}`}
          />
          {/* The text only changes when the status actually changes, so a
              polite live region announces connect/disconnect transitions
              without re-reading unchanged polling results. */}
          <span
            role="status"
            aria-live="polite"
            aria-atomic="true"
            className="text-sn-12 text-muted min-w-0"
          >
            {t(statusKey(extensionInfo ?? null))}
          </span>
        </div>

        {/* In a narrow panel the actions take their own row instead of being
            squeezed next to a long, translated status string. */}
        <div className="flex w-full flex-wrap items-center gap-2 @min-[420px]:w-auto @min-[420px]:shrink-0">
          {extensionInfo?.paired && extensionInfo.status !== 'connected' && (
            <Button
              type="button"
              variant="link"
              size="xs"
              // Any supported site makes the extension talk to the app; Gemini
              // is the one the button has always opened, and the label says so.
              onClick={() => getElectronApi()?.openExternal('https://gemini.google.com/app')}
              aria-label={`${t('ws_extension_wake_btn')} (${t('opens_in_new_tab')})`}
              className="text-warning hover:text-foreground focus-visible:ring-focus gap-1.5 focus-visible:ring-2 focus-visible:outline-none @max-[420px]:flex-1"
            >
              <span className="text-sn-11 font-semibold">{t('ws_extension_wake_btn')}</span>
              <ExternalLinkIcon className="size-3.5" />
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => void install()}
            disabled={isInstalling}
            aria-busy={isInstalling}
            className="gap-1.5 @max-[420px]:flex-1"
          >
            {isInstalling ? (
              <AppIcon
                icon={Loading03Icon}
                size={14}
                className="animate-spin motion-reduce:animate-none"
              />
            ) : (
              <AppIcon icon={FolderImportIcon} size={14} />
            )}
            <span className="text-sn-11 font-semibold">{t('ws_extension_install_btn')}</span>
          </Button>
          <Button
            type="button"
            size="xs"
            onClick={onShowPairing}
            className="gap-1.5 @max-[420px]:flex-1"
          >
            <AppIcon icon={Key01Icon} size={14} />
            <span className="text-sn-11 font-semibold">{t('ws_extension_pair_btn')}</span>
          </Button>
        </div>
      </div>

      {/* The two apps run at the same time and each one pairs with its own
          extension. Naming the build here is what keeps a user from loading the
          release folder in a development session and wondering why it never
          connects. */}
      {isDevBuild && (
        <p className="text-sn-11 text-muted mt-2 leading-relaxed">
          {t('ws_extension_dev_build_notice')}
        </p>
      )}

      {installed && installStatusKey && (
        <div
          className={`mt-3 flex flex-col gap-2 rounded-xl border p-3 ${
            hasInstalledPaired
              ? 'border-success/20 bg-success/[0.04]'
              : 'border-warning/25 bg-warning/[0.04]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={`text-sn-11 font-semibold ${
                hasInstalledPaired ? 'text-success' : 'text-warning'
              }`}
            >
              {t('ws_extension_install_ready')} · v{installed.version}
            </span>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => void copyPath(installed.path)}
              className="gap-1.5"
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
            <span role="status" aria-live="polite" className="sr-only">
              {isPathCopied ? t('ws_extension_install_copied') : ''}
            </span>
          </div>
          <WithTooltip label={installed.path}>
            <code dir="ltr" className="text-sn-10 text-muted truncate font-mono select-all">
              {installed.path}
            </code>
          </WithTooltip>
          <p className="text-sn-11 text-muted leading-relaxed">{t('ws_extension_install_hint')}</p>
          <p className="text-sn-11 text-muted leading-relaxed">{t(installStatusKey)}</p>
          {installed.refreshed && hasInstalledLoaded && (
            <p className="text-sn-11 text-warning leading-relaxed">
              {t('ws_extension_install_reload_hint')}
            </p>
          )}
        </div>
      )}

      {hasInstallFailed && (
        <p role="alert" className="text-sn-11 text-danger mt-2">
          {t('ws_extension_install_error')}
        </p>
      )}
    </>
  )

  if (isEmbedded) return content

  return (
    <SettingsSection icon={<SettingsIcon className="h-4 w-4" />} title={t('ws_extension_title')}>
      {content}
    </SettingsSection>
  )
}

export default memo(ExtensionStatusCard)
