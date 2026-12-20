import type { AiPlatform } from '@shared-core/types'

import {
  Button,
  EmptyState,
  IconButton,
  SettingsRowIcon,
  WithTooltip
} from '@shared/ui/components/primitives'
import { AppIcon, GlobeIcon, GridIcon } from '@ui/components/Icons'

import { SearchField } from '@heroui/react'
import {
  ArrowDown01Icon,
  Cancel01Icon,
  Globe02Icon,
  SparklesIcon,
  StarIcon
} from '@hugeicons/core-free-icons'
import { memo, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { getAiPlatformIcon, getAiPlatformLabel } from '../shared/aiPlatformPresentation'
import AiModelRow from './AiModelRow'

interface AiModelListProps {
  modelsList: string[]
  enabledModels: string[]
  favoriteModels?: string[]
  toggleFavoriteModel?: (key: string) => void
  aiSites: Record<string, AiPlatform>
  toggleModel: (key: string) => void
  minEnabledModels: number
  t: (key: string) => string
  expandedPlatformId?: string | null
  exitingPlatformIds?: string[]
  onToggleExpanded?: (key: string) => void
  onCloseAnimationEnd?: (key: string) => void
  renderDetails?: (key: string) => ReactNode
}

interface LatestHandlers {
  aiSites: Record<string, AiPlatform>
  toggleModel: (key: string) => void
  toggleFavoriteModel?: (key: string) => void
  t: (key: string) => string
}

type FilterMode = 'all' | 'active' | 'favorites'

const SECTION_HEADER_CLASS = 'flex items-center gap-2 px-0.5'
const SECTION_ICON_CLASS =
  'border-border/80 bg-surface text-muted flex size-6 items-center justify-center rounded-md border'
const SECTION_TITLE_CLASS = 'text-sn-12 text-foreground font-semibold'
const SECTION_COUNT_CLASS =
  'text-sn-11 border-border/80 bg-surface text-muted rounded-full border px-2 py-0.5 font-medium tabular-nums'

const AiModelList = memo(function AiModelList({
  modelsList,
  enabledModels,
  favoriteModels = [],
  toggleFavoriteModel,
  aiSites,
  toggleModel,
  minEnabledModels,
  t,
  expandedPlatformId,
  exitingPlatformIds = [],
  onToggleExpanded,
  onCloseAnimationEnd,
  renderDetails
}: AiModelListProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [filterMode, setFilterMode] = useState<FilterMode>('all')
  const [showInactive, setShowInactive] = useState(false)
  const detailsSectionRef = useRef<HTMLElement | null>(null)
  const previousExpandedPlatformRef = useRef<string | null>(null)

  const latest = useRef<LatestHandlers>({
    aiSites,
    toggleModel,
    toggleFavoriteModel,
    t
  })
  latest.current = {
    aiSites,
    toggleModel,
    toggleFavoriteModel,
    t
  }

  const enabledSet = useMemo(() => new Set(enabledModels), [enabledModels])
  const favoriteSet = useMemo(() => new Set(favoriteModels), [favoriteModels])
  const modelIdSet = useMemo(() => new Set(modelsList), [modelsList])
  const enabledModelCount = useMemo(
    () => enabledModels.filter((id) => modelIdSet.has(id)).length,
    [enabledModels, modelIdSet]
  )

  useEffect(() => {
    if (!onCloseAnimationEnd || exitingPlatformIds.length === 0) return
    for (const id of exitingPlatformIds) {
      onCloseAnimationEnd(id)
    }
  }, [exitingPlatformIds, onCloseAnimationEnd])

  useEffect(() => {
    if (filterMode === 'favorites' && favoriteModels.length === 0) {
      setFilterMode('all')
    }
  }, [filterMode, favoriteModels.length])

  useEffect(() => {
    const previous = previousExpandedPlatformRef.current
    previousExpandedPlatformRef.current = expandedPlatformId ?? null
    if (!expandedPlatformId || previous === expandedPlatformId) return
    const node = detailsSectionRef.current
    if (!node) return
    const shouldReduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    node.scrollIntoView?.({
      behavior: shouldReduceMotion ? 'auto' : 'smooth',
      block: 'nearest'
    })
    node.focus({ preventScroll: true })
  }, [expandedPlatformId])

  const trimmedQuery = searchQuery.trim().toLowerCase()
  const isSearchingOrFiltering = trimmedQuery.length > 0 || filterMode !== 'all'

  const filteredModelsList = useMemo(() => {
    return modelsList.filter((key) => {
      if (filterMode === 'active' && !enabledSet.has(key)) return false
      if (filterMode === 'favorites' && !favoriteSet.has(key)) return false
      if (!trimmedQuery) return true
      const site = aiSites[key]
      if (!site) return key.toLowerCase().includes(trimmedQuery)
      const name = (site.name || '').toLowerCase()
      const displayName = (site.displayName || '').toLowerCase()
      const url = (site.url || '').toLowerCase()
      return (
        key.toLowerCase().includes(trimmedQuery) ||
        name.includes(trimmedQuery) ||
        displayName.includes(trimmedQuery) ||
        url.includes(trimmedQuery)
      )
    })
  }, [modelsList, aiSites, trimmedQuery, filterMode, enabledSet, favoriteSet])

  const { favoriteIds, activeIds, inactiveIds } = useMemo(() => {
    const favorites: string[] = []
    const active: string[] = []
    const inactive: string[] = []

    for (const id of modelsList) {
      if (favoriteSet.has(id)) {
        favorites.push(id)
      } else if (enabledSet.has(id)) {
        active.push(id)
      } else {
        inactive.push(id)
      }
    }

    return { favoriteIds: favorites, activeIds: active, inactiveIds: inactive }
  }, [modelsList, favoriteSet, enabledSet])

  const handleToggle = useCallback((key: string) => {
    latest.current.toggleModel(key)
  }, [])

  const handleToggleFavorite = useCallback((key: string) => {
    latest.current.toggleFavoriteModel?.(key)
  }, [])

  const renderCard = useCallback(
    (key: string) => {
      const site = aiSites[key]
      if (!site) return null
      const isEnabled = enabledSet.has(key)
      const isLastModel = isEnabled && enabledModelCount <= minEnabledModels

      return (
        <AiModelRow
          key={key}
          modelKey={key}
          site={site}
          isEnabled={isEnabled}
          isLastModel={isLastModel}
          isFavorite={favoriteSet.has(key)}
          canFavorite={Boolean(toggleFavoriteModel)}
          searchQuery={searchQuery}
          t={t}
          onToggle={handleToggle}
          onToggleFavorite={handleToggleFavorite}
          isExpanded={expandedPlatformId === key}
          onToggleExpanded={onToggleExpanded}
        />
      )
    },
    [
      aiSites,
      enabledSet,
      enabledModelCount,
      minEnabledModels,
      favoriteSet,
      toggleFavoriteModel,
      searchQuery,
      t,
      handleToggle,
      handleToggleFavorite,
      expandedPlatformId,
      onToggleExpanded
    ]
  )

  if (modelsList.length === 0) {
    return (
      <EmptyState
        bare
        icon={GlobeIcon}
        title={t('ai_home.empty_models_title')}
        description={t('ai_home.empty_models_description')}
        size="sm"
      />
    )
  }

  const expandedSite = expandedPlatformId ? aiSites[expandedPlatformId] : null
  const expandedDetails =
    expandedPlatformId && expandedSite && renderDetails ? renderDetails(expandedPlatformId) : null
  const expandedLabel =
    expandedPlatformId && expandedSite
      ? getAiPlatformLabel(expandedSite, expandedPlatformId, t)
      : ''

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <SearchField
          fullWidth
          value={searchQuery}
          onChange={setSearchQuery}
          onClear={() => setSearchQuery('')}
          aria-label={t('search_ai_placeholder')}
          className="text-sn-12 flex-1"
        >
          <SearchField.Group className="border-border/80 bg-surface focus-within:border-border-secondary h-10 w-full rounded-xl border shadow-none transition-colors">
            <SearchField.SearchIcon className="text-muted ms-3 size-4" />
            <SearchField.Input
              placeholder={t('search_ai_placeholder')}
              className="text-sn-13 min-w-0 px-2.5"
            />
            {searchQuery && (
              <SearchField.ClearButton
                aria-label={t('clear_search')}
                className="text-muted hover:text-foreground me-1"
              />
            )}
          </SearchField.Group>
        </SearchField>

        <div
          role="group"
          aria-label={t('ai_platforms_title')}
          className="border-border/80 bg-surface flex shrink-0 items-center gap-1 rounded-xl border p-1"
        >
          <WithTooltip label={`${t('ai_home.all_platforms_title')} (${modelsList.length})`}>
            <button
              type="button"
              aria-pressed={filterMode === 'all'}
              aria-label={`${t('ai_home.all_platforms_title')} (${modelsList.length})`}
              onClick={() => setFilterMode('all')}
              className={`text-sn-11 focus-visible:ring-focus inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none ${
                filterMode === 'all'
                  ? 'bg-surface-secondary text-foreground'
                  : 'text-muted hover:text-foreground'
              }`}
            >
              <span>{t('ai_home.filter_all')}</span>
              <span className="tabular-nums">{modelsList.length}</span>
            </button>
          </WithTooltip>
          <WithTooltip label={`${t('active_platforms')} (${enabledModelCount})`}>
            <button
              type="button"
              aria-pressed={filterMode === 'active'}
              aria-label={`${t('active_platforms')} (${enabledModelCount})`}
              onClick={() => setFilterMode('active')}
              className={`text-sn-11 focus-visible:ring-focus inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none ${
                filterMode === 'active'
                  ? 'bg-surface-secondary text-foreground'
                  : 'text-muted hover:text-foreground'
              }`}
            >
              <span aria-hidden className="bg-success size-1.5 rounded-full" />
              <span>{t('ai_home.filter_active')}</span>
              <span className="tabular-nums">{enabledModelCount}</span>
            </button>
          </WithTooltip>
          {favoriteModels.length > 0 && (
            <WithTooltip label={`${t('ai_home.favorites_title')} (${favoriteModels.length})`}>
              <button
                type="button"
                aria-pressed={filterMode === 'favorites'}
                aria-label={`${t('ai_home.favorites_title')} (${favoriteModels.length})`}
                onClick={() => setFilterMode('favorites')}
                className={`text-sn-11 focus-visible:ring-focus inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 font-medium transition-colors focus-visible:ring-2 focus-visible:outline-none ${
                  filterMode === 'favorites'
                    ? 'bg-surface-secondary text-foreground'
                    : 'text-muted hover:text-foreground'
                }`}
              >
                <AppIcon icon={StarIcon} size={12} className="text-warning fill-current" />
                <span>{t('ai_home.filter_favorites')}</span>
                <span className="tabular-nums">{favoriteModels.length}</span>
              </button>
            </WithTooltip>
          )}
        </div>
      </div>

      {expandedPlatformId && expandedSite && expandedDetails && (
        <section
          ref={detailsSectionRef}
          id={`ai-platform-details-${expandedPlatformId}`}
          tabIndex={-1}
          aria-label={expandedLabel}
          className="border-border-secondary bg-surface animate-surface-in focus-visible:ring-focus flex flex-col gap-3.5 rounded-2xl border p-4 focus-visible:ring-2 focus-visible:outline-none"
        >
          <div className="border-border/60 flex items-center justify-between gap-3 border-b pb-3">
            <div className="flex min-w-0 items-center gap-3">
              <SettingsRowIcon className="size-9 rounded-xl">
                {getAiPlatformIcon(
                  expandedSite,
                  expandedPlatformId,
                  <GridIcon className="h-5 w-5" />
                )}
              </SettingsRowIcon>
              <div className="min-w-0">
                <h3 className="text-sn-14 text-foreground truncate font-semibold">
                  {expandedLabel}
                </h3>
                {expandedSite.url && (
                  <WithTooltip label={expandedSite.url}>
                    <p dir="ltr" className="text-sn-11 text-muted truncate">
                      {expandedSite.url}
                    </p>
                  </WithTooltip>
                )}
              </div>
            </div>
            {onToggleExpanded && (
              <WithTooltip label={`${t('ai_platform_collapse')} — ${expandedLabel}`}>
                <IconButton
                  type="button"
                  size="compact"
                  variant="ghost"
                  aria-label={`${t('ai_platform_collapse')} — ${expandedLabel}`}
                  onClick={() => onToggleExpanded(expandedPlatformId)}
                  className="text-muted hover:bg-surface-secondary hover:text-foreground rounded-lg"
                >
                  <AppIcon icon={Cancel01Icon} size={16} />
                </IconButton>
              </WithTooltip>
            )}
          </div>

          {expandedDetails}
        </section>
      )}

      {isSearchingOrFiltering ? (
        filteredModelsList.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-6 text-center">
            <p role="status" className="text-muted text-sn-12">
              {t('ai_catalog_no_results')}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setSearchQuery('')
                setFilterMode('all')
              }}
              className="focus-visible:ring-focus rounded-lg focus-visible:ring-2 focus-visible:outline-none"
            >
              <span className="text-sn-11 font-semibold">{t('ai_home.clear_filters')}</span>
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {filteredModelsList.map((key) => renderCard(key))}
          </div>
        )
      ) : (
        <div className="flex flex-col gap-5">
          {favoriteIds.length > 0 && (
            <section className="flex flex-col gap-2.5">
              <div className={SECTION_HEADER_CLASS}>
                <span className={SECTION_ICON_CLASS}>
                  <AppIcon icon={StarIcon} size={14} className="text-warning" />
                </span>
                <h3 className={SECTION_TITLE_CLASS}>{t('ai_home.favorites_title')}</h3>
                <span className={SECTION_COUNT_CLASS}>{favoriteIds.length}</span>
              </div>
              <div className="flex flex-col gap-2">{favoriteIds.map((key) => renderCard(key))}</div>
            </section>
          )}

          {activeIds.length > 0 && (
            <section className="flex flex-col gap-2.5">
              <div className={SECTION_HEADER_CLASS}>
                <span className={SECTION_ICON_CLASS}>
                  <AppIcon icon={SparklesIcon} size={14} />
                </span>
                <h3 className={SECTION_TITLE_CLASS}>{t('active_platforms')}</h3>
                <span className={SECTION_COUNT_CLASS}>{activeIds.length}</span>
              </div>
              <div className="flex flex-col gap-2">{activeIds.map((key) => renderCard(key))}</div>
            </section>
          )}

          {inactiveIds.length > 0 && (
            <section className="flex flex-col gap-3">
              {!showInactive ? (
                <div className="flex justify-center pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setShowInactive(true)}
                    className="border-border/80 bg-surface hover:border-border-secondary hover:bg-surface-secondary gap-2 rounded-full px-4"
                  >
                    <AppIcon icon={ArrowDown01Icon} size={14} />
                    <span className="text-sn-12">
                      {t('ai_home.show_all_platforms')} ({inactiveIds.length})
                    </span>
                  </Button>
                </div>
              ) : (
                <>
                  <div className={SECTION_HEADER_CLASS}>
                    <span className={SECTION_ICON_CLASS}>
                      <AppIcon icon={Globe02Icon} size={14} />
                    </span>
                    <h3 className={SECTION_TITLE_CLASS}>{t('model_inactive')}</h3>
                    <span className={SECTION_COUNT_CLASS}>{inactiveIds.length}</span>
                  </div>
                  <div className="flex flex-col gap-2">
                    {inactiveIds.map((key) => renderCard(key))}
                  </div>
                  <div className="flex justify-center">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setShowInactive(false)}
                      className="border-border/80 bg-surface hover:border-border-secondary hover:bg-surface-secondary focus-visible:ring-focus gap-2 rounded-full px-4 focus-visible:ring-2 focus-visible:outline-none"
                    >
                      <AppIcon icon={ArrowDown01Icon} size={14} className="rotate-180" />
                      <span className="text-sn-12">{t('ai_home.hide_inactive_platforms')}</span>
                    </Button>
                  </div>
                </>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  )
})

export default AiModelList
