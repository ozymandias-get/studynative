import { cn } from '@shared/lib/uiUtils'
import { WithTooltip } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { SearchField, ToggleButton } from '@heroui/react'
import {
  AlertCircleIcon,
  ArrowDown01Icon,
  ArrowRight01Icon,
  ArrowUp01Icon
} from '@hugeicons/core-free-icons'
import { type KeyboardEvent, memo, useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

interface PdfSearchBarProps {
  isOpen: boolean
  onToggle: () => void
  keyword: string
  onKeywordChange: (keyword: string) => void
  onSearch: () => void
  onClear: () => void
  /** Matches painted by the renderer for the current query. */
  matchCount?: number
  /** Zero-based active match used by next/previous navigation. */
  activeMatchIndex?: number
  onNextMatch?: () => void
  onPreviousMatch?: () => void
  /** True during the highlight debounce window; suppresses the zero-result error. */
  isPending?: boolean
  /** `Aa`: match without folding case. */
  caseSensitive?: boolean
  /** Match only whole words. */
  wholeWord?: boolean
  onToggleCaseSensitive?: () => void
  onToggleWholeWord?: () => void
}

function PdfSearchBar({
  isOpen,
  onToggle,
  keyword,
  onKeywordChange,
  onSearch,
  onClear,
  matchCount = 0,
  activeMatchIndex,
  onNextMatch,
  onPreviousMatch,
  isPending = false,
  caseSensitive: isCaseSensitive = false,
  wholeWord: isWholeWord = false,
  onToggleCaseSensitive,
  onToggleWholeWord
}: PdfSearchBarProps) {
  const { t } = useTranslation()
  const matchCountId = `pdf-search-match-count-${useId().replaceAll(/[^a-zA-Z0-9_-]/g, '')}`

  const hasQuery = keyword.trim().length > 0
  const hasNoMatches = hasQuery && matchCount === 0 && !isPending
  // The renderer resets its count when the query empties, but the toolbar must
  // not depend on that timing: an empty field has no matches by definition, so
  // a stale parent value (document switch, one-frame lag after clear) can never
  // paint a number next to an empty query.
  const displayedMatchCount = hasQuery ? matchCount : 0
  const [internalActiveMatchIndex, setInternalActiveMatchIndex] = useState(0)
  const resolvedActiveMatchIndex = activeMatchIndex ?? internalActiveMatchIndex
  const safelyActiveMatchIndex =
    displayedMatchCount > 0
      ? Math.min(Math.max(resolvedActiveMatchIndex, 0), displayedMatchCount - 1)
      : 0
  const resolvedOnNextMatch =
    onNextMatch ??
    (() =>
      setInternalActiveMatchIndex((previous) =>
        displayedMatchCount > 0
          ? (Math.min(previous, displayedMatchCount - 1) + 1) % displayedMatchCount
          : 0
      ))
  const resolvedOnPreviousMatch =
    onPreviousMatch ??
    (() =>
      setInternalActiveMatchIndex((previous) =>
        displayedMatchCount > 0
          ? (Math.min(previous, displayedMatchCount - 1) - 1 + displayedMatchCount) %
            displayedMatchCount
          : 0
      ))
  const isComposingRef = useRef(false)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [isFocused, setIsFocused] = useState(false)
  const showInlineControls = isFocused || hasQuery

  useEffect(() => {
    setInternalActiveMatchIndex(0)
  }, [keyword, isCaseSensitive, isWholeWord])

  // Select any existing query whenever Ctrl+F / store.open() activates the bar.
  useEffect(() => {
    if (!isOpen) return
    const input = searchInputRef.current
    if (!input) return
    input.focus()
    input.select()
  }, [isOpen])

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      onClear()
      searchInputRef.current?.blur()
      return
    }
    if (event.key === 'Enter' && (isComposingRef.current || event.nativeEvent.isComposing)) {
      event.preventDefault()
      event.stopPropagation()
    }
  }

  return (
    <div ref={containerRef} className="flex w-full max-w-[360px] min-w-0 items-center">
      <SearchField
        fullWidth
        value={keyword}
        onChange={onKeywordChange}
        onBlur={(event) => {
          if (!containerRef.current?.contains(event.relatedTarget as Node | null)) {
            setIsFocused(false)
          }
        }}
        onSubmit={(value) => {
          if (isComposingRef.current) return
          if (value.trim()) {
            onSearch()
            resolvedOnNextMatch()
          }
        }}
        // A valid query with no matches is not an invalid field: keep the
        // count's danger tone instead of painting the input as a mistake.
        aria-label={t('search')}
        className="text-sn-12 min-w-0 flex-1"
      >
        <SearchField.Group
          className={cn(
            'focus-within:ring-focus motion-normal ease-standard h-8 w-full rounded-lg border pe-1.5 transition-[background-color,border-color] focus-within:ring-2',
            showInlineControls
              ? 'border-border-secondary bg-surface-secondary'
              : 'border-border/80 bg-background/60 hover:border-border-secondary hover:bg-surface-secondary'
          )}
        >
          <SearchField.SearchIcon className="text-muted ms-2.5 size-3.5 shrink-0" />
          <SearchField.Input
            ref={searchInputRef}
            onFocus={() => {
              setIsFocused(true)
              if (!isOpen) onToggle()
            }}
            onKeyDown={handleKeyDown}
            onCompositionStart={() => {
              isComposingRef.current = true
            }}
            onCompositionEnd={() => {
              isComposingRef.current = false
            }}
            placeholder={t('search_placeholder')}
            aria-describedby={hasQuery ? matchCountId : undefined}
            className="text-sn-12 placeholder:text-muted/80 min-w-0 px-2"
          />

          {showInlineControls && (
            <div className="flex shrink-0 items-center gap-0.5">
              {onToggleCaseSensitive && (
                <WithTooltip label={t('search_match_case')}>
                  <ToggleButton
                    isSelected={isCaseSensitive}
                    onChange={() => onToggleCaseSensitive()}
                    variant="ghost"
                    size="sm"
                    aria-label={t('search_match_case')}
                    className="text-sn-10 text-muted hover:bg-surface-secondary hover:text-foreground data-[selected=true]:bg-surface-tertiary data-[selected=true]:text-foreground inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded px-1 font-semibold transition-colors @max-[480px]:hidden"
                  >
                    Aa
                  </ToggleButton>
                </WithTooltip>
              )}
              {onToggleWholeWord && (
                <WithTooltip label={t('search_whole_word')}>
                  <ToggleButton
                    isSelected={isWholeWord}
                    onChange={() => onToggleWholeWord()}
                    variant="ghost"
                    size="sm"
                    aria-label={t('search_whole_word')}
                    className="text-sn-10 text-muted hover:bg-surface-secondary hover:text-foreground data-[selected=true]:bg-surface-tertiary data-[selected=true]:text-foreground inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded px-1 font-semibold transition-colors @max-[480px]:hidden"
                  >
                    W
                  </ToggleButton>
                </WithTooltip>
              )}

              {hasQuery && (
                <span
                  id={matchCountId}
                  data-testid="pdf-search-match-count"
                  aria-live="polite"
                  className={cn(
                    'text-sn-10 inline-flex h-5 shrink-0 items-center gap-0.5 px-1 font-mono tabular-nums',
                    hasNoMatches
                      ? 'border-danger/30 bg-danger/10 text-danger rounded-full border font-semibold'
                      : 'text-muted'
                  )}
                >
                  {hasNoMatches && (
                    <AppIcon icon={AlertCircleIcon} size={11} className="shrink-0" aria-hidden />
                  )}
                  {displayedMatchCount > 0
                    ? `${safelyActiveMatchIndex + 1} / ${displayedMatchCount}`
                    : displayedMatchCount}
                  {hasNoMatches && <span className="sr-only"> - {t('search_no_results')}</span>}
                </span>
              )}

              {hasQuery && (
                <>
                  <WithTooltip label={t('search_previous_match')}>
                    <button
                      type="button"
                      onClick={() => resolvedOnPreviousMatch()}
                      disabled={displayedMatchCount === 0 || isPending}
                      aria-label={t('search_previous_match')}
                      className="text-muted hover:bg-surface-tertiary hover:text-foreground focus-visible:ring-focus inline-flex size-6 shrink-0 items-center justify-center rounded transition-colors focus-visible:ring-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-30"
                    >
                      <AppIcon icon={ArrowUp01Icon} size={12} />
                    </button>
                  </WithTooltip>
                  <WithTooltip label={t('search_next_match')}>
                    <button
                      type="button"
                      onClick={() => resolvedOnNextMatch()}
                      disabled={displayedMatchCount === 0 || isPending}
                      aria-label={t('search_next_match')}
                      className="text-muted hover:bg-surface-tertiary hover:text-foreground focus-visible:ring-focus inline-flex size-6 shrink-0 items-center justify-center rounded transition-colors focus-visible:ring-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-30"
                    >
                      <AppIcon icon={ArrowDown01Icon} size={12} />
                    </button>
                  </WithTooltip>
                </>
              )}

              {keyword ? (
                <SearchField.ClearButton
                  aria-label={t('clear')}
                  className="text-muted hover:text-foreground"
                />
              ) : null}

              {hasQuery && (
                <WithTooltip label={t('search')}>
                  <button
                    type="button"
                    onClick={() => {
                      if (isComposingRef.current) return
                      if (keyword.trim()) {
                        onSearch()
                        resolvedOnNextMatch()
                      }
                    }}
                    aria-label={t('search')}
                    className="text-muted hover:bg-surface-tertiary hover:text-foreground focus-visible:ring-focus inline-flex size-6 shrink-0 items-center justify-center rounded transition-colors focus-visible:ring-2 focus-visible:outline-none @max-[440px]:hidden"
                  >
                    <AppIcon icon={ArrowRight01Icon} size={12} />
                  </button>
                </WithTooltip>
              )}
            </div>
          )}
        </SearchField.Group>
      </SearchField>
    </div>
  )
}

export default memo(PdfSearchBar)
