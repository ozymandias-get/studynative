import { useMemo } from 'react'

import type {
  AiContentHostActions,
  AiContentState,
  AiMessagingActions,
  AiModelActions,
  AiModelsCatalogSliceState,
  AiSessionActions,
  AiTabActions,
  AiTabFocusSliceState
} from '../ai/types'
import type { AiActions } from './contexts'

/**
 * The hook's inputs are exactly the context slices it publishes, read from the
 * provider above it plus the close handler that wraps the raw `closeTab` with
 * the managed-view teardown.
 *
 * Composed from the exported slice/action types instead of restating their
 * fields, so a slice that gains a member cannot drift from what the provider
 * passes in.
 */
type UseAiProviderContextsParams = AiTabFocusSliceState &
  AiModelsCatalogSliceState &
  Pick<AiTabActions, 'addTab' | 'setActiveTab' | 'openAiWorkspace' | 'moveTab'> &
  Pick<
    AiModelActions,
    'setEnabledModels' | 'setFavoriteModels' | 'toggleFavoriteModel' | 'setDefaultAiModel'
  > &
  Pick<AiSessionActions, 'setAutoSend' | 'toggleAutoSend'> &
  Pick<AiContentHostActions, 'registerContent' | 'reloadActiveContent'> &
  Pick<AiMessagingActions, 'sendTextToAI' | 'sendImageToAI' | 'sendBulkToAI' | 'cancelOngoing'> &
  Pick<AiContentState, 'getContentController'> & {
    handleCloseTab: AiTabActions['closeTab']
  }

export function useAiProviderContexts(params: UseAiProviderContextsParams) {
  const {
    activeTabId,
    currentAI,
    enabledModels,
    favoriteModels,
    defaultAiModel,
    aiSites,
    getContentController,
    addTab,
    handleCloseTab,
    setActiveTab,
    openAiWorkspace,
    moveTab,
    setEnabledModels,
    setFavoriteModels,
    toggleFavoriteModel,
    setDefaultAiModel,
    setAutoSend,
    toggleAutoSend,
    registerContent,
    reloadActiveContent,
    sendTextToAI,
    sendImageToAI,
    sendBulkToAI,
    cancelOngoing
  } = params

  const tabFocusValue = useMemo<AiTabFocusSliceState>(
    () => ({ activeTabId, currentAI }),
    [activeTabId, currentAI]
  )

  const modelsCatalogValue = useMemo<AiModelsCatalogSliceState>(
    () => ({ enabledModels, favoriteModels, defaultAiModel, aiSites }),
    [enabledModels, favoriteModels, defaultAiModel, aiSites]
  )

  const actionsValue = useMemo<AiActions>(
    () => ({
      addTab,
      closeTab: handleCloseTab,
      setActiveTab,
      openAiWorkspace,
      moveTab,
      setEnabledModels,
      setDefaultAiModel,
      setFavoriteModels,
      toggleFavoriteModel,
      setAutoSend,
      toggleAutoSend,
      registerContent,
      reloadActiveContent,
      getContentController
    }),
    [
      addTab,
      handleCloseTab,
      setActiveTab,
      openAiWorkspace,
      moveTab,
      setEnabledModels,
      setDefaultAiModel,
      setFavoriteModels,
      toggleFavoriteModel,
      setAutoSend,
      toggleAutoSend,
      registerContent,
      reloadActiveContent,
      getContentController
    ]
  )

  const messagingActionsValue = useMemo<AiMessagingActions>(
    () => ({ sendTextToAI, sendImageToAI, sendBulkToAI, cancelOngoing }),
    [sendTextToAI, sendImageToAI, sendBulkToAI, cancelOngoing]
  )

  return {
    tabFocusValue,
    modelsCatalogValue,
    actionsValue,
    messagingActionsValue
  }
}
