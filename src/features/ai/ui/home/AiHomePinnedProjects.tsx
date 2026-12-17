import { AppIcon, getAiIcon } from '@ui/components/Icons'

import { Link02Icon, PinIcon } from '@hugeicons/core-free-icons'
import { memo, useCallback, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import type { PinnedAiProject } from '../../lib/pinnedProjects'
import type { AiSiteMap } from '../../model/home'
import { safeAiAccentColor } from '../../model/home'
import { getHomeCardGridClass } from './homeCardPrimitives'
import HomeCardShell from './HomeCardShell'
import { useHomeCardRemove } from './useHomeCardRemove'

interface AiHomePinnedProjectsProps {
  aiSites: AiSiteMap
  projects: PinnedAiProject[]
  onOpen: (modelId: string, url: string) => void
  onRemove: (id: string) => void
}

const AiHomePinnedProjects = memo(function AiHomePinnedProjects({
  aiSites,
  projects,
  onOpen,
  onRemove
}: AiHomePinnedProjectsProps) {
  const { t } = useTranslation()
  const gridRef = useRef<HTMLDivElement>(null)

  const handleOpen = useCallback(
    (project: PinnedAiProject) => {
      onOpen(project.modelId, project.url)
    },
    [onOpen]
  )

  const handleRemove = useHomeCardRemove(gridRef, 'data-pinned-open', onRemove)

  return (
    <div ref={gridRef} className={getHomeCardGridClass(projects.length)}>
      {projects.map((project, index) => {
        const site = aiSites[project.modelId]
        const accent = safeAiAccentColor(site?.color)
        const siteName = site?.displayName || site?.name || project.modelId
        const icon = getAiIcon(site?.icon || project.modelId)
        const letterFallback = (
          <span
            aria-hidden
            className="border-accent/20 from-accent/20 to-accent/5 text-accent text-sn-13 flex size-full items-center justify-center rounded-[inherit] border bg-gradient-to-br font-bold uppercase"
          >
            {project.name.charAt(0)}
          </span>
        )

        return (
          <HomeCardShell
            key={project.id}
            accent={accent}
            icon={icon}
            fallback={letterFallback}
            title={project.name}
            titleAccessory={
              <AppIcon icon={PinIcon} size={12} className="text-accent/70 ml-auto shrink-0" />
            }
            metaIcon={<AppIcon icon={Link02Icon} size={12} className="shrink-0" />}
            metaText={siteName}
            openLabel={t('ai_home.pinned_open', { name: project.name })}
            removeLabel={t('ai_home.pinned_remove', { name: project.name })}
            openAttribute="data-pinned-open"
            index={index}
            onOpen={() => handleOpen(project)}
            onRemove={(event, cardIndex) => handleRemove(event, project.id, cardIndex)}
          />
        )
      })}
    </div>
  )
})

export default AiHomePinnedProjects
