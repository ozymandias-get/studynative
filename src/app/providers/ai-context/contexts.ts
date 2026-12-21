import { createContext } from 'react'

import type {
  AiContentHostActions,
  AiContentPresenceState,
  AiContentState,
  AiMessagingActions,
  AiModelActions,
  AiModelsCatalogSliceState,
  AiSessionActions,
  AiSessionUiPrefsSliceState,
  AiTabActions,
  AiTabFocusSliceState,
  Tab
} from '../ai/types'

/** Referansı kararlı sekme, model, oturum ve content-host aksiyonları. */
export type AiActions = AiTabActions &
  AiModelActions &
  AiSessionActions &
  AiContentHostActions &
  AiContentState

export const AiTabsListContext = createContext<Tab[] | null>(null)
export const AiTabFocusContext = createContext<AiTabFocusSliceState | null>(null)
/** Yalnızca `AiViewSurface` tarafından tüketilir — diğer bileşenlerin gereksiz render'ını önler. */
export const AiViewRequestNonceContext = createContext<number | null>(null)
export const AiModelsCatalogSliceContext = createContext<AiModelsCatalogSliceState | null>(null)
export const AiSessionUiPrefsSliceContext = createContext<
  AiSessionUiPrefsSliceState['autoSend'] | null
>(null)
export const AiContentPresenceContext = createContext<
  AiContentPresenceState['hasActiveContent'] | null
>(null)
export const AiActionsContext = createContext<AiActions | null>(null)
export const AiMessagingActionsContext = createContext<AiMessagingActions | null>(null)
