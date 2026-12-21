import type { AiPlatform } from '@shared-core/types'

import { type Context, useContext, useMemo } from 'react'

import type {
  AiContentHostActions,
  AiContentState,
  AiModelActions,
  AiSessionActions,
  AiTabActions,
  AiTabsSliceState,
  Tab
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

export const useAiTabsList = (): Tab[] => useRequiredContext(AiTabsListContext, 'useAiTabsList')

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

export const useAiSessionUiPrefsState = (): boolean =>
  useRequiredContext(AiSessionUiPrefsSliceContext, 'useAiSessionUiPrefsState')

export const useAiTabActions = (): AiTabActions => {
  const actions = useRequiredContext(AiActionsContext, 'useAiTabActions')
  return useMemo(
    () => ({
      addTab: actions.addTab,
      closeTab: actions.closeTab,
      setActiveTab: actions.setActiveTab,
      openAiWorkspace: actions.openAiWorkspace,
      moveTab: actions.moveTab
    }),
    [actions]
  )
}

export const useAiModelActions = (): AiModelActions => {
  const actions = useRequiredContext(AiActionsContext, 'useAiModelActions')
  return useMemo(
    () => ({
      setEnabledModels: actions.setEnabledModels,
      setDefaultAiModel: actions.setDefaultAiModel,
      setFavoriteModels: actions.setFavoriteModels,
      toggleFavoriteModel: actions.toggleFavoriteModel
    }),
    [actions]
  )
}

export const useAiSessionActions = (): AiSessionActions => {
  const actions = useRequiredContext(AiActionsContext, 'useAiSessionActions')
  return useMemo(() => ({ toggleAutoSend: actions.toggleAutoSend }), [actions])
}

export const useAiContentHostActions = (): AiContentHostActions => {
  const actions = useRequiredContext(AiActionsContext, 'useAiContentHostActions')
  return useMemo(
    () => ({
      registerContent: actions.registerContent,
      reloadActiveContent: actions.reloadActiveContent
    }),
    [actions]
  )
}

export const useAiMessagingActions = createRequiredContextHook(
  AiMessagingActionsContext,
  'useAiMessagingActions'
)

export const useAiContent = (): AiContentState => {
  const actions = useRequiredContext(AiActionsContext, 'useAiContent')
  return useMemo(() => ({ getContentController: actions.getContentController }), [actions])
}

export const useAiContentPresence = (): boolean =>
  useRequiredContext(AiContentPresenceContext, 'useAiContentPresence')
