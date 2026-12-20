/**
 * The cache status block: total size, the fact that automatic cleanup is
 * app-managed, and the last cleanup time when one is actually known.
 *
 * No pressure meter, capacity percentage or per-source breakdown lives here any
 * more. The scheduler still computes pressure internally; the user only needs
 * to know how much disk the cache uses.
 *
 * Rendered inside the compact About card, so it is a flat row group instead of
 * a second bordered card.
 */
import { formatBytes } from '@shared/lib/formatUtils'
import { InlineSpinner } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { HardDriveIcon } from '@hugeicons/core-free-icons'
import type { TFunction } from 'i18next'
import { memo } from 'react'

import { formatTimeAgo } from './storageUtils'

function TotalCacheSection({
  totalBytes,
  isLoading,
  isError,
  lastCleanup,
  language,
  onRetry,
  t
}: {
  /** `undefined` = not measured yet, never treated as an empty cache. */
  totalBytes: number | undefined
  isLoading: boolean
  isError: boolean
  lastCleanup: number | null | undefined
  language: string
  onRetry?: () => void
  t: TFunction
}) {
  const hasMeasurementFailed = isError || (!isLoading && totalBytes === undefined)

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sn-12 text-foreground flex items-center gap-2 font-medium">
          <AppIcon icon={HardDriveIcon} size={14} className="text-muted shrink-0" />
          {t('total_cache')}
        </span>

        {isLoading ? (
          <span role="status" className="text-sn-11 text-muted flex items-center gap-1.5">
            <InlineSpinner size="xs" aria-hidden />
            {t('cache_measuring')}
          </span>
        ) : hasMeasurementFailed || totalBytes === undefined ? (
          <span role="alert" className="text-sn-11 text-danger flex items-center gap-2">
            {t('cache_measure_failed')}
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="focus-visible:ring-focus cursor-pointer rounded underline underline-offset-2 focus-visible:ring-2 focus-visible:outline-none"
              >
                {t('try_again')}
              </button>
            )}
          </span>
        ) : (
          <span className="text-sn-13 text-foreground font-semibold tabular-nums">
            {formatBytes(totalBytes)}
          </span>
        )}
      </div>

      <p className="text-sn-11 text-muted">{t('cache_auto_managed_desc')}</p>

      {!isLoading &&
        !hasMeasurementFailed &&
        totalBytes !== undefined &&
        (lastCleanup ? (
          <p className="text-sn-11 text-muted">
            {t('cache_last_cleanup', { time: formatTimeAgo(lastCleanup, language) })}
          </p>
        ) : (
          <p className="text-sn-11 text-muted">{t('cache_never_cleaned')}</p>
        ))}
    </div>
  )
}

export default memo(TotalCacheSection)
