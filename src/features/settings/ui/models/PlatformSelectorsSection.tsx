import { Button, WithTooltip } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { LinkSquare02Icon } from '@hugeicons/core-free-icons'
import { memo } from 'react'

import SelectorActionBar from '../selectors/components/SelectorActionBar'
import SelectorCardDetails from '../selectors/components/SelectorCardDetails'
import SelectorValidationPanel from '../selectors/components/SelectorValidationPanel'
import { getHealthLabelKey } from '../selectors/selectorMappings'
import type { SelectorView } from '../selectors/selectorView'
import type { TranslateFn } from '../selectors/types'
import type { PlatformSelectorActions } from '../shared/platformSelectorActions'

interface PlatformSelectorsSectionProps extends PlatformSelectorActions {
  aiKey: string
  view: SelectorView
  isSaving: boolean
  isDeleting: boolean
  isTesting: boolean
  t: TranslateFn
}

const PlatformSelectorsSection = memo(function PlatformSelectorsSection({
  aiKey,
  view,
  isSaving,
  isDeleting,
  isTesting,
  onOpenSite,
  onSubmitModeChange,
  onTestSelectors,
  onDeleteSelectors,
  t
}: PlatformSelectorsSectionProps) {
  const {
    selectorEntry,
    selectorConfig,
    hasSelectors,
    selectorHealth,
    tone,
    savedHost,
    submitMode,
    canTestOnCurrentTab,
    existingTab: hasExistingTab,
    validation
  } = view

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className={`text-sn-10 rounded-full border px-2 py-0.5 font-medium ${tone.badge}`}>
            {t(getHealthLabelKey(selectorHealth))}
          </span>
          <span className="text-sn-11 text-muted truncate">
            {hasSelectors ? t('selectors_active') : t('no_selectors')}
          </span>
        </div>
        <WithTooltip label={t('selectors_open_site_hint')}>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenSite(aiKey)}
            className="focus-visible:ring-focus shrink-0 gap-1.5 rounded-lg focus-visible:ring-2 focus-visible:outline-none"
          >
            <AppIcon icon={LinkSquare02Icon} className="size-3.5" />
            <span className="text-sn-11 font-semibold">{t('selectors_open_site')}</span>
          </Button>
        </WithTooltip>
      </div>

      {!hasSelectors && (
        <p className="text-sn-12 text-muted border-border bg-surface rounded-lg border px-3 py-2 leading-relaxed">
          {t('selectors_chrome_hint')}
        </p>
      )}

      <SelectorCardDetails
        savedHost={savedHost}
        existingTab={hasExistingTab}
        selectorHealth={selectorHealth}
        canTestOnCurrentTab={canTestOnCurrentTab}
        submitMode={submitMode}
        hasSelectors={hasSelectors}
        isSaving={isSaving}
        selectorConfig={selectorConfig}
        selectorEntry={selectorEntry}
        onSubmitModeChange={onSubmitModeChange}
        t={t}
      />

      {validation.status !== 'idle' && <SelectorValidationPanel validation={validation} t={t} />}

      <SelectorActionBar
        hasSelectors={hasSelectors}
        canTestOnCurrentTab={canTestOnCurrentTab}
        isTesting={isTesting}
        validation={validation}
        selectorEntry={selectorEntry}
        isDeleting={isDeleting}
        onTestSelectors={() => onTestSelectors(aiKey, selectorEntry, aiKey)}
        onDeleteSelectors={onDeleteSelectors}
        t={t}
      />
    </div>
  )
})

export default PlatformSelectorsSection
