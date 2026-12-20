import { APP_CONSTANTS } from '@shared/constants/appConstants'
import { useClipboard } from '@shared/hooks/useClipboard'
import { Button, WithTooltip } from '@shared/ui/components/primitives'
import { AppIcon, GithubIcon } from '@ui/components/Icons'

import { LinkSquare02Icon, Tick02Icon } from '@hugeicons/core-free-icons'
import { memo, useEffect, useState } from 'react'

interface AppInfoSectionProps {
  t: (key: string) => string
  appVersion: string | null
}

const AppInfoSection = memo(({ t, appVersion }: AppInfoSectionProps) => {
  const { copy, isCopied } = useClipboard()
  const [isNarrowViewport, setIsNarrowViewport] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
    return !window.matchMedia('(min-width: 640px)').matches
  })

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const query = window.matchMedia('(min-width: 640px)')
    const update = () => setIsNarrowViewport(!query.matches)
    update()
    query.addEventListener?.('change', update)
    return () => query.removeEventListener?.('change', update)
  }, [])

  const copyLabel = isCopied ? t('copied') : t('copy_version')
  const repositoryLabel = `${t('github_repository')} (${t('opens_in_new_tab')})`

  return (
    <header className="flex items-start justify-between gap-3 px-4 py-4">
      <div className="flex min-w-0 items-center gap-3">
        <img
          // `BASE_URL` is `'/'` under the dev server and `'./'` in the packaged
          // build; an absolute `/icon.png` would resolve to the drive root once
          // the renderer is loaded over `file://`, leaving the logo blank.
          src={`${import.meta.env.BASE_URL}icon.png`}
          alt=""
          aria-hidden
          className="border-border size-10 shrink-0 rounded-xl border"
        />

        <div className="min-w-0">
          <h2 className="text-sn-15 text-foreground tracking-sn-tight truncate font-semibold">
            {t('app_name')}
          </h2>
          <div className="mt-1 flex min-w-0 items-center gap-1.5">
            <span className="text-sn-11 text-muted shrink-0">{t('version')}</span>
            <WithTooltip label={copyLabel}>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => {
                  if (appVersion) void copy(appVersion)
                }}
                disabled={!appVersion}
                aria-label={copyLabel}
                className="text-sn-12 text-foreground hover:bg-surface-secondary min-w-0 gap-1 px-2 font-mono font-semibold"
              >
                <span className="truncate">{appVersion ?? t('loading')}</span>
                {/* Always mount the status slot so copying never changes the button width. */}
                <span
                  aria-hidden
                  className="flex size-3.5 shrink-0 items-center justify-center overflow-hidden"
                >
                  {isCopied && (
                    <AppIcon icon={Tick02Icon} size={12} className="text-success shrink-0" />
                  )}
                </span>
              </Button>
            </WithTooltip>
            <span role="status" aria-live="polite" className="sr-only">
              {isCopied ? t('copied') : ''}
            </span>
          </div>
        </div>
      </div>

      <WithTooltip label={isNarrowViewport ? t('github_repository') : undefined}>
        <a
          href={APP_CONSTANTS.GITHUB_REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={repositoryLabel}
          className="text-muted hover:text-foreground hover:bg-surface-secondary focus-visible:ring-focus flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1 transition-colors focus-visible:ring-2 focus-visible:outline-none"
        >
          <GithubIcon className="size-4" aria-hidden />
          <span className="text-sn-12 hidden font-medium sm:inline">{t('github_repository')}</span>
          <AppIcon icon={LinkSquare02Icon} size={12} className="shrink-0" />
        </a>
      </WithTooltip>
    </header>
  )
})

AppInfoSection.displayName = 'AppInfoSection'
export default AppInfoSection
