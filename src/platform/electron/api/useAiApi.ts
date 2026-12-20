import type { AiRegistryResponse, AiSelectorConfig } from '@shared-core/types'

import { invalidateConfigCaches } from '@shared/lib/configCacheEpoch'
import { useToastActions } from '@shared/stores/toastStore'

import type { QueryClient } from '@tanstack/react-query'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { useElectronMutation, useElectronQuery } from '../useElectron'

export const AI_REGISTRY_KEY = ['ai', 'registry']
export const AI_CONFIG_KEY = (hostname?: string) =>
  hostname ? ['ai', 'config', hostname] : ['ai', 'config']

/**
 * Drops every cached view of a host's selector config after a write.
 *
 * Prefix invalidation of `['ai', 'config']` covers the exact hostname, its
 * canonical form, and the aggregate key the list views read in one call.
 */
export function invalidateAiConfigQueries(queryClient: QueryClient, _hostname: string): void {
  invalidateConfigCaches()
  queryClient.invalidateQueries({ queryKey: AI_CONFIG_KEY() })
}

export function useAiRegistry() {
  return useElectronQuery<AiRegistryResponse | null>({
    key: AI_REGISTRY_KEY,
    queryFn: (api) => api.getAiRegistry(false),
    options: {
      staleTime: Infinity,
      gcTime: 1000 * 60 * 60 * 24
    }
  })
}

/**
 * Pass `{ suppressErrorToast: true }` when the caller wants to handle the
 * failure path itself with a domain-specific message (e.g. the picker flow
 * shows `picker_save_failed` with the underlying error).
 */
export function useSaveAiConfig(options?: { suppressErrorToast?: boolean }) {
  const queryClient = useQueryClient()
  const { showSuccess } = useToastActions()
  const { t } = useTranslation()

  return useElectronMutation<boolean, { hostname: string; config: AiSelectorConfig }>(
    (api, { hostname, config }) => api.saveAiConfig(hostname, config),
    {
      errorMessage: t('toast_ai_config_save_failed'),
      showErrorToast: !options?.suppressErrorToast,
      onSuccess: (isSaved, { hostname }) => {
        // The main process answers false when it refuses the write (validation,
        // disk error). Only report success when it actually persisted.
        if (isSaved !== true) return
        invalidateAiConfigQueries(queryClient, hostname)
        showSuccess(t('toast_ai_config_saved'), t('toast_config_saved'))
      }
    }
  )
}
