import {
  useAiModelActions,
  useAiModelsCatalog,
  useAiTabsSliceState
} from '@app/providers/ai-context'
import { useGridDragReorder } from '@shared/hooks/useGridDragReorder'

import { useCallback, useMemo, useRef, useState } from 'react'

import { mergeOrderedIds } from '../model/home'
import { useAiHomeLayout } from './useAiHomeLayout'

export function useAiHomeState() {
  const { tabs, activeTabId } = useAiTabsSliceState()
  const { aiSites = {}, enabledModels = [], favoriteModels = [] } = useAiModelsCatalog()
  const { setEnabledModels, setFavoriteModels, toggleFavoriteModel } = useAiModelActions()
  const pageRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const layout = useAiHomeLayout(contentRef)
  const enabledModelsRef = useRef(enabledModels)
  enabledModelsRef.current = enabledModels
  const favoriteModelsRef = useRef(favoriteModels)
  favoriteModelsRef.current = favoriteModels

  const enabledModelsSet = useMemo(() => new Set(enabledModels), [enabledModels])

  const modelIds = useMemo(
    () =>
      mergeOrderedIds(
        [...enabledModelsSet].filter((id) => Boolean(aiSites[id])),
        Object.keys(aiSites)
      ),
    [aiSites, enabledModelsSet]
  )

  const [customModelOrder, setCustomModelOrder] = useState<string[]>([])

  const resolvedModelOrder = useMemo(
    () => mergeOrderedIds(customModelOrder, modelIds),
    [customModelOrder, modelIds]
  )

  // Model ids of open tabs. Memoized so the Set keeps its reference while
  // `tabs` is unchanged; a new `tabs` array rebuilds it.
  const activeModelIds = useMemo(() => new Set(tabs.map((tab) => tab.modelId)), [tabs])

  const handleModelReorder = useCallback(
    (newOrder: string[]) => {
      setCustomModelOrder(newOrder)
      const current = enabledModelsRef.current
      const currentSet = new Set(current)
      const newOrderSet = new Set(newOrder)
      // Reordering the catalogue must never switch on its disabled entries.
      setEnabledModels([
        ...newOrder.filter((id) => currentSet.has(id)),
        ...current.filter((id) => !newOrderSet.has(id))
      ])
    },
    [setEnabledModels]
  )

  const modelDrag = useGridDragReorder(resolvedModelOrder, handleModelReorder)
  const favoriteOrder = useMemo(
    () => favoriteModels.filter((id) => enabledModelsSet.has(id) && Boolean(aiSites[id])),
    [favoriteModels, enabledModelsSet, aiSites]
  )
  const favoriteModelIds = useMemo(() => new Set(favoriteModels), [favoriteModels])
  const enabledModelOrder = useMemo(
    () => resolvedModelOrder.filter((id) => enabledModelsSet.has(id) && Boolean(aiSites[id])),
    [resolvedModelOrder, enabledModelsSet, aiSites]
  )
  const handleFavoriteReorder = useCallback(
    (order: string[]) => {
      const current = favoriteModelsRef.current
      const uniqueOrder = [...new Set(order)]
      const orderedSet = new Set(uniqueOrder)
      setFavoriteModels([...uniqueOrder, ...current.filter((id) => !orderedSet.has(id))])
    },
    [setFavoriteModels]
  )
  const favoriteDrag = useGridDragReorder(favoriteOrder, handleFavoriteReorder)
  const enableModel = useCallback(
    (id: string) => {
      if (!Object.hasOwn(aiSites, id) || !aiSites[id]) return
      const current = enabledModelsRef.current
      if (!current.includes(id)) {
        const next = [...current, id]
        enabledModelsRef.current = next
        setEnabledModels(next)
      }
    },
    [aiSites, setEnabledModels]
  )

  // Memoize the entire return to prevent consumers (AiHomePage) from
  // re-rendering when AiContext values change but the derived state
  // hasn't actually changed. Without this, every aiViewRequestNonce
  // change at the context level propagates through useAiTabsSliceState
  // into useAiHomeState and creates a new return object.
  return useMemo(
    () => ({
      activeModelIds,
      activeTabId,
      aiSites,
      enableModel,
      enabledModelOrder,
      favoriteModelIds,
      favoriteOrder,
      favoriteDrag,
      cardColumns: layout.cardColumns,
      contentRef,
      isCompact: layout.isCompact,
      modelDrag,
      modelOrder: resolvedModelOrder,
      pageRef,
      tabs,
      toggleFavoriteModel
    }),
    [
      activeModelIds,
      activeTabId,
      aiSites,
      enableModel,
      enabledModelOrder,
      favoriteModelIds,
      favoriteOrder,
      favoriteDrag,
      layout.cardColumns,
      layout.isCompact,
      modelDrag,
      resolvedModelOrder,
      tabs,
      toggleFavoriteModel
    ]
  )
}
