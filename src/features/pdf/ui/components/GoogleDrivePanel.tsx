import { useToastActions } from '@app/providers'
import { useIsAnyPdfViewOccluded } from '@shared/hooks'
import { useManagedContentView } from '@shared/hooks/aiContent/useManagedContentView'
import { registerDomSlot, unregisterDomSlot } from '@shared/lib/domSlot'
import { Button, IconButton, WithTooltip } from '@shared/ui/components/primitives'
import { AppIcon, getAiIcon } from '@ui/components/Icons'

import { Skeleton } from '@heroui/react'
import { AlertCircleIcon, RefreshIcon } from '@hugeicons/core-free-icons'
import { memo, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { AI_DRAFT_DRIVE_SLOT_ID } from './PdfDraftSlot'

/** Stable keys for the loading skeleton's placeholder cards. */
const SKELETON_ROWS = ['one', 'two', 'three', 'four', 'five', 'six'] as const

interface GoogleDrivePanelProps {
  tabId: string
  /** Entry URL; the manager validates it against the Google session partition. */
  webviewUrl?: string
  title: string
  description: string
  reloadLabel: string
  isInteractionBlocked: boolean
}

/**
 * Embedded Google Drive picker inside the PDF panel.
 *
 * Runs as a main-process `WebContentsView` on the shared Gemini web-session
 * partition, positioned by a plain host placeholder — the same mechanism the AI
 * panel uses, so no `<webview>` element (and therefore no `webviewTag`) is needed
 * anywhere in the app.
 */
function GoogleDrivePanel({
  tabId,
  webviewUrl,
  title,
  description,
  reloadLabel,
  isInteractionBlocked
}: GoogleDrivePanelProps) {
  const { t } = useTranslation()
  const viewId = `gdrive:${tabId}`
  const driveDraftSlotRef = useRef<HTMLDivElement>(null)
  const isDialogOpen = useIsAnyPdfViewOccluded()
  const { showWarning } = useToastActions()
  useEffect(() => {
    const element = driveDraftSlotRef.current
    if (!element) return
    registerDomSlot(AI_DRAFT_DRIVE_SLOT_ID, element)
    return () => unregisterDomSlot(AI_DRAFT_DRIVE_SLOT_ID, element)
  }, [])

  const { setHostElement, reload, hasLoadedOnce, error, handleRetry } = useManagedContentView({
    viewId,
    showWarning,
    source: {
      kind: 'google-web-app',
      appId: 'gdrive'
    },
    restoredUrl: webviewUrl,
    modelId: 'gdrive',
    isEnabled: true,
    isHostOwner: true,
    // A native view paints above the DOM, so the themed skeleton can only be
    // seen while the view is hidden. Reveal it on the first completed load.
    revealAfterFirstLoad: true,
    hideWhenError: true,
    // A dialog is the only thing that has to occlude the view, because a native
    // view paints above the DOM. `isInteractionBlocked` deliberately does not
    // drive this: it also covers panel resizing, and blanking the whole panel
    // whenever the divider is dragged would be worse than the few frames of
    // overlap.
    visible: !isDialogOpen
  })

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <div className="border-border bg-surface relative flex items-center justify-between gap-4 border-b px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="border-border bg-default text-foreground flex size-8 shrink-0 items-center justify-center rounded-lg border">
            {getAiIcon('gdrive')}
          </div>
          <div className="min-w-0">
            <div className="text-sn-13 text-foreground truncate font-semibold">{title}</div>
            <div className="text-sn-12 text-muted truncate">{description}</div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <WithTooltip label={reloadLabel}>
            <IconButton
              type="button"
              size="compact"
              variant="ghost"
              onClick={reload}
              aria-label={reloadLabel}
              className="text-muted hover:bg-surface-secondary hover:text-foreground rounded-lg"
            >
              <AppIcon icon={RefreshIcon} size={14} />
            </IconButton>
          </WithTooltip>
        </div>
      </div>

      <div className="relative isolate min-h-0 flex-1">
        <div
          ref={setHostElement}
          className="h-full w-full"
          data-ai-view-host={viewId}
          data-testid="drive-host"
        />

        {!hasLoadedOnce && !error && (
          <div
            role="status"
            aria-busy="true"
            aria-live="polite"
            className="bg-surface z-overlay pointer-events-none absolute inset-0 flex flex-col gap-5 overflow-hidden p-5"
          >
            <span className="sr-only">{t('loading')}</span>
            <div className="flex items-center gap-3">
              <Skeleton className="h-9 w-9 shrink-0 rounded-lg" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-3 w-40 max-w-full rounded-full" />
                <Skeleton className="h-2.5 w-64 max-w-full rounded-full" />
              </div>
            </div>
            <Skeleton className="h-9 w-full rounded-lg" />
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {SKELETON_ROWS.map((row) => (
                <div
                  key={row}
                  className="border-border bg-surface flex items-center gap-3 rounded-xl border p-3"
                >
                  <Skeleton className="h-10 w-10 shrink-0 rounded-lg" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <Skeleton className="h-2.5 w-4/5 rounded-full" />
                    <Skeleton className="h-2 w-1/2 rounded-full" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="bg-surface z-overlay absolute inset-0 flex justify-center overflow-y-auto"
          >
            <div className="my-auto flex max-w-sm flex-col items-center gap-4 p-8 text-center">
              <div className="bg-danger/10 flex h-12 w-12 items-center justify-center rounded-full">
                <AppIcon icon={AlertCircleIcon} size={24} className="text-danger" />
              </div>
              <h3 className="text-sn-16 text-foreground font-semibold">
                {t('ai_error_title', { name: title })}
              </h3>
              <p className="text-sn-12 text-muted leading-relaxed break-words">{error}</p>
              {handleRetry && (
                <Button
                  type="button"
                  variant="outline"
                  className="mt-2 flex items-center gap-2 rounded-full px-6 py-2"
                  onClick={handleRetry}
                >
                  <AppIcon icon={RefreshIcon} size={16} />
                  <span>{reloadLabel}</span>
                </Button>
              )}
            </div>
          </div>
        )}

        {isInteractionBlocked && !error && (
          <div className="z-overlay pointer-events-auto absolute inset-0 bg-transparent" />
        )}
      </div>

      {/*
       * The AI Draft composer portals here while Drive is the active PDF tab.
       * The footer is empty (height 0) unless the composer is mounted, so the
       * Drive host uses the full panel when the draft is closed. When it grows,
       * the existing flex/ResizeObserver path shrinks the native host bounds;
       * the WebContents itself is never recreated or reloaded.
       */}
      <div ref={driveDraftSlotRef} data-testid="drive-ai-draft-slot" className="shrink-0" />
    </div>
  )
}

export default memo(GoogleDrivePanel)
