import { type Context, useContext, useMemo } from 'react'

import type { AiTabsSliceState } from '../ai/types'
import {
  AiContentContext,
  AiContentHostActionsContext,
  AiContentPresenceContext,
  AiMessagingActionsContext,
  AiModelActionsContext,
  AiModelsCatalogSliceContext,
  AiSessionActionsContext,
  AiSessionUiPrefsSliceContext,
  AiSitesContext,
  AiTabActionsContext,
  AiTabFocusContext,
  AiTabsListContext,
  AiViewRequestNonceContext
} from './contexts'

function createRequiredContextHook<T>(context: Context<T | null>, hookName: string) {
  return function useRequiredContext(): T {
    const value = useContext(context)
    if (value === null) {
      throw new Error(`${hookName} must be used within AiProvider`)
    }
    return value
  }
}

export const useAiTabsList = createRequiredContextHook(AiTabsListContext, 'useAiTabsList')

export const useAiSites = createRequiredContextHook(AiSitesContext, 'useAiSites')

export const useAiTabFocus = createRequiredContextHook(AiTabFocusContext, 'useAiTabFocus')

/** Yalnızca `aiViewRequestNonce` değerine abone olur — `AiViewSurface` dışında
 *  kullanıldığında bu değerin değişmesi diğer bileşenleri gereksiz yere
 *  render etmez çünkü artık `AiTabFocusContext`'ten ayrılmıştır. */
export const useAiViewRequestNonce = createRequiredContextHook(
  AiViewRequestNonceContext,
  'useAiViewRequestNonce'
)

export const useAiTabsSliceState = (): AiTabsSliceState => {
  const tabsList = useContext(AiTabsListContext)
  const tabFocus = useContext(AiTabFocusContext)
  if (!tabsList || !tabFocus) {
    throw new Error('useAiTabsSliceState must be used within AiProvider')
  }
  return useMemo(() => ({ ...tabsList, ...tabFocus }), [tabsList, tabFocus])
}

export const useAiModelsCatalog = createRequiredContextHook(
  AiModelsCatalogSliceContext,
  'useAiModelsCatalog'
)

export const useAiSessionUiPrefsState = createRequiredContextHook(
  AiSessionUiPrefsSliceContext,
  'useAiSessionUiPrefsState'
)

export const useAiTabActions = createRequiredContextHook(AiTabActionsContext, 'useAiTabActions')

export const useAiModelActions = createRequiredContextHook(
  AiModelActionsContext,
  'useAiModelActions'
)

export const useAiSessionActions = createRequiredContextHook(
  AiSessionActionsContext,
  'useAiSessionActions'
)

export const useAiContentHostActions = createRequiredContextHook(
  AiContentHostActionsContext,
  'useAiContentHostActions'
)

export const useAiMessagingActions = createRequiredContextHook(
  AiMessagingActionsContext,
  'useAiMessagingActions'
)

export const useAiContent = createRequiredContextHook(AiContentContext, 'useAiContent')

export const useAiContentPresence = createRequiredContextHook(
  AiContentPresenceContext,
  'useAiContentPresence'
)
