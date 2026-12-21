import { MenuItem, MenuSurface } from '@app/components/ui/menu'
import { useMenuKeyboardNavigation } from '@app/components/ui/useMenuKeyboardNavigation'
import { useContextMenuPosition, useNativeViewOcclusion } from '@shared/hooks'
import { TabContextMenuShell } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { Cancel01Icon } from '@hugeicons/core-free-icons'
import { memo, type RefObject } from 'react'

interface TabCloseContextMenuProps {
  contextMenu: { tabId: string; x: number; y: number } | null
  tabId?: string
  contextMenuRef: RefObject<HTMLDivElement | null>
  triggerRef?: RefObject<HTMLElement | null>
  closeLabel: string
  occlusionTarget: 'pdf' | 'ai'
  id?: string
  onCloseTab: (tabId: string) => void
  onDismiss: () => void
}

const TabCloseContextMenu = memo(function TabCloseContextMenu({
  contextMenu,
  tabId,
  contextMenuRef,
  triggerRef,
  closeLabel,
  occlusionTarget,
  id,
  onCloseTab,
  onDismiss
}: TabCloseContextMenuProps) {
  const setMenuRef = useMenuKeyboardNavigation(contextMenuRef, {
    onClose: onDismiss,
    triggerRef
  })
  useNativeViewOcclusion(Boolean(contextMenu && tabId), occlusionTarget)
  const position = useContextMenuPosition(contextMenu, contextMenuRef)

  if (!contextMenu || !tabId) return null

  return (
    <TabContextMenuShell
      contextMenu={contextMenu}
      position={position}
      setMenuRef={setMenuRef}
      id={id}
    >
      <MenuSurface className="min-w-[160px]">
        <MenuItem
          danger
          icon={<AppIcon icon={Cancel01Icon} size={16} className="text-danger" />}
          onClick={() => {
            onCloseTab(tabId)
            onDismiss()
          }}
        >
          {closeLabel}
        </MenuItem>
      </MenuSurface>
    </TabContextMenuShell>
  )
})

export { TabCloseContextMenu }
