import { BlurFade } from '@app/components/ui/blur-fade'
import { ConfirmDialog } from '@app/components/ui/confirm-dialog'
import { MagicCard } from '@app/components/ui/magic-card'
import { Button } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { File01Icon, Upload01Icon } from '@hugeicons/core-free-icons'
import { memo, type MouseEvent, useCallback } from 'react'

import type { LastReadingInfo, PdfReadingProgressProps } from '../../hooks/types'
import PdfRecentControls from './pdfPlaceholder/PdfRecentControls'
import PdfRecentList from './pdfPlaceholder/PdfRecentList'
import { usePdfPlaceholderState } from './pdfPlaceholder/usePdfPlaceholderState'

interface PdfPlaceholderProps extends Pick<
  PdfReadingProgressProps,
  'onResumePdf' | 'onClearResumePdf' | 'onRestoreResumePdf' | 'onRelinkPdf'
> {
  onSelectPdf: () => void
  lastReadingInfo?: LastReadingInfo[] | null
}

function PdfPlaceholder({
  onSelectPdf,
  onResumePdf,
  onClearResumePdf,
  onRestoreResumePdf,
  onRelinkPdf,
  lastReadingInfo
}: PdfPlaceholderProps) {
  const {
    t,
    language,
    recentItems,
    processedItems,
    groupedItems,
    invalidPaths,
    searchQuery,
    sortMode,
    isMobileSearchOpen,
    shouldShowAdvancedControls,
    confirmProps,
    setSearchQuery,
    setSortMode,
    toggleMobileSearch,
    handleResume,
    handleRelink,
    handleRemove,
    handleClearAll
  } = usePdfPlaceholderState({
    onResumePdf,
    onClearResumePdf,
    onRestoreResumePdf,
    onRelinkPdf,
    lastReadingInfo
  })

  const translate = useCallback(
    (key: string, params?: Record<string, string>) => (params ? t(key, params) : t(key)),
    [t]
  )
  const canResume = !!onResumePdf
  const canScrollRecentList = recentItems.length >= 3
  const handleDropSurfaceClick = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      if ((event.target as HTMLElement).closest('button')) return
      onSelectPdf()
    },
    [onSelectPdf]
  )

  return (
    <>
      <div className="custom-scrollbar @container flex h-full flex-col items-center overflow-x-hidden overflow-y-auto px-4 py-6 sm:px-6 sm:py-7">
        <div className="min-h-full w-full max-w-5xl @min-[680px]:h-full">
          <div
            className={
              canResume
                ? 'grid min-h-full grid-cols-1 grid-rows-[auto_auto] gap-5 @min-[680px]:h-full @min-[680px]:min-h-0 @min-[680px]:grid-cols-[minmax(0,300px)_minmax(0,1fr)] @min-[680px]:grid-rows-1 @min-[680px]:gap-4 @min-[860px]:grid-cols-[minmax(0,340px)_minmax(0,1fr)]'
                : 'mx-auto flex min-h-full w-full max-w-lg flex-col justify-center gap-6'
            }
          >
            {/* Hero — a compact drop surface, vertically centred against the
                reading history so the column does not read as a small card
                stranded above a dead half-panel. */}
            <BlurFade className="w-full self-center">
              <MagicCard className="border-border hover:border-accent/50 focus-within:border-accent/50 w-full overflow-hidden rounded-2xl border-dashed">
                {/* Pointer-only shortcut over the card body; the select button
                    below stays the single keyboard and assistive-tech control. */}
                {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events */}
                <div
                  onClick={handleDropSurfaceClick}
                  className="group hover:bg-surface-secondary/40 relative flex min-h-[260px] w-full cursor-pointer flex-col items-center justify-center gap-4 rounded-2xl bg-transparent px-6 py-8 text-center transition-colors"
                >
                  <span
                    aria-hidden
                    className="motion-normal ease-standard pointer-events-none absolute inset-0 opacity-0 transition-opacity group-focus-within/magic:opacity-100 group-hover/magic:opacity-100 motion-reduce:hidden"
                    style={{
                      background:
                        'radial-gradient(200px circle at 50% 34%, color-mix(in oklch, var(--accent) 10%, transparent), transparent 72%)'
                    }}
                  />
                  <span
                    aria-hidden
                    className="border-accent/25 bg-accent/10 text-accent motion-slow relative flex size-14 items-center justify-center rounded-2xl border shadow-[var(--surface-shadow)]"
                  >
                    <AppIcon icon={Upload01Icon} size={24} />
                  </span>

                  <div className="relative space-y-1.5">
                    <h1 className="text-sn-16 text-foreground tracking-sn-tight font-semibold">
                      {t('no_pdf_loaded')}
                    </h1>
                    <p className="text-sn-12 text-muted mx-auto max-w-[320px] leading-relaxed text-balance">
                      {t('drop_pdf_here')}
                    </p>
                  </div>

                  <Button
                    type="button"
                    variant="secondary"
                    size="lg"
                    onClick={onSelectPdf}
                    data-pdf-empty-cta=""
                    className="relative gap-2"
                  >
                    <AppIcon icon={File01Icon} size={16} />
                    <span>{t('select_pdf')}</span>
                  </Button>
                </div>
              </MagicCard>
            </BlurFade>

            {/* Recent Reading Section */}
            {canResume && (
              <div className="border-border flex min-h-0 w-full flex-col gap-4 border-t pt-5 text-start @min-[680px]:border-s @min-[680px]:border-t-0 @min-[680px]:ps-4 @min-[680px]:pt-0">
                <PdfRecentControls
                  t={t}
                  recentCount={recentItems.length}
                  shouldShowAdvancedControls={shouldShowAdvancedControls}
                  searchQuery={searchQuery}
                  sortMode={sortMode}
                  isMobileSearchOpen={isMobileSearchOpen}
                  canClear={!!onClearResumePdf}
                  onSearchQueryChange={setSearchQuery}
                  onSortModeChange={setSortMode}
                  onToggleMobileSearch={toggleMobileSearch}
                  onClearAll={handleClearAll}
                />

                <div
                  className={`-me-1 flex min-h-0 flex-1 flex-col pe-1 ${
                    canScrollRecentList
                      ? '@min-[680px]:custom-scrollbar @min-[680px]:overflow-y-auto'
                      : ''
                  }`}
                >
                  <PdfRecentList
                    t={translate}
                    language={language}
                    recentCount={recentItems.length}
                    processedCount={processedItems.length}
                    groupedItems={groupedItems}
                    invalidPaths={invalidPaths}
                    canResume={canResume}
                    canClear={!!onClearResumePdf}
                    onResume={handleResume}
                    onRelink={onRelinkPdf ? handleRelink : undefined}
                    onRemove={handleRemove}
                    onClearSearch={() => setSearchQuery('')}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      <ConfirmDialog {...confirmProps} />
    </>
  )
}

export default memo(PdfPlaceholder)
