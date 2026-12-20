import { Button, InlineSpinner, WithTooltip } from '@shared/ui/components/primitives'
import { LoaderIcon, RefreshIcon, TrashIcon } from '@ui/components/Icons'

import { memo } from 'react'

import type { SelectorEntry, TranslateFn, ValidationState } from '../types'

interface SelectorActionBarProps {
  hasSelectors: boolean
  canTestOnCurrentTab: boolean
  isTesting: boolean
  validation: ValidationState
  selectorEntry: SelectorEntry | null
  isDeleting: boolean
  onTestSelectors: () => void
  onDeleteSelectors: (hostname: string) => void
  t: TranslateFn
  /** Spacing lives with the caller: the validation panel owns its own gap. */
  className?: string
}

const SelectorActionBar = memo(function SelectorActionBar({
  hasSelectors,
  canTestOnCurrentTab,
  isTesting,
  validation,
  selectorEntry,
  isDeleting,
  onTestSelectors,
  onDeleteSelectors,
  t,
  className = ''
}: SelectorActionBarProps) {
  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      <WithTooltip label={!hasSelectors ? t('selectors_test_no_config') : undefined}>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!hasSelectors || isTesting || validation.status === 'loading'}
          aria-busy={isTesting || validation.status === 'loading'}
          onClick={onTestSelectors}
          className="gap-2 rounded-lg"
        >
          {validation.status === 'loading' ? (
            <LoaderIcon className="h-3.5 w-3.5" />
          ) : (
            <RefreshIcon className="h-3.5 w-3.5" />
          )}
          <span className="text-sn-11 font-semibold">
            {t(canTestOnCurrentTab ? 'selectors_test_current_tab' : 'selectors_open_tab_and_test')}
          </span>
        </Button>
      </WithTooltip>

      {selectorEntry && (
        <Button
          type="button"
          variant="destructive-outline"
          size="sm"
          onClick={() => onDeleteSelectors(selectorEntry.hostname)}
          disabled={isDeleting}
          aria-busy={isDeleting}
          aria-label={`${t('reset')} — ${t('delete_selectors')}`}
          className="gap-2 rounded-lg"
        >
          {isDeleting ? (
            <InlineSpinner className="size-3.5" aria-hidden />
          ) : (
            <TrashIcon className="h-3.5 w-3.5" />
          )}
          <span className="text-sn-11 font-semibold">{t('reset')}</span>
        </Button>
      )}
    </div>
  )
})

SelectorActionBar.displayName = 'SelectorActionBar'

export default SelectorActionBar
