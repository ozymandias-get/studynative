import { Button, IconButton, WithTooltip } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { ListBox, SearchField, Select } from '@heroui/react'
import { ArrowUpDownIcon, Clock01Icon, Search01Icon } from '@hugeicons/core-free-icons'
import type { TFunction } from 'i18next'
import { memo, useCallback } from 'react'

import type { SortMode } from './types'

interface PdfRecentControlsProps {
  t: TFunction
  recentCount: number
  shouldShowAdvancedControls: boolean
  searchQuery: string
  sortMode: SortMode
  isMobileSearchOpen: boolean
  canClear: boolean
  onSearchQueryChange: (searchQuery: string) => void
  onSortModeChange: (sortValue: SortMode) => void
  onToggleMobileSearch: () => void
  onClearAll: () => void
}

function PdfRecentControls({
  t,
  recentCount,
  shouldShowAdvancedControls,
  searchQuery,
  sortMode,
  isMobileSearchOpen,
  canClear,
  onSearchQueryChange,
  onSortModeChange,
  onToggleMobileSearch,
  onClearAll
}: PdfRecentControlsProps) {
  const handleSortChange = useCallback(
    (sortValue: string) => onSortModeChange(sortValue as SortMode),
    [onSortModeChange]
  )
  const handleToggleMobileSearch = useCallback(() => {
    if (isMobileSearchOpen && searchQuery.trim().length > 0) onSearchQueryChange('')
    onToggleMobileSearch()
  }, [isMobileSearchOpen, onSearchQueryChange, onToggleMobileSearch, searchQuery])
  const hasActiveSearch = searchQuery.trim().length > 0

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="border-border/80 bg-default/70 text-muted flex size-7 shrink-0 items-center justify-center rounded-lg border">
            <AppIcon icon={Clock01Icon} size={14} />
          </span>
          <h3 className="text-sn-13 text-foreground truncate font-semibold">
            {t('resume_reading')}
          </h3>
          {recentCount > 0 && (
            <span
              className="text-sn-11 border-border/80 bg-default/70 text-muted inline-flex h-5 min-w-5 items-center justify-center rounded-full border px-1.5 font-medium tabular-nums"
              aria-label={t('recent_count_aria', { count: recentCount })}
            >
              {recentCount}
            </span>
          )}
        </div>
        {recentCount > 0 && canClear && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={onClearAll}
            className="text-sn-11 text-muted hover:text-danger hover:bg-danger/10 focus-visible:ring-focus h-auto rounded-md px-2 py-1 font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none"
            aria-label={t('clear_recent')}
          >
            {t('clear_recent')}
          </Button>
        )}
      </div>

      {shouldShowAdvancedControls && recentCount > 0 && (
        /* The 440px query must describe the control row, not the whole
           placeholder: in the two-column history layout this row can be much
           narrower than its container. */
        <div className="@container flex flex-wrap items-center gap-2">
          <WithTooltip label={t('search_recent')}>
            <IconButton
              type="button"
              variant="outline"
              size="compact"
              onClick={handleToggleMobileSearch}
              aria-pressed={isMobileSearchOpen}
              className={`relative @min-[440px]:hidden ${
                isMobileSearchOpen || hasActiveSearch
                  ? 'bg-surface-secondary border-border-secondary text-foreground'
                  : 'text-muted'
              }`}
              aria-label={t('search_recent')}
            >
              <AppIcon icon={Search01Icon} size={14} />
              {hasActiveSearch && (
                <span
                  aria-hidden
                  data-search-active=""
                  className="bg-accent absolute end-1 top-1 size-1.5 rounded-full"
                />
              )}
            </IconButton>
          </WithTooltip>

          <div
            className={`${isMobileSearchOpen ? 'flex' : 'hidden'} text-sn-12 min-w-0 flex-1 @max-[440px]:order-last @max-[440px]:basis-full @min-[440px]:flex`}
          >
            <SearchField
              fullWidth
              value={searchQuery}
              onChange={onSearchQueryChange}
              onClear={() => onSearchQueryChange('')}
              aria-label={t('search_recent')}
            >
              <SearchField.Group className="border-border/80 bg-surface hover:border-border-secondary focus-within:border-border-tertiary focus-within:ring-focus h-8 w-full rounded-lg border transition-colors focus-within:ring-2">
                <SearchField.SearchIcon className="text-muted ms-2.5 size-3.5" />
                <SearchField.Input
                  placeholder={t('search_recent_placeholder')}
                  className="text-sn-12 min-w-0 px-1.5"
                />
                {searchQuery && (
                  <SearchField.ClearButton
                    aria-label={t('clear')}
                    className="text-muted hover:text-foreground me-1"
                  />
                )}
              </SearchField.Group>
            </SearchField>
          </div>

          <Select
            selectedKey={sortMode}
            onSelectionChange={(key) => handleSortChange(String(key))}
            aria-label={t('sort_recent_list')}
          >
            <Select.Trigger className="border-border/80 bg-surface hover:border-border-secondary hover:bg-surface-secondary text-foreground text-sn-12 h-8 min-h-8 shrink-0 items-center gap-1.5 rounded-lg border py-0 ps-2.5 transition-colors [&_svg]:size-3.5">
              <AppIcon
                icon={ArrowUpDownIcon}
                size={14}
                className="text-muted pointer-events-none shrink-0"
              />
              <Select.Value />
              <Select.Indicator />
            </Select.Trigger>
            <Select.Popover
              data-escape-owned=""
              placement="bottom start"
              offset={4}
              className="min-w-[9rem]"
            >
              <ListBox>
                <ListBox.Item id="recent" textValue={t('sort_recent')}>
                  {t('sort_recent')}
                  <ListBox.ItemIndicator />
                </ListBox.Item>
                <ListBox.Item id="name" textValue={t('sort_name')}>
                  {t('sort_name')}
                  <ListBox.ItemIndicator />
                </ListBox.Item>
              </ListBox>
            </Select.Popover>
          </Select>
        </div>
      )}
    </>
  )
}

export default memo(PdfRecentControls)
