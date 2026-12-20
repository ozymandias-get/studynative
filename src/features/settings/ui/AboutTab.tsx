import type { UpdateCheckResult } from '@shared-core/types'

import { SettingsTabIcon, SettingsTabIntro } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { Card } from '@heroui/react'
import { InformationCircleIcon } from '@hugeicons/core-free-icons'
import { memo } from 'react'
import { useTranslation } from 'react-i18next'

import AppInfoSection from './about/AppInfoSection'
import IssueReportCard from './about/IssueReportCard'
import ShellIntegrationCard from './about/ShellIntegrationCard'
import StorageSettingsSection from './about/StorageSettingsSection'
import UpdatesCard from './about/UpdatesCard'

interface AboutTabProps {
  appVersion: string | null
  updateStatus: 'idle' | 'checking' | 'available' | 'latest' | 'error'
  updateInfo: UpdateCheckResult | null
  checkForUpdates: () => Promise<void>
  openReleasesPage: () => Promise<void>
}

/**
 * About is the app's system surface: metadata, updates, Windows integration,
 * storage and support. Storage has exactly one UI owner here (the section's
 * own cache query/mutation); there is no second clear action elsewhere.
 *
 * The screen is one compact card with five rows. Each section is a row of the
 * same surface, not a large card competing for attention.
 */
const AboutTab = memo(
  ({ appVersion, updateStatus, updateInfo, checkForUpdates, openReleasesPage }: AboutTabProps) => {
    const { t, i18n } = useTranslation()

    return (
      <div className="space-y-4 pb-4">
        <SettingsTabIntro
          icon={
            <SettingsTabIcon>
              <AppIcon icon={InformationCircleIcon} size={20} />
            </SettingsTabIcon>
          }
          description={t('about_description')}
        />
        <Card
          variant="default"
          className="border-border/80 bg-surface flex flex-col gap-0 rounded-2xl border p-0 shadow-none"
        >
          <AppInfoSection t={t} appVersion={appVersion} />

          <UpdatesCard
            updateStatus={updateStatus}
            updateInfo={updateInfo}
            t={t}
            checkForUpdates={checkForUpdates}
            openReleasesPage={openReleasesPage}
          />

          <ShellIntegrationCard />

          <StorageSettingsSection />

          <IssueReportCard t={t} appVersion={appVersion} language={i18n.language} />
        </Card>
      </div>
    )
  }
)

AboutTab.displayName = 'AboutTab'

export default AboutTab
