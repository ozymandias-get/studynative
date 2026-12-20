import type { PdfTab } from '@features/pdf/hooks/types'

import { MenuItem, MenuSurface } from '@app/components/ui/menu'
import { useMenuKeyboardNavigation } from '@app/components/ui/useMenuKeyboardNavigation'
import { useContextMenuPosition, useNativeViewOcclusion } from '@shared/hooks'
import { TabContextMenuShell } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { Cancel01Icon } from '@hugeicons/core-free-icons'
import { memo, type RefObject, useRef } from 'react'
import { useTranslation } from 'react-i18next'

interface TabContextMenuProps {
  contextMenu: { tabId: string; x: number; y: number } | null
  tab: PdfTab | undefined
  onCloseTab: (tabId: string) => void
  onDismiss: () => void
  triggerRef?: RefObject<HTMLElement | null>
}

function TabContextMenu({
  contextMenu,
  tab,
  onCloseTab,
  onDismiss,
  triggerRef
}: TabContextMenuProps) {
  const { t } = useTranslation()
  const menuRef = useRef<HTMLDivElement>(null)
  const setMenuRef = useMenuKeyboardNavigation(menuRef, { onClose: onDismiss, triggerRef })
  // A drive tab renders a managed view under this strip; centering it at the
  // pointer keeps the normal viewport collision clamp from pushing it above
  // the strip or over the cursor.
  const position = useContextMenuPosition(contextMenu, menuRef)
  // A Drive tab renders a managed native view under the strip; release it while
  // the menu is open so it cannot paint above the portalled menu surface.
  useNativeViewOcclusion(Boolean(contextMenu && tab), 'pdf')

  if (!contextMenu || !tab) return null

  return (
    <TabContextMenuShell
      contextMenu={contextMenu}
      position={position}
      setMenuRef={setMenuRef}
      id="tab-context-menu"
    >
      <MenuSurface className="min-w-[160px]">
        <MenuItem
          danger
          icon={<AppIcon icon={Cancel01Icon} size={16} className="text-danger" />}
          onClick={() => {
            onCloseTab(tab.id)
            onDismiss()
          }}
        >
          {t('tab_close', { defaultValue: 'Close' })}
        </MenuItem>
      </MenuSurface>
    </TabContextMenuShell>
  )
}

export default memo(TabContextMenu)
