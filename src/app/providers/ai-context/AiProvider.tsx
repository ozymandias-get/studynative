import { useAiRegistry } from '@platform/electron/api/useAiApi'

import { retireManagedView } from '@shared/hooks/aiContent/managedViewLifecycle'
import { useToastActions } from '@shared/stores/toastStore'
import { Button } from '@shared/ui/components/primitives'

import { type ReactNode, useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type {
  AiMessagingActions,
  AiModelsCatalogSliceState,
  AiTabFocusSliceState,
  OpenAiWorkspaceOptions
} from '../ai/types'
import { useAiContentRegistry } from '../ai/useAiContentRegistry'
import { useAiMessaging } from '../ai/useAiMessaging'
import { useAiModelPreferences } from '../ai/useAiModelPreferences'
import { useAiTabs } from '../ai/useAiTabs'
import {
  type AiActions,
  AiActionsContext,
  AiContentPresenceContext,
  AiMessagingActionsContext,
  AiModelsCatalogSliceContext,
  AiSessionUiPrefsSliceContext,
  AiTabFocusContext,
  AiTabsListContext,
  AiViewRequestNonceContext
} from './contexts'

function AiProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const { showWarning } = useToastActions()
  const { data: registryData, isLoading, isError, refetch } = useAiRegistry()
  const [aiViewRequestNonce, setAiViewRequestNonce] = useState(0)

  const {
    isRegistryLoaded,
    aiRegistry,
    defaultAiId,
    allAiIds,
    lastSelectedAI,
    setLastSelectedAI,
    enabledModels,
    setEnabledModels,
    favoriteModels,
    setFavoriteModels,
    toggleFavoriteModel,
    defaultAiModel,
    setDefaultAiModel,
    autoSend: isAutoSend,
    toggleAutoSend,
    storedTabs,
    setStoredTabs
  } = useAiModelPreferences({
    registryData,
    isLoading,
    isError
  })

  const {
    tabs,
    activeTabId,
    currentAI,
    isTabsInitialized,
    addTab,
    closeTab,
    setActiveTab,
    moveTab,
    getTabs,
    getActiveTab
  } = useAiTabs({
    isRegistryLoaded,
    allAiIds,
    defaultAiId,
    defaultAiModel,
    lastSelectedAI,
    setLastSelectedAI,
    storedTabs,
    setStoredTabs
  })

  const { registerContent, getContentController, hasActiveContent } =
    useAiContentRegistry(activeTabId)

  const openAiWorkspace = useCallback(
    (modelId: string, options?: OpenAiWorkspaceOptions) => {
      const currentTabs = getTabs()
      const requested = options?.tabId
        ? currentTabs.find((tab) => tab.id === options.tabId)
        : undefined
      const existing =
        requested ??
        (options?.forceNew ? undefined : currentTabs.find((tab) => tab.modelId === modelId))
      let tabId: string
      if (existing) {
        tabId = existing.id
        setActiveTab(existing.id)
      } else {
        tabId = addTab(modelId)
      }
      setAiViewRequestNonce((current) => current + 1)
      return tabId
    },
    [addTab, setActiveTab, getTabs]
  )

  const { sendTextToAI, sendImageToAI, sendBulkToAI, cancelOngoing } = useAiMessaging({
    getContentController,
    getActiveTab,
    currentAI,
    activeTabId,
    autoSend: isAutoSend,
    aiRegistry,
    showWarning,
    openAiWorkspace
  })

  const runClosedTabTeardown = useCallback(
    (tabId: string) => {
      // Two independent teardowns, deliberately not one: dropping the registry
      // entry only stops the messaging / picker pipelines from addressing a tab
      // that no longer exists, while retiring the managed view is what actually
      // closes the main-process `WebContents`. Doing only the former left the
      // renderer process for every closed tab running in the background.
      registerContent(tabId, null)
      void retireManagedView(tabId)
    },
    [registerContent]
  )

  const handleCloseTab = useCallback(
    (tabId: string) => {
      if (!getTabs().some((tab) => tab.id === tabId)) return
      closeTab(tabId)
      // Closing a tab is immediate and final: there is no undo toast, so the
      // cleanup does not wait for a window nobody can use.
      runClosedTabTeardown(tabId)
    },
    [closeTab, getTabs, runClosedTabTeardown]
  )

  const reloadActiveContent = useCallback(() => {
    getContentController()?.reload?.()
  }, [getContentController])

  const tabFocusValue = useMemo<AiTabFocusSliceState>(
    () => ({ activeTabId, currentAI }),
    [activeTabId, currentAI]
  )

  const modelsCatalogValue = useMemo<AiModelsCatalogSliceState>(
    () => ({ enabledModels, favoriteModels, defaultAiModel, aiSites: aiRegistry }),
    [enabledModels, favoriteModels, defaultAiModel, aiRegistry]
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

  return (
    <AiModelsCatalogSliceContext.Provider value={modelsCatalogValue}>
      <AiTabsListContext.Provider value={tabs}>
        <AiTabFocusContext.Provider value={tabFocusValue}>
          <AiViewRequestNonceContext.Provider value={aiViewRequestNonce}>
            <AiSessionUiPrefsSliceContext.Provider value={isAutoSend}>
              <AiContentPresenceContext.Provider value={hasActiveContent}>
                <AiActionsContext.Provider value={actionsValue}>
                  <AiMessagingActionsContext.Provider value={messagingActionsValue}>
                    {isError ? (
                      <div
                        role="alert"
                        className="bg-background flex h-screen w-screen flex-col items-center justify-center gap-3 p-6 text-center"
                      >
                        <p className="text-foreground text-sn-14 font-medium">
                          {t('error_registry_not_loaded')}
                        </p>
                        <Button
                          type="button"
                          variant="outline"
                          className="text-sn-14 h-auto px-4 py-2 md:h-auto"
                          onClick={() => void refetch()}
                        >
                          {t('try_again')}
                        </Button>
                      </div>
                    ) : isRegistryLoaded && isTabsInitialized ? (
                      children
                    ) : null}
                  </AiMessagingActionsContext.Provider>
                </AiActionsContext.Provider>
              </AiContentPresenceContext.Provider>
            </AiSessionUiPrefsSliceContext.Provider>
          </AiViewRequestNonceContext.Provider>
        </AiTabFocusContext.Provider>
      </AiTabsListContext.Provider>
    </AiModelsCatalogSliceContext.Provider>
  )
}

export default AiProvider
