import { Button } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { Alert02Icon, CloudDownloadIcon, ComputerIcon } from '@hugeicons/core-free-icons'
import { useTranslation } from 'react-i18next'

function BrowserFallback() {
  const { t } = useTranslation()

  return (
    <div className="z-modal bg-background fixed inset-0 flex items-start justify-center overflow-x-hidden overflow-y-auto p-6">
      <div className="animate-surface-in border-border bg-surface shadow-overlay relative z-10 my-auto flex w-full max-w-md flex-col items-center rounded-2xl border p-8 text-center">
        <div className="border-accent/20 bg-default text-accent relative mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border shadow-[var(--surface-shadow)]">
          <AppIcon icon={ComputerIcon} size={32} />
          <AppIcon
            icon={Alert02Icon}
            size={24}
            className="border-warning/30 bg-warning/15 text-warning absolute -right-1.5 -bottom-1.5 rounded-md border p-1"
          />
        </div>

        <h1 className="text-sn-20 text-foreground tracking-sn-tight mb-2 font-bold">
          {t('browser_fallback_title')}
        </h1>

        <p className="text-sn-13 text-muted mb-6 leading-relaxed">
          {t('browser_fallback_description')}
        </p>

        <div className="flex w-full flex-col gap-2.5">
          {/* The only action that actually gets the user into the app is the
              download; retry is a fallback for a mistaken navigation. */}
          <Button
            type="button"
            variant="default"
            size="lg"
            onClick={() => {
              window.location.href = 'https://github.com/ozymandias-get/studynative'
            }}
            className="w-full gap-2"
          >
            <AppIcon icon={CloudDownloadIcon} size={16} />
            <span>{t('browser_fallback_download')}</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="default"
            onClick={() => window.location.reload()}
            className="text-muted w-full gap-2"
          >
            <span>{t('browser_fallback_retry')}</span>
          </Button>
        </div>
      </div>
    </div>
  )
}

export default BrowserFallback
