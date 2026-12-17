import {
  MAX_ALIVE_TABS_MAX,
  MAX_ALIVE_TABS_MIN,
  SLEEP_TIMEOUT_OPTIONS,
  useAiLifecycleSettings
} from '@features/ai'

import { useAiSites } from '@app/providers/ai-context'
import { cn } from '@shared/lib/uiUtils'
import { AiIcon } from '@shared/ui/components/icons/AiIcon'
import {
  SettingsRowIcon,
  SettingsSection,
  SettingsTabIcon,
  SettingsTabIntro
} from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { Slider, ToggleButton, ToggleButtonGroup } from '@heroui/react'
import { Layers01Icon, Moon02Icon, Timer01Icon } from '@hugeicons/core-free-icons'
import { memo, useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import SettingsToggleSwitch from './shared/SettingsToggleSwitch'

const AI_LIFECYCLE_ICON = (
  <SettingsTabIcon>
    <AppIcon icon={Timer01Icon} size={20} />
  </SettingsTabIcon>
)

const NeverSleepSiteItem = memo(function NeverSleepSiteItem({
  site,
  isNeverSleep,
  onToggle
}: {
  site: { id: string; displayName?: string }
  isNeverSleep: boolean
  onToggle: (id: string) => void
}) {
  return (
    <div
      className={cn(
        'motion-normal ease-standard flex items-center gap-3 rounded-xl border p-3 transition-colors',
        isNeverSleep
          ? 'border-border-secondary bg-surface-secondary'
          : 'border-border/80 bg-surface hover:bg-surface-secondary hover:border-border-secondary'
      )}
    >
      <SettingsRowIcon>
        <AiIcon modelKey={site.id} className="h-4 w-4" />
      </SettingsRowIcon>
      <span className="text-sn-12 text-foreground grow truncate font-medium">
        {site.displayName || site.id}
      </span>
      <SettingsToggleSwitch
        checked={isNeverSleep}
        onChange={() => onToggle(site.id)}
        size="sm"
        aria-label={site.displayName || site.id}
      />
    </div>
  )
})
NeverSleepSiteItem.displayName = 'NeverSleepSiteItem'

const AiLifecycleTab = memo(() => {
  const { t } = useTranslation()
  const aiSites = useAiSites()
  const {
    maxAliveTabs,
    sleepTimeoutMs,
    neverSleepSiteIds,
    setMaxAliveTabs,
    setSleepTimeoutMs,
    toggleNeverSleepSite
  } = useAiLifecycleSettings()

  const allSiteEntries = useMemo(() => Object.values(aiSites), [aiSites])
  const sliderTone = maxAliveTabs <= 3 ? 'low' : maxAliveTabs <= 7 ? 'balanced' : 'performance'
  const sliderLabels = [
    { key: 'low', labelKey: 'max_alive_low_ram', activeClass: 'text-success' },
    { key: 'balanced', labelKey: 'max_alive_balanced', activeClass: 'text-warning' },
    { key: 'performance', labelKey: 'max_alive_performance', activeClass: 'text-accent' }
  ] as const

  return (
    <div className="space-y-4 pb-4">
      <SettingsTabIntro icon={AI_LIFECYCLE_ICON} description={t('ai_lifecycle_description')} />

      {/* Max Alive Tabs */}
      <SettingsSection
        icon={<AppIcon icon={Layers01Icon} size={16} />}
        title={t('max_alive_tabs')}
        detail={t('max_alive_tabs_description')}
      >
        <div className="border-border/80 bg-surface-secondary/50 rounded-xl border p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <span className="text-sn-12 text-foreground font-medium">
              {t('max_alive_tabs_value', { count: maxAliveTabs })}
            </span>
            <span className="text-sn-11 text-muted font-mono tabular-nums">
              {maxAliveTabs} / {MAX_ALIVE_TABS_MAX}
            </span>
          </div>
          <Slider
            className="w-full"
            minValue={MAX_ALIVE_TABS_MIN}
            maxValue={MAX_ALIVE_TABS_MAX}
            step={1}
            value={maxAliveTabs}
            onChange={(value) =>
              setMaxAliveTabs(typeof value === 'number' ? value : (value[0] ?? MAX_ALIVE_TABS_MIN))
            }
            aria-label={t('max_alive_tabs')}
          >
            <Slider.Track>
              <Slider.Fill />
              <Slider.Thumb />
            </Slider.Track>
          </Slider>
          <div className="text-sn-11 mt-2.5 flex items-center justify-between gap-2 font-medium">
            {sliderLabels.map((label) => (
              <span
                key={label.key}
                className={cn(
                  'transition-colors',
                  sliderTone === label.key ? `${label.activeClass} font-semibold` : 'text-muted/70'
                )}
              >
                {t(label.labelKey)}
              </span>
            ))}
          </div>
        </div>
      </SettingsSection>

      {/* Sleep Timeout */}
      <SettingsSection
        icon={<AppIcon icon={Timer01Icon} size={16} />}
        title={t('sleep_timeout')}
        detail={t('sleep_timeout_description')}
      >
        <ToggleButtonGroup
          fullWidth
          selectionMode="single"
          disallowEmptySelection
          selectedKeys={[String(sleepTimeoutMs)]}
          onSelectionChange={(keys) => {
            const next = [...keys][0]
            if (next !== undefined) setSleepTimeoutMs(Number(next))
          }}
          className="grid w-full grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] gap-2"
          aria-label={t('sleep_timeout')}
        >
          {SLEEP_TIMEOUT_OPTIONS.map((option) => (
            <ToggleButton
              key={option.value}
              id={String(option.value)}
              aria-label={t(option.labelKey)}
              className="h-8 w-full min-w-0 justify-center overflow-hidden rounded-lg"
            >
              <span
                title={t(option.labelKey)}
                className="text-sn-12 block truncate font-medium whitespace-nowrap"
              >
                {t(option.labelKey)}
              </span>
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      </SettingsSection>

      {/* Never Sleep Sites */}
      <SettingsSection
        icon={<AppIcon icon={Moon02Icon} size={16} />}
        title={t('never_sleep_sites')}
        detail={t('never_sleep_sites_description')}
      >
        <div className="space-y-2">
          {allSiteEntries.map((site) => (
            <NeverSleepSiteItem
              key={site.id}
              site={site}
              isNeverSleep={neverSleepSiteIds.includes(site.id)}
              onToggle={toggleNeverSleepSite}
            />
          ))}
        </div>
      </SettingsSection>
    </div>
  )
})

AiLifecycleTab.displayName = 'AiLifecycleTab'

export default AiLifecycleTab
