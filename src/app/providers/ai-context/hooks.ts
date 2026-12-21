import type { AiPlatform } from '@shared-core/types'

import { type Context, useContext, useMemo } from 'react'

import type {
  AiContentHostActions,
  AiContentPresenceState,
  AiContentState,
  AiModelActions,
  AiSessionActions,
  AiSessionUiPrefsSliceState,
  AiTabActions,
  AiTabsListSliceState,
  AiTabsSliceState
} from '../ai/types'
import {
  AiActionsContext,
  AiContentPresenceContext,
  AiMessagingActionsContext,
  AiModelsCatalogSliceContext,
  AiSessionUiPrefsSliceContext,
  AiTabFocusContext,
  AiTabsListContext,
  AiViewRequestNonceContext
} from './contexts'

function useRequiredContext<T>(context: Context<T | null>, hookName: string): T {
  const value = useContext(context)
  if (value === null) {
    throw new Error(`${hookName} must be used within AiProvider`)
  }
  return value
}

function createRequiredContextHook<T>(context: Context<T | null>, hookName: string) {
  return function useRequiredContextValue(): T {
    return useRequiredContext(context, hookName)
  }
}

export const useAiTabsList = (): AiTabsListSliceState => ({
  tabs: useRequiredContext(AiTabsListContext, 'useAiTabsList')
})

export const useAiSites = (): Record<string, AiPlatform> =>
  useRequiredContext(AiModelsCatalogSliceContext, 'useAiSites').aiSites

export const useAiTabFocus = createRequiredContextHook(AiTabFocusContext, 'useAiTabFocus')

/** Yalnızca `aiViewRequestNonce` değerine abone olur — `AiViewSurface` dışında
 *  kullanıldığında bu değerin değişmesi diğer bileşenleri gereksiz yere
 *  render etmez çünkü artık `AiTabFocusContext`'ten ayrılmıştır. */
export const useAiViewRequestNonce = createRequiredContextHook(
  AiViewRequestNonceContext,
  'useAiViewRequestNonce'
)

export const useAiTabsSliceState = (): AiTabsSliceState => {
  const tabs = useRequiredContext(AiTabsListContext, 'useAiTabsSliceState')
  const tabFocus = useRequiredContext(AiTabFocusContext, 'useAiTabsSliceState')
  return useMemo(() => ({ tabs, ...tabFocus }), [tabs, tabFocus])
}

export const useAiModelsCatalog = createRequiredContextHook(
  AiModelsCatalogSliceContext,
  'useAiModelsCatalog'
)

export const useAiSessionUiPrefsState = (): AiSessionUiPrefsSliceState => ({
  autoSend: useRequiredContext(AiSessionUiPrefsSliceContext, 'useAiSessionUiPrefsState')
})

export const useAiTabActions = (): AiTabActions => {
  const { addTab, closeTab, setActiveTab, openAiWorkspace, moveTab } = useRequiredContext(
    AiActionsContext,
    'useAiTabActions'
  )
  return { addTab, closeTab, setActiveTab, openAiWorkspace, moveTab }
}

export const useAiModelActions = (): AiModelActions => {
  const { setEnabledModels, setDefaultAiModel, setFavoriteModels, toggleFavoriteModel } =
    useRequiredContext(AiActionsContext, 'useAiModelActions')
  return { setEnabledModels, setDefaultAiModel, setFavoriteModels, toggleFavoriteModel }
}

export const useAiSessionActions = (): AiSessionActions => {
  const { setAutoSend, toggleAutoSend } = useRequiredContext(
    AiActionsContext,
    'useAiSessionActions'
  )
  return { setAutoSend, toggleAutoSend }
}

export const useAiContentHostActions = (): AiContentHostActions => {
  const { registerContent, reloadActiveContent } = useRequiredContext(
    AiActionsContext,
    'useAiContentHostActions'
  )
  return { registerContent, reloadActiveContent }
}

export const useAiMessagingActions = createRequiredContextHook(
  AiMessagingActionsContext,
  'useAiMessagingActions'
)

export const useAiContent = (): AiContentState => ({
  getContentController: useRequiredContext(AiActionsContext, 'useAiContent').getContentController
})

export const useAiContentPresence = (): AiContentPresenceState => ({
  hasActiveContent: useRequiredContext(AiContentPresenceContext, 'useAiContentPresence')
})
