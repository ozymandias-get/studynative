import { cn } from '@shared/lib/uiUtils'
import { AppIcon } from '@ui/components/Icons'

import { SearchField, ToggleButton } from '@heroui/react'
import { AlertCircleIcon, Search01Icon } from '@hugeicons/core-free-icons'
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
  caseSensitive: isCaseSensitive = false,
  wholeWord: isWholeWord = false,
  onToggleCaseSensitive,
  onToggleWholeWord
}: PdfSearchBarProps) {
  const { t } = useTranslation()
  const matchCountId = `pdf-search-match-count-${useId().replaceAll(/[^a-zA-Z0-9_-]/g, '')}`

  const hasQuery = keyword.trim().length > 0
  const hasNoMatches = hasQuery && matchCount === 0
  // The renderer resets its count when the query empties, but the toolbar must
  // not depend on that timing: an empty field has no matches by definition, so
  // a stale parent value (document switch, one-frame lag after clear) can never
  // paint a number next to an empty query.
  const displayedMatchCount = hasQuery ? matchCount : 0
  const isComposingRef = useRef(false)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [isFocused, setIsFocused] = useState(false)
  const showInlineControls = isFocused || hasQuery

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
          if (value.trim()) onSearch()
        }}
        // A valid query with no matches is not an invalid field: keep the
        // count's danger tone instead of painting the input as a mistake.
        aria-label={t('search')}
        className="text-sn-12 min-w-0 flex-1"
      >
        <SearchField.Group
          className={cn(
            'motion-normal ease-standard h-8 w-full rounded-lg border pe-1.5 transition-[background-color,border-color]',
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
            aria-describedby={showInlineControls ? matchCountId : undefined}
            className="text-sn-12 placeholder:text-muted/80 min-w-0 px-2"
          />

          {showInlineControls && (
            <div className="flex shrink-0 items-center gap-0.5">
              {onToggleCaseSensitive && (
                <span title={t('search_match_case')} className="inline-flex shrink-0">
                  <ToggleButton
                    isSelected={isCaseSensitive}
                    onChange={() => onToggleCaseSensitive()}
                    variant="ghost"
                    size="sm"
                    aria-label={t('search_match_case')}
                    className="text-sn-10 inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded px-1 font-semibold"
                  >
                    Aa
                  </ToggleButton>
                </span>
              )}
              {onToggleWholeWord && (
                <span title={t('search_whole_word')} className="inline-flex shrink-0">
                  <ToggleButton
                    isSelected={isWholeWord}
                    onChange={() => onToggleWholeWord()}
                    variant="ghost"
                    size="sm"
                    aria-label={t('search_whole_word')}
                    className="text-sn-10 inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded px-1 font-semibold"
                  >
                    W
                  </ToggleButton>
                </span>
              )}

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
                {displayedMatchCount}
                {hasNoMatches && <span className="sr-only"> - {t('search_no_results')}</span>}
              </span>

              {keyword ? (
                <SearchField.ClearButton
                  aria-label={t('clear')}
                  className="text-muted hover:text-foreground"
                />
              ) : null}

              {hasQuery && (
                <button
                  type="button"
                  onClick={() => {
                    if (isComposingRef.current) return
                    if (keyword.trim()) onSearch()
                  }}
                  aria-label={t('search')}
                  className="text-muted hover:bg-surface-tertiary hover:text-foreground focus-visible:ring-focus inline-flex size-6 shrink-0 items-center justify-center rounded transition-colors focus-visible:ring-2 focus-visible:outline-none"
                >
                  <AppIcon icon={Search01Icon} size={12} />
                </button>
              )}
            </div>
          )}
        </SearchField.Group>
      </SearchField>
    </div>
  )
}

export default memo(PdfSearchBar)
