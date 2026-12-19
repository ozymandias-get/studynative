import { SearchField } from '@heroui/react'
import { memo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

interface AiHomeHeroProps {
  /** Compact Chrome session signal rendered beside the title. */
  chromeStatus?: ReactNode
  onSearchChange?: (value: string) => void
  searchQuery?: string
}

/**
 * Compact AI Home header.
 *
 * The previous hero repeated the open-tab list that the tab strip already owns,
 * counted them, and paid for a blurred gradient behind all of it. Platform
 * access is the home page's job, so only the title, the Chrome session signal
 * and the search field remain.
 */
const AiHomeHero = memo(function AiHomeHero({
  chromeStatus,
  onSearchChange,
  searchQuery = ''
}: AiHomeHeroProps) {
  const { t } = useTranslation()

  return (
    <section className="flex flex-col gap-3">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h1 className="text-foreground text-sn-16 tracking-sn-tight font-semibold">
          {t('ai_home.platforms_title')}
        </h1>
        {chromeStatus}
      </div>

      {onSearchChange && (
        <SearchField
          fullWidth
          value={searchQuery}
          onChange={onSearchChange}
          onClear={() => onSearchChange('')}
          aria-label={t('ai_home.search_placeholder')}
        >
          <SearchField.Group className="border-border/80 bg-surface hover:border-border-secondary focus-within:border-border-tertiary focus-within:ring-focus h-8 w-full rounded-lg border pe-1.5 transition-colors focus-within:ring-2">
            <SearchField.SearchIcon className="text-muted ms-2.5 size-3.5 shrink-0" />
            <SearchField.Input
              placeholder={t('ai_home.search_placeholder')}
              className="text-sn-12 text-foreground placeholder:text-muted/80 h-8 min-w-0 px-2"
            />
            {searchQuery && (
              <SearchField.ClearButton
                aria-label={t('ai_home.search_clear')}
                className="text-muted hover:text-foreground me-1 shrink-0"
              />
            )}
          </SearchField.Group>
        </SearchField>
      )}
    </section>
  )
})

export default AiHomeHero
