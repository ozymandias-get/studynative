import { MenuItem, MenuSurface } from '@app/components/ui/menu'
import { useMenuKeyboardNavigation } from '@app/components/ui/useMenuKeyboardNavigation'
import type { Tab } from '@app/providers/ai-context'
import { useContextMenuPosition, useNativeViewOcclusion } from '@shared/hooks'
import { TabContextMenuShell } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { Cancel01Icon } from '@hugeicons/core-free-icons'
import { memo, type RefObject } from 'react'

import type { ContextMenuState } from './types'

interface AiTabContextMenuProps {
  contextMenu: ContextMenuState | null
  contextMenuTab?: Tab
  /** Kept for callers; the last remaining tab can be closed from the menu too. */
  tabsCount?: number
  contextMenuRef: RefObject<HTMLDivElement | null>
  triggerRef?: RefObject<HTMLElement | null>
  tr: (key: string, fallback: string) => string
  onCloseTab: (tabId: string) => void
  onDismiss: () => void
}

function AiTabContextMenu({
  contextMenu,
  contextMenuTab,
  contextMenuRef,
  triggerRef,
  tr,
  onCloseTab,
  onDismiss
}: AiTabContextMenuProps) {
  const setContextMenuRef = useMenuKeyboardNavigation(contextMenuRef, {
    onClose: onDismiss,
    triggerRef
  })
  // The strip is the topmost DOM row, but the menu may extend below it. Release
  // the AI managed view while the menu is open so the native page cannot paint
  // over the menu surface.
  useNativeViewOcclusion(Boolean(contextMenu && contextMenuTab), 'ai')
  const position = useContextMenuPosition(contextMenu, contextMenuRef)

  if (!contextMenu || !contextMenuTab) {
    return null
  }

  return (
    <TabContextMenuShell
      contextMenu={contextMenu}
      position={position}
      setMenuRef={setContextMenuRef}
    >
      <MenuSurface className="min-w-[160px]">
        <MenuItem
          danger
          icon={<AppIcon icon={Cancel01Icon} size={16} className="text-danger" />}
          onClick={() => {
            onCloseTab(contextMenuTab.id)
            onDismiss()
          }}
        >
          {tr('tab_close', 'Close')}
        </MenuItem>
      </MenuSurface>
    </TabContextMenuShell>
  )
}

export default memo(AiTabContextMenu)
