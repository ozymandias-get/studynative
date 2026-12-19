import { useToastActions } from '@app/providers'
import { TOAST_DURATION } from '@shared/constants/appConstants'
import { STORAGE_KEYS } from '@shared/constants/storageKeys'
import { Button, EmptyState } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { Accordion } from '@heroui/react'
import {
  ArrowDown01Icon,
  ArrowUp01Icon,
  Clock04Icon,
  PinIcon,
  Search01Icon,
  SparklesIcon,
  StarIcon
} from '@hugeicons/core-free-icons'
import {
  type ComponentProps,
  type Key,
  memo,
  type ReactNode,
  useCallback,
  useMemo,
  useRef,
  useState
} from 'react'
import { useTranslation } from 'react-i18next'

import { useAiHomeState } from '../hooks/useAiHomeState'
import { usePinnedAiProjects } from '../hooks/usePinnedAiProjects'
import { useRecentAiWork } from '../hooks/useRecentAiWork'
import AiHomeCardGrid from './home/AiHomeCards'
import AiHomeChromeStatus from './home/AiHomeChromeStatus'
import AiHomeHero from './home/AiHomeHero'
import AiHomePinnedProjects from './home/AiHomePinnedProjects'
import AiHomeRecentWork from './home/AiHomeRecentWork'
import AiHomeSection from './home/AiHomeSection'
import {
  HOME_SECTION_CLASS,
  HOME_SECTION_COUNT_CLASS,
  HOME_SECTION_HEADER_CLASS,
  HOME_SECTION_ICON_CLASS,
  HOME_SECTION_TITLE_CLASS
} from './home/homeSectionStyles'

/** Stable icon refs — hoisted outside the component so that `memo` on
 *  `AiHomeSection` actually works (inline JSX creates a new element on
 *  every render of the parent, breaking shallow comparison). */
const FAVORITES_SECTION_ICON = <AppIcon icon={StarIcon} size={16} className="text-warning" />
const OTHER_SECTION_ICON = <AppIcon icon={SparklesIcon} size={16} />
const RECENT_SECTION_ICON = <AppIcon icon={Clock04Icon} size={16} />
const PINNED_SECTION_ICON = <AppIcon icon={PinIcon} size={16} />

/** Projects and history stay collapsed by default until the user expands them. */
const VALID_ACCORDION_SECTIONS = new Set(['pinned', 'recent'])

function readExpandedSections(): string[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.AI_HOME_EXPANDED_SECTIONS)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item): item is string => typeof item === 'string' && VALID_ACCORDION_SECTIONS.has(item)
    )
  } catch {
    return []
  }
}

function writeExpandedSections(keys: string[]) {
  try {
    window.localStorage.setItem(STORAGE_KEYS.AI_HOME_EXPANDED_SECTIONS, JSON.stringify(keys))
  } catch {
    // Ignore storage quota or private-mode failures.
  }
}

function resolveSearchLocale(language: string | undefined): string {
  if (!language) return 'en-US'
  if (language === 'tr') return 'tr-TR'
  if (language === 'en') return 'en-US'
  return language
}

const SearchEmptyIcon = ({ className }: { className?: string }) => (
  <AppIcon icon={Search01Icon} size={16} className={className} />
)

interface AiHomePageProps {
  onOpenModel: (modelId: string) => void
  onOpenRecent?: (modelId: string, url: string) => void
  onOpenPinned?: (modelId: string, url: string) => void
  onOpenSettings?: (tab?: string) => void
}

type AiHomeCardGridProps = ComponentProps<typeof AiHomeCardGrid>
/** Grid props every section shares; only the drag owner and ids differ. */
type SharedCardGridProps = Omit<AiHomeCardGridProps, 'dragState' | 'ids'>

function HomeSectionHeader({
  icon,
  title,
  count
}: {
  icon: ReactNode
  title: string
  count: number
}) {
  return (
    <div className={HOME_SECTION_HEADER_CLASS}>
      <span className={HOME_SECTION_ICON_CLASS}>{icon}</span>
      <h2 className={HOME_SECTION_TITLE_CLASS}>{title}</h2>
      <span className={HOME_SECTION_COUNT_CLASS}>{count}</span>
    </div>
  )
}

/** Card section with the standard icon/title/count header (other & all platforms). */
function PlatformGridSection({
  title,
  count,
  ids,
  dragState,
  gridProps,
  inactive = false
}: {
  title: string
  count: number
  ids: string[]
  dragState: AiHomeCardGridProps['dragState']
  gridProps: SharedCardGridProps
  inactive?: boolean
}) {
  return (
    <section className={HOME_SECTION_CLASS}>
      <HomeSectionHeader icon={OTHER_SECTION_ICON} title={title} count={count} />
      <AiHomeCardGrid {...gridProps} dragState={dragState} ids={ids} inactive={inactive} />
    </section>
  )
}

function AiHomePage({ onOpenModel, onOpenRecent, onOpenPinned, onOpenSettings }: AiHomePageProps) {
  const { t, i18n } = useTranslation()
  const [searchQuery, setSearchQuery] = useState('')
  const [shouldShowAllPlatforms, setShouldShowAllPlatforms] = useState(false)
  const [expandedSections, setExpandedSections] = useState<string[]>(readExpandedSections)
  const handleExpandedSectionsChange = useCallback((keys: Set<Key>) => {
    const next = [...keys].map(String).filter((key) => VALID_ACCORDION_SECTIONS.has(key))
    setExpandedSections(next)
    writeExpandedSections(next)
  }, [])
  const {
    activeModelIds,
    aiSites,
    enableModel,
    enabledModelOrder,
    favoriteModelIds,
    favoriteOrder,
    favoriteDrag,
    cardColumns,
    contentRef,
    modelDrag,
    modelOrder,
    pageRef,
    toggleFavoriteModel
  } = useAiHomeState()
  const { recentWorks, removeRecentWork, restoreRecentWork } = useRecentAiWork()
  const { pinnedProjects, removePinnedProject, restorePinnedProject } = usePinnedAiProjects()
  const { addToast } = useToastActions()
  const handleRemoveRecentWork = useCallback(
    (id: string) => {
      const entry = recentWorks.find((candidate) => candidate.id === id)
      if (!entry) return
      removeRecentWork(id)
      addToast({
        type: 'info',
        message: 'toast_recent_work_removed',
        params: { document: entry.documentName || t('ai_home.recent_no_document') },
        duration: TOAST_DURATION.LONG,
        actionLabel: 'undo',
        onAction: () => restoreRecentWork(entry)
      })
    },
    [addToast, recentWorks, removeRecentWork, restoreRecentWork, t]
  )
  const handleRemovePinnedProject = useCallback(
    (id: string) => {
      const project = pinnedProjects.find((candidate) => candidate.id === id)
      if (!project) return
      removePinnedProject(id)
      addToast({
        type: 'info',
        message: 'toast_pinned_project_removed',
        params: { name: project.name },
        duration: TOAST_DURATION.LONG,
        actionLabel: 'undo',
        onAction: () => restorePinnedProject(project)
      })
    },
    [addToast, pinnedProjects, removePinnedProject, restorePinnedProject]
  )
  const handleOpenRecent = onOpenRecent ?? onOpenModel
  const handleOpenPinned = onOpenPinned ?? onOpenModel
  const handleOpenModel = useCallback(
    (id: string) => {
      enableModel(id)
      onOpenModel(id)
    },
    [enableModel, onOpenModel]
  )

  const favoriteFocusTokenRef = useRef(0)
  const handleToggleFavorite = useCallback(
    (id: string, previousControl?: HTMLElement) => {
      toggleFavoriteModel?.(id)
      if (!previousControl) return

      const token = ++favoriteFocusTokenRef.current
      requestAnimationFrame(() => {
        // A newer toggle or a closed AI Home supersedes this request.
        if (token !== favoriteFocusTokenRef.current) return
        const page = pageRef.current
        if (!page || !page.isConnected) return

        // Never steal focus from a control the user moved to after the click.
        const active = document.activeElement
        if (active && active !== document.body && active !== previousControl) return

        const escapedId =
          typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
            ? CSS.escape(id)
            : id.replaceAll(/["\\\n\r]/g, (character) => `\\${character}`)
        const nextControl = page.querySelector<HTMLElement>(`[data-favorite-toggle="${escapedId}"]`)
        // The card did not move (for example a search result), or it is gone.
        if (!nextControl || nextControl === previousControl) return
        nextControl.focus()
      })
    },
    [pageRef, toggleFavoriteModel]
  )
  const sharedGridProps: SharedCardGridProps = {
    activeModelIds,
    aiSites,
    cardColumns,
    favoriteModelIds,
    onOpenModel: handleOpenModel,
    onToggleFavorite: handleToggleFavorite
  }

  // Favorites keep their own preference order; the remaining enabled platforms
  // follow the catalogue order. A platform that is already a favorite is never
  // rendered a second time.
  const otherEnabledIds = useMemo(
    () => enabledModelOrder.filter((id) => !favoriteModelIds.has(id)),
    [enabledModelOrder, favoriteModelIds]
  )
  const disabledOtherIds = useMemo(
    () => modelOrder.filter((id) => !enabledModelOrder.includes(id) && Boolean(aiSites[id])),
    [aiSites, enabledModelOrder, modelOrder]
  )

  const searchLocale = resolveSearchLocale(i18n?.language)
  const normalizedQuery = searchQuery.trim().toLocaleLowerCase(searchLocale)
  const isSearching = normalizedQuery.length > 0

  const filteredResults = useMemo(() => {
    if (!isSearching) return null

    const matchesModel = (id: string) => {
      const site = aiSites[id]
      if (!site) return false
      const displayName = (site.displayName || site.name || id).toLocaleLowerCase(searchLocale)
      const url = (site.url || '').toLocaleLowerCase(searchLocale)
      return (
        displayName.includes(normalizedQuery) ||
        id.toLocaleLowerCase(searchLocale).includes(normalizedQuery) ||
        url.includes(normalizedQuery)
      )
    }

    const models = modelOrder.filter(matchesModel)

    const recent = recentWorks.filter((entry) => {
      const site = aiSites[entry.modelId]
      const modelName = (site?.displayName || site?.name || entry.modelId).toLocaleLowerCase(
        searchLocale
      )
      const docName = (entry.documentName || '').toLocaleLowerCase(searchLocale)
      return modelName.includes(normalizedQuery) || docName.includes(normalizedQuery)
    })

    const pinned = pinnedProjects.filter((project) => {
      const site = aiSites[project.modelId]
      const modelName = (site?.displayName || site?.name || project.modelId).toLocaleLowerCase(
        searchLocale
      )
      const url = (project.url || '').toLocaleLowerCase(searchLocale)
      return (
        project.name.toLocaleLowerCase(searchLocale).includes(normalizedQuery) ||
        modelName.includes(normalizedQuery) ||
        url.includes(normalizedQuery)
      )
    })

    const total = models.length + recent.length + pinned.length

    return { models, recent, pinned, total }
  }, [aiSites, isSearching, modelOrder, normalizedQuery, pinnedProjects, recentWorks, searchLocale])

  return (
    <div
      ref={pageRef}
      className="custom-scrollbar absolute inset-0 overflow-y-auto overscroll-contain"
    >
      <div className="relative min-h-full px-4 py-5 sm:px-6 sm:py-6">
        <div
          ref={contentRef}
          className="@container relative z-10 mx-auto flex max-w-6xl flex-col gap-5"
        >
          <AiHomeHero
            chromeStatus={
              onOpenSettings ? <AiHomeChromeStatus onOpenSettings={onOpenSettings} /> : undefined
            }
            onSearchChange={setSearchQuery}
            searchQuery={searchQuery}
          />

          {filteredResults ? (
            <div className="flex flex-col gap-4">
              <div className="text-muted flex items-center justify-between px-1">
                <span
                  role="status"
                  aria-live="polite"
                  aria-atomic="true"
                  className="text-sn-11 font-medium tabular-nums"
                >
                  {t('ai_home.search_results_count', { count: filteredResults.total })}
                </span>
              </div>

              {filteredResults.total === 0 ? (
                <div className="flex items-center justify-center py-6">
                  <EmptyState
                    icon={SearchEmptyIcon}
                    title={t('ai_home.search_empty', { query: searchQuery.trim() })}
                    size="sm"
                    bare
                    action={
                      <Button
                        type="button"
                        variant="link"
                        size="xs"
                        onClick={() => setSearchQuery('')}
                        className="text-sn-12 text-accent rounded-md px-2 py-1 font-medium underline-offset-4"
                      >
                        {t('ai_home.search_clear')}
                      </Button>
                    }
                  />
                </div>
              ) : (
                <>
                  {filteredResults.models.length > 0 && (
                    <section className={HOME_SECTION_CLASS}>
                      <HomeSectionHeader
                        icon={OTHER_SECTION_ICON}
                        title={t('ai_home.models_title')}
                        count={filteredResults.models.length}
                      />
                      <AiHomeCardGrid
                        {...sharedGridProps}
                        dragState={modelDrag}
                        ids={filteredResults.models}
                        reorderable={false}
                      />
                    </section>
                  )}

                  {filteredResults.pinned.length > 0 && (
                    <section className={HOME_SECTION_CLASS}>
                      <HomeSectionHeader
                        icon={PINNED_SECTION_ICON}
                        title={t('ai_home.pinned_title')}
                        count={filteredResults.pinned.length}
                      />
                      <AiHomePinnedProjects
                        aiSites={aiSites}
                        projects={filteredResults.pinned}
                        onOpen={handleOpenPinned}
                        onRemove={handleRemovePinnedProject}
                      />
                    </section>
                  )}

                  {filteredResults.recent.length > 0 && (
                    <section className={HOME_SECTION_CLASS}>
                      <HomeSectionHeader
                        icon={RECENT_SECTION_ICON}
                        title={t('ai_home.recent_title')}
                        count={filteredResults.recent.length}
                      />
                      <AiHomeRecentWork
                        aiSites={aiSites}
                        entries={filteredResults.recent}
                        onOpen={handleOpenRecent}
                        onRemove={handleRemoveRecentWork}
                      />
                    </section>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-5">
              <section className={HOME_SECTION_CLASS}>
                <HomeSectionHeader
                  icon={FAVORITES_SECTION_ICON}
                  title={t('ai_home.favorites_title')}
                  count={favoriteOrder.length}
                />
                {favoriteOrder.length > 0 ? (
                  <AiHomeCardGrid
                    {...sharedGridProps}
                    dragState={favoriteDrag}
                    ids={favoriteOrder}
                  />
                ) : (
                  <p className="border-border/70 bg-surface/50 text-sn-12 text-muted rounded-xl border border-dashed px-4 py-3.5">
                    {t('ai_home.favorites_empty')}
                  </p>
                )}
              </section>

              <Accordion
                allowsMultipleExpanded
                hideSeparator
                className="flex flex-col gap-3"
                expandedKeys={expandedSections}
                onExpandedChange={handleExpandedSectionsChange}
              >
                <AiHomeSection
                  id="pinned"
                  title={t('ai_home.pinned_title')}
                  detail={t('ai_home.pinned_detail')}
                  icon={PINNED_SECTION_ICON}
                  count={pinnedProjects.length}
                >
                  {pinnedProjects.length > 0 ? (
                    <AiHomePinnedProjects
                      aiSites={aiSites}
                      projects={pinnedProjects}
                      onOpen={handleOpenPinned}
                      onRemove={handleRemovePinnedProject}
                    />
                  ) : (
                    <p className="text-sn-12 text-muted py-2">{t('ai_home.pinned_empty')}</p>
                  )}
                </AiHomeSection>

                <AiHomeSection
                  id="recent"
                  title={t('ai_home.recent_title')}
                  detail={t('ai_home.recent_detail')}
                  icon={RECENT_SECTION_ICON}
                  count={recentWorks.length}
                >
                  {recentWorks.length > 0 ? (
                    <AiHomeRecentWork
                      aiSites={aiSites}
                      entries={recentWorks}
                      onOpen={handleOpenRecent}
                      onRemove={handleRemoveRecentWork}
                      isActive={expandedSections.includes('recent')}
                    />
                  ) : (
                    <p className="text-sn-12 text-muted py-2">{t('ai_home.recent_empty')}</p>
                  )}
                </AiHomeSection>
              </Accordion>

              {otherEnabledIds.length > 0 && (
                <PlatformGridSection
                  title={t('ai_home.other_platforms_title')}
                  count={otherEnabledIds.length}
                  ids={otherEnabledIds}
                  dragState={modelDrag}
                  gridProps={sharedGridProps}
                />
              )}

              {disabledOtherIds.length > 0 && (
                <>
                  <div className="flex justify-center pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-expanded={shouldShowAllPlatforms}
                      onClick={() =>
                        setShouldShowAllPlatforms((isShowingAllPlatforms) => !isShowingAllPlatforms)
                      }
                      className="border-border/80 bg-surface text-muted hover:border-border-secondary hover:bg-surface-secondary hover:text-foreground rounded-full px-4"
                    >
                      {shouldShowAllPlatforms ? (
                        <AppIcon icon={ArrowUp01Icon} size={14} />
                      ) : (
                        <AppIcon icon={ArrowDown01Icon} size={14} />
                      )}
                      <span>
                        {shouldShowAllPlatforms
                          ? t('ai_home.hide_all_platforms')
                          : t('ai_home.show_all_platforms')}
                      </span>
                    </Button>
                  </div>

                  {shouldShowAllPlatforms && (
                    <PlatformGridSection
                      title={t('ai_home.inactive_platforms_title')}
                      count={disabledOtherIds.length}
                      ids={disabledOtherIds}
                      dragState={modelDrag}
                      gridProps={sharedGridProps}
                      inactive
                    />
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default memo(AiHomePage)
