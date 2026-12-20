import type { UpdateInfo } from '@app/providers'
import { Button, InlineSpinner } from '@shared/ui/components/primitives'
import { DownloadIcon } from '@ui/components/Icons'

import { memo, type ReactNode, useLayoutEffect, useRef, useState } from 'react'

type UpdateStatus = 'idle' | 'checking' | 'available' | 'latest' | 'error'

interface UpdatesCardProps {
  updateStatus: UpdateStatus
  updateInfo: UpdateInfo | null
  t: (key: string) => string
  checkForUpdates: () => Promise<void>
  openReleasesPage: () => Promise<void>
}

function StatusDot({ tone }: { tone: 'success' | 'danger' }) {
  return (
    <span
      aria-hidden
      className={`size-1.5 shrink-0 rounded-full ${tone === 'success' ? 'bg-success' : 'bg-danger'}`}
    />
  )
}

function ReleaseNotes({ notes, t }: { notes: string; t: (key: string) => string }) {
  const [isExpanded, setIsExpanded] = useState(false)
  const [isTruncated, setIsTruncated] = useState(false)
  const notesRef = useRef<HTMLParagraphElement>(null)

  useLayoutEffect(() => {
    const element = notesRef.current
    if (!element) return
    const measure = () => {
      const next = element.scrollHeight > element.clientHeight + 1
      setIsTruncated((previous) => (previous === next ? previous : next))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [isExpanded, notes])

  return (
    <div className="space-y-1">
      <p
        ref={notesRef}
        className={`text-sn-11 text-muted leading-relaxed ${
          isExpanded ? 'break-words whitespace-pre-wrap' : 'line-clamp-3'
        }`}
      >
        {notes}
      </p>
      {(isExpanded || isTruncated) && (
        <button
          type="button"
          onClick={() => setIsExpanded((expanded) => !expanded)}
          aria-expanded={isExpanded}
          className="text-sn-10 text-accent hover:text-foreground focus-visible:ring-focus rounded font-medium underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:outline-none"
        >
          {isExpanded ? t('release_notes_show_less') : t('release_notes_show_more')}
        </button>
      )}
    </div>
  )
}

function renderUpdateStatusContent(
  status: UpdateStatus,
  updateInfo: UpdateInfo | null,
  t: (key: string) => string
): ReactNode {
  switch (status) {
    case 'idle':
      // `idle` means no check has finished yet, not that an update is absent.
      return <p className="text-sn-11 text-muted">{t('update_not_checked')}</p>
    case 'latest':
      return (
        <div className="text-sn-11 text-success flex items-center gap-2 font-medium">
          <StatusDot tone="success" />
          {t('you_have_latest')}
        </div>
      )
    case 'checking':
      return (
        <div className="text-sn-11 text-muted flex items-center gap-2">
          <InlineSpinner size="xs" aria-label={t('checking_updates')} />
          {t('checking_updates')}
        </div>
      )
    case 'available':
      if (!updateInfo) return null

      return (
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span className="text-sn-11 text-foreground font-semibold">{t('new_version')}:</span>
            <span className="text-sn-11 text-foreground font-mono font-medium">
              {updateInfo.version}
            </span>
          </div>
          {updateInfo.releaseName && (
            <p className="text-sn-11 text-muted">{updateInfo.releaseName}</p>
          )}
          {updateInfo.releaseNotes && <ReleaseNotes notes={updateInfo.releaseNotes} t={t} />}
        </div>
      )
    case 'error':
      return (
        <div className="text-sn-11 text-danger flex items-center gap-2 font-medium">
          <StatusDot tone="danger" />
          {t('update_error')}
        </div>
      )
    default:
      return null
  }
}

const UpdatesCard = memo(
  ({ updateStatus, updateInfo, t, checkForUpdates, openReleasesPage }: UpdatesCardProps) => {
    const isChecking = updateStatus === 'checking'
    const isAvailable = updateStatus === 'available' && Boolean(updateInfo)

    return (
      <section
        aria-labelledby="about-updates-title"
        className="border-border flex items-start justify-between gap-3 border-t px-4 py-3"
      >
        <div className="min-w-0 flex-1">
          <h3
            id="about-updates-title"
            className="text-sn-12 text-foreground tracking-sn-tight font-semibold"
          >
            {t('updates')}
          </h3>
          <div className="mt-1 min-w-0" aria-live="polite" aria-atomic="true">
            {renderUpdateStatusContent(updateStatus, updateInfo, t)}
          </div>
        </div>

        {isAvailable ? (
          <div className="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => void openReleasesPage()}
              className="shrink-0 gap-1.5"
            >
              <DownloadIcon className="size-3.5" />
              <span className="text-sn-11 font-medium">{t('download_from_github')}</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => void checkForUpdates()}
              disabled={isChecking}
              aria-busy={isChecking}
              className="shrink-0 whitespace-nowrap"
            >
              <span className="text-sn-11 font-medium">{t('check_for_updates')}</span>
            </Button>
          </div>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => void checkForUpdates()}
            disabled={isChecking}
            aria-busy={isChecking}
            className="shrink-0 whitespace-nowrap"
          >
            <span className="text-sn-11 font-medium">{t('check_for_updates')}</span>
          </Button>
        )}
      </section>
    )
  }
)

UpdatesCard.displayName = 'UpdatesCard'
export default UpdatesCard
