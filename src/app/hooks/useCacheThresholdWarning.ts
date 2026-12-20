import { MAX_TOTAL_CACHE_BYTES } from '@shared-core/constants/cacheLimits'

import { useCacheInfo } from '@platform/electron/api/useSettingsSystemApi'

import { useToastActions } from '@shared/stores/toastStore'

import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

const WARNING_THRESHOLD = MAX_TOTAL_CACHE_BYTES * 0.8

/**
 * Önbellek boyutunu izler ve %80 eşiği aşıldığında kullanıcıya uyarı toast'ı gösterir.
 * Uyarı oturum başına yalnızca bir kez gösterilir.
 */
export function useCacheThresholdWarning(): void {
  const { data: cacheInfo } = useCacheInfo()
  const { showWarning } = useToastActions()
  const { t } = useTranslation()
  const hasWarnedRef = useRef(false)

  useEffect(() => {
    const total = cacheInfo?.breakdown?.total
    if (typeof total !== 'number') return

    // Cache dropped below the threshold (e.g. the user cleared it): re-arm the
    // warning for the next time it crosses 80% in this session.
    if (total <= WARNING_THRESHOLD) {
      hasWarnedRef.current = false
      return
    }
    if (hasWarnedRef.current) return

    hasWarnedRef.current = true
    const usedMb = (total / (1024 * 1024)).toFixed(1)
    const limitMb = (MAX_TOTAL_CACHE_BYTES / (1024 * 1024)).toFixed(0)

    showWarning(
      t('toast_cache_warning_message', {
        used: usedMb,
        limit: limitMb
      }),
      t('toast_cache_warning_title')
    )
  }, [cacheInfo, showWarning, t])
}
