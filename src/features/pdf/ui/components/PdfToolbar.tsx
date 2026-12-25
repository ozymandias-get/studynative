import type { PdfFile } from '@shared-core/types'

import AutoSendTogglePill from '@app/ui/AutoSendTogglePill'
import { pdfDocumentId } from '@shared/lib/pdfDocumentIdentity'
import { cn } from '@shared/lib/uiUtils'
import { IconButton, WithTooltip } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { ToggleButton, Toolbar } from '@heroui/react'
import {
  Cancel01Icon,
  HandGripIcon,
  Layout01Icon,
  RefreshIcon,
  Search01Icon,
  SidebarLeftIcon,
  SquareIcon
} from '@hugeicons/core-free-icons'
import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useShallow } from 'zustand/react/shallow'

import { usePdfSearchStore } from '../hooks/usePdfSearchStore'
import PdfPageNav, { type PdfPageNavigationProps } from './PdfPageNav'
import PdfSearchBar from './PdfSearchBar'
import PdfToolbarCompactMenu, { PDF_TOOLBAR_IDLE_CLASS } from './PdfToolbarCompactMenu'
import PdfZoomControls, { type CurrentScaleComponent, type ZoomComponent } from './PdfZoomControls'
import { getResizeObserverInlineSize } from './usePdfViewerLayout'

/**
 * The search store is shared by every mounted toolbar (workspace + focus
 * overlay overlap during the focus transition). Only the last toolbar leaving
 * may reset it, or the exiting copy would close the surviving viewer's search.
 */
let mountedToolbarCount = 0

/** Icon-only toggle shared by the thumbnail, mode-switch and pan buttons. */
const PDF_TOOLBAR_TOGGLE_CLASS =
  'text-muted hover:bg-surface-secondary hover:text-foreground data-[selected=true]:bg-surface-tertiary data-[selected=true]:text-foreground inline-flex size-7 items-center justify-center rounded-md p-0 transition-colors [&>svg]:m-0'

interface PdfToolbarProps extends PdfPageNavigationProps {
  pdfFile: PdfFile | null
  panMode: boolean
  onTogglePanMode: () => void
  highlight: (keyword: string, options?: { caseSensitive?: boolean; wholeWord?: boolean }) => void
  clearHighlights: () => void
  /** Matches painted by the renderer for the current query; `0` when unknown. */
  matchCount?: number
  activeMatchIndex?: number
  onNextMatch?: () => void
  onPreviousMatch?: () => void
  ZoomIn: ZoomComponent
  ZoomOut: ZoomComponent
  CurrentScale: CurrentScaleComponent
  onReload?: () => void
  /** Page thumbnail rail visibility (sidebar toggle in the left group). */
  thumbnailRailOpen?: boolean
  onToggleThumbnailRail?: () => void
  /** True = wheel turns pages; false = wheel scrolls the current page. */
  wheelPageTurnEnabled?: boolean
  onToggleWheelPageTurn?: () => void
  /** Whether AI sends go directly to the site instead of staging in the prompt. */
  autoSend: boolean
  onToggleAutoSend: () => void
}

/**
 * Sade alt araç çubuğu: sayfa gezinme + zoom + arama + pan + reload.
 *
 * Yeni ikili seçim menüsü (AI'ye Gönder / Taslağa Ekle) ile işlevi tekrar eden
 * AI gönderme ve alan/görsel seçme kontrolleri kaldırıldı. Bunlar artık seçim
 * akışı ve sağ tık menüsü üzerinden yapılır. İş mantığı silinmedi — yalnızca
 * gereksiz UI girişleri temizlendi; sağ tık menüsü ve bağımsız işlevler korunur.
 * Tam sayfa metin/görsel keşfedilebilirliği sağ tık menüsündedir.
 */
function PdfToolbar({
  pdfFile,
  panMode: isPanMode,
  onTogglePanMode,
  currentPage,
  totalPages,
  onPreviousPage,
  onNextPage,
  onJumpToPage,
  highlight,
  clearHighlights,
  matchCount = 0,
  activeMatchIndex,
  onNextMatch,
  onPreviousMatch,
  ZoomIn,
  ZoomOut,
  CurrentScale,
  onReload,
  thumbnailRailOpen: isThumbnailRailOpen = false,
  onToggleThumbnailRail,
  wheelPageTurnEnabled: isWheelPageTurnEnabled = true,
  onToggleWheelPageTurn,
  autoSend: isAutoSend,
  onToggleAutoSend
}: PdfToolbarProps) {
  const { t } = useTranslation()
  const documentId = pdfDocumentId(pdfFile)
  const {
    isOpen: isStoreSearchOpen,
    keyword: storeSearchKeyword,
    caseSensitive: isCaseSensitive,
    wholeWord: isWholeWord,
    ownerId: searchOwnerId
  } = usePdfSearchStore(
    useShallow((s) => ({
      isOpen: s.isOpen,
      keyword: s.keyword,
      caseSensitive: s.caseSensitive,
      wholeWord: s.wholeWord,
      ownerId: s.ownerId
    }))
  )
  const toggleCaseSensitive = usePdfSearchStore.getState().toggleCaseSensitive
  const toggleWholeWord = usePdfSearchStore.getState().toggleWholeWord
  const openSearch = usePdfSearchStore.getState().open
  const setSearchKeyword = usePdfSearchStore.getState().setKeyword
  const resetSearch = usePdfSearchStore.getState().reset
  const resetSearchForOwner = usePdfSearchStore.getState().resetOwner
  // A viewer only mirrors the shared query while it belongs to its document.
  // `null` means the bar was opened without a document yet.
  const canMirrorSearch = searchOwnerId === null || searchOwnerId === documentId
  const isSearchOpen = isStoreSearchOpen && canMirrorSearch
  const searchKeyword = canMirrorSearch ? storeSearchKeyword : ''
  const searchKeywordRef = useRef(searchKeyword)
  searchKeywordRef.current = searchKeyword
  const searchOptionsRef = useRef({ caseSensitive: isCaseSensitive, wholeWord: isWholeWord })
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const cancelPendingSearchHighlight = useCallback(() => {
    if (!searchDebounceRef.current) return
    clearTimeout(searchDebounceRef.current)
    searchDebounceRef.current = null
  }, [])
  const [isNarrowToolbar, setIsNarrowToolbar] = useState(false)
  const [isTightToolbar, setIsTightToolbar] = useState(false)
  const [hasInlineTools, setHasInlineTools] = useState(false)
  const [isCompactSearch, setIsCompactSearch] = useState(false)
  const isSearchOverlayOpen = isCompactSearch && isSearchOpen
  const [isSearchPending, setIsSearchPending] = useState(false)
  const [fallbackMatchIndex, setFallbackMatchIndex] = useState(0)
  const toolbarRef = useRef<HTMLDivElement>(null)
  const compactSearchTriggerRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const el = toolbarRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver((entries) => {
      const width = getResizeObserverInlineSize(entries)
      if (width > 0) {
        setIsNarrowToolbar(width < 420)
        setIsTightToolbar(width < 380)
        // Unmount the menu's body portal when its trigger becomes hidden.
        setHasInlineTools(width >= 680)
        // The translated tools and page controls occupy about 610px together.
        // Leave space for the search input and its match controls on focus.
        setIsCompactSearch(width < 900)
      }
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // The document identity is the same value the viewer uses for page edits:
  // path alone misses a reopened file whose stream/content changed.
  const documentIdRef = useRef(documentId)
  useEffect(() => {
    if (documentId === documentIdRef.current) return
    const previousDocumentId = documentIdRef.current
    documentIdRef.current = documentId
    cancelPendingSearchHighlight()
    setIsSearchPending(false)
    resetSearchForOwner(previousDocumentId)
    clearHighlights()
  }, [documentId, resetSearchForOwner, clearHighlights, cancelPendingSearchHighlight])

  useEffect(() => {
    mountedToolbarCount += 1
    return () => {
      cancelPendingSearchHighlight()
      mountedToolbarCount -= 1
      // Search is document-scoped state in a module store; without this close
      // a reopened viewer inherited the previous document's open search bar.
      // Wait for the last viewer: LeftPanel and FocusOverlay can overlap.
      if (mountedToolbarCount === 0) resetSearch()
    }
  }, [resetSearch, cancelPendingSearchHighlight])

  const scheduleHighlight = useCallback(
    (keyword: string) => {
      cancelPendingSearchHighlight()
      setIsSearchPending(true)
      searchDebounceRef.current = setTimeout(() => {
        searchDebounceRef.current = null
        setIsSearchPending(false)
        if (keyword.trim()) {
          highlight(keyword, { caseSensitive: isCaseSensitive, wholeWord: isWholeWord })
        } else {
          clearHighlights()
        }
      }, 300)
    },
    [isCaseSensitive, clearHighlights, highlight, isWholeWord, cancelPendingSearchHighlight]
  )

  const handleSearch = useCallback(() => {
    const keyword = searchKeywordRef.current
    cancelPendingSearchHighlight()
    setIsSearchPending(false)
    if (keyword.trim()) {
      highlight(keyword, { caseSensitive: isCaseSensitive, wholeWord: isWholeWord })
    }
  }, [isCaseSensitive, highlight, isWholeWord, cancelPendingSearchHighlight])

  // Toggling Aa / whole-word has to re-measure immediately; waiting for the
  // next keystroke made the button look broken.
  useEffect(() => {
    const previous = searchOptionsRef.current
    if (previous.caseSensitive === isCaseSensitive && previous.wholeWord === isWholeWord) return
    searchOptionsRef.current = { caseSensitive: isCaseSensitive, wholeWord: isWholeWord }
    const currentKeyword = searchKeywordRef.current
    if (!currentKeyword.trim()) return
    cancelPendingSearchHighlight()
    setIsSearchPending(false)
    highlight(currentKeyword, { caseSensitive: isCaseSensitive, wholeWord: isWholeWord })
  }, [isCaseSensitive, isWholeWord, highlight, cancelPendingSearchHighlight])

  const handleClearSearch = useCallback(() => {
    cancelPendingSearchHighlight()
    setIsSearchPending(false)
    resetSearchForOwner(documentId)
    clearHighlights()
  }, [resetSearchForOwner, documentId, clearHighlights, cancelPendingSearchHighlight])

  const closeCompactSearch = () => {
    handleClearSearch()
    requestAnimationFrame(() => compactSearchTriggerRef.current?.focus())
  }

  useEffect(() => {
    setFallbackMatchIndex(0)
  }, [documentId, isCaseSensitive, isWholeWord, searchKeyword])

  const resolvedActiveMatchIndex = activeMatchIndex ?? fallbackMatchIndex
  const resolvedOnNextMatch =
    onNextMatch ??
    (() =>
      setFallbackMatchIndex((previous) =>
        matchCount > 0 ? (Math.min(previous, matchCount - 1) + 1) % matchCount : 0
      ))
  const resolvedOnPreviousMatch =
    onPreviousMatch ??
    (() =>
      setFallbackMatchIndex((previous) =>
        matchCount > 0 ? (Math.min(previous, matchCount - 1) - 1 + matchCount) % matchCount : 0
      ))

  const handleOpenSearch = useCallback(() => openSearch(documentId), [openSearch, documentId])

  const handleKeywordChange = useCallback(
    (keyword: string) => {
      setSearchKeyword(keyword, documentId)
      // Emptying the field is an explicit clear, not an edit to debounce: the
      // highlights must disappear with the text (same as the panel's X).
      if (!keyword) {
        cancelPendingSearchHighlight()
        setIsSearchPending(false)
        clearHighlights()
        return
      }
      scheduleHighlight(keyword)
    },
    [clearHighlights, documentId, scheduleHighlight, setSearchKeyword, cancelPendingSearchHighlight]
  )

  return (
    <div
      ref={toolbarRef}

      // AI dock artık görüntüleme alanının üzerine binen yüzen bir kart; bu
      // satır onun altında kendi bandı olarak kalır. Yüzey yine de kendi daha
      // açık tonunu (`bg-surface`) korur: iki yüzey bitişik olduğunda bile tek
      // kart gibi okunmamalı, aralarında kalan hava ikisini ayırır. Araç çubuğunun
      // içindeki kontrollerin görünümü değişmemiştir.
      className="border-border/80 bg-surface @container relative flex h-11 w-full shrink-0 items-center justify-between gap-2 border-b px-2.5 select-none @min-[560px]:gap-3 @min-[560px]:px-3"
    >
      {/* Secondary controls yield first on narrow toolbars; page navigation,
          zoom and search stay reachable. Container queries follow the viewer
          width, not the app window, so the compact layout also applies when
          the reader sits in a narrow split pane. */}
      <div
        inert={isSearchOverlayOpen}
        className="relative flex min-w-0 shrink-0 items-center gap-1"
      >
        <Toolbar
          aria-label={t('pdf_toolbar_label')}
          className="flex min-w-0 items-center gap-0.5 @max-[680px]:hidden"
        >
          {onToggleThumbnailRail && (
            <WithTooltip label={t('pdf_thumbnails')}>
              <ToggleButton
                isIconOnly
                size="sm"
                variant={isThumbnailRailOpen ? 'default' : 'ghost'}
                isSelected={isThumbnailRailOpen}
                onChange={() => onToggleThumbnailRail()}
                aria-label={t('pdf_thumbnails')}
                className={PDF_TOOLBAR_TOGGLE_CLASS}
                data-testid="pdf-thumbnails-toggle"
              >
                <AppIcon icon={SidebarLeftIcon} size={14} />
              </ToggleButton>
            </WithTooltip>
          )}
          {onToggleWheelPageTurn && (
            <WithTooltip label={isWheelPageTurnEnabled ? t('pdf_page_mode') : t('pdf_flow_mode')}>
              <ToggleButton
                isIconOnly
                size="sm"
                variant="ghost"
                isSelected={isWheelPageTurnEnabled}
                onChange={() => onToggleWheelPageTurn()}
                aria-label={isWheelPageTurnEnabled ? t('pdf_page_mode') : t('pdf_flow_mode')}
                className={PDF_TOOLBAR_TOGGLE_CLASS}
                data-testid="pdf-wheel-mode-toggle"
              >
                {isWheelPageTurnEnabled ? (
                  <AppIcon icon={SquareIcon} size={14} />
                ) : (
                  <AppIcon icon={Layout01Icon} size={14} />
                )}
              </ToggleButton>
            </WithTooltip>
          )}
          <WithTooltip label={t('pdf_pan_mode')}>
            <ToggleButton
              isIconOnly
              size="sm"
              variant={isPanMode ? 'default' : 'ghost'}
              isSelected={isPanMode}
              onChange={() => onTogglePanMode()}
              aria-label={t('pdf_pan_mode')}
              className={PDF_TOOLBAR_TOGGLE_CLASS}
              data-testid="pan-mode-button"
            >
              <AppIcon icon={HandGripIcon} size={14} />
            </ToggleButton>
          </WithTooltip>
          {onReload && (
            <WithTooltip label={t('ctx_reload')}>
              <IconButton
                type="button"
                variant="ghost"
                size="compact"
                onClick={onReload}
                aria-label={t('ctx_reload')}
                className={cn(PDF_TOOLBAR_IDLE_CLASS, 'motion-normal transition-colors')}
                data-testid="pdf-toolbar-reload"
              >
                <AppIcon icon={RefreshIcon} size={14} />
              </IconButton>
            </WithTooltip>
          )}
        </Toolbar>

        {!isTightToolbar && (
          <AutoSendTogglePill autoSend={isAutoSend} onToggleAutoSend={onToggleAutoSend} />
        )}

        {/* Narrow viewers keep the secondary tools in a menu instead of
            dropping them: page navigation, zoom and search remain inline. */}
        {!hasInlineTools && (
          <PdfToolbarCompactMenu
            thumbnailRailOpen={isThumbnailRailOpen}
            onToggleThumbnailRail={onToggleThumbnailRail}
            wheelPageTurnEnabled={isWheelPageTurnEnabled}
            onToggleWheelPageTurn={onToggleWheelPageTurn}
            panMode={isPanMode}
            onTogglePanMode={onTogglePanMode}
            onReload={onReload}
            isNarrowToolbar={isNarrowToolbar}
            showAutoSend={isTightToolbar}
            autoSend={isAutoSend}
            onToggleAutoSend={onToggleAutoSend}
            ZoomIn={ZoomIn}
            ZoomOut={ZoomOut}
          />
        )}
      </div>

      <div className="relative flex min-w-0 flex-1 items-center justify-center">
        {isCompactSearch ? (
          !isSearchOpen && (
            <WithTooltip label={t('search')}>
              <IconButton
                ref={compactSearchTriggerRef}
                type="button"
                variant="ghost"
                size="compact"
                onClick={handleOpenSearch}
                aria-label={t('search')}
                data-testid="pdf-toolbar-search-open"
                className={cn(PDF_TOOLBAR_IDLE_CLASS, 'motion-normal transition-colors')}
              >
                <AppIcon icon={Search01Icon} size={14} />
              </IconButton>
            </WithTooltip>
          )
        ) : (
          <PdfSearchBar
            isOpen={isSearchOpen}
            onToggle={handleOpenSearch}
            keyword={searchKeyword}
            onKeywordChange={handleKeywordChange}
            onSearch={handleSearch}
            onClear={handleClearSearch}
            matchCount={matchCount}
            activeMatchIndex={resolvedActiveMatchIndex}
            onNextMatch={resolvedOnNextMatch}
            onPreviousMatch={resolvedOnPreviousMatch}
            isPending={isSearchPending}
            caseSensitive={isCaseSensitive}
            wholeWord={isWholeWord}
            onToggleCaseSensitive={toggleCaseSensitive}
            onToggleWholeWord={toggleWholeWord}
          />
        )}
      </div>

      {isSearchOverlayOpen && (
        <div className="bg-surface z-popover absolute inset-0 flex items-center gap-1.5 px-2">
          <div className="min-w-0 flex-1 [&>div]:max-w-none">
            <PdfSearchBar
              isOpen={isSearchOpen}
              onToggle={handleOpenSearch}
              hideClearButton
              keyword={searchKeyword}
              onKeywordChange={handleKeywordChange}
              onSearch={handleSearch}
              onClear={closeCompactSearch}
              matchCount={matchCount}
              activeMatchIndex={resolvedActiveMatchIndex}
              onNextMatch={resolvedOnNextMatch}
              onPreviousMatch={resolvedOnPreviousMatch}
              isPending={isSearchPending}
              caseSensitive={isCaseSensitive}
              wholeWord={isWholeWord}
              onToggleCaseSensitive={toggleCaseSensitive}
              onToggleWholeWord={toggleWholeWord}
            />
          </div>
          <IconButton
            type="button"
            variant="ghost"
            size="compact"
            onClick={closeCompactSearch}
            aria-label={t('close')}
            className={cn(PDF_TOOLBAR_IDLE_CLASS, 'motion-normal transition-colors')}
          >
            <AppIcon icon={Cancel01Icon} size={14} />
          </IconButton>
        </div>
      )}

      <div inert={isSearchOverlayOpen} className="flex shrink-0 items-center gap-1.5">
        <PdfPageNav
          currentPage={currentPage}
          totalPages={totalPages}
          documentId={documentId}
          onPreviousPage={onPreviousPage}
          onNextPage={onNextPage}
          onJumpToPage={onJumpToPage}
        />
        {isNarrowToolbar ? (
          <PdfZoomControls
            ZoomIn={ZoomIn}
            ZoomOut={ZoomOut}
            CurrentScale={CurrentScale}
            percentageOnly
          />
        ) : (
          <PdfZoomControls ZoomIn={ZoomIn} ZoomOut={ZoomOut} CurrentScale={CurrentScale} />
        )}
      </div>
    </div>
  )
}

export default memo(PdfToolbar)
