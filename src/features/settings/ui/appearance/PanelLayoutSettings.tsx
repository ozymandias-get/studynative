import { useAppearance } from '@app/providers'
import { SettingsSection } from '@shared/ui/components/primitives'
import { AppIcon, type IconSvgElement } from '@ui/components/Icons'

import { LayoutPanelLeftIcon, LayoutTwoColumnIcon } from '@hugeicons/core-free-icons'
import { memo } from 'react'
import { useTranslation } from 'react-i18next'
import { useShallow } from 'zustand/react/shallow'

import { AppearanceModeToggleGroup } from './AppearanceModeToggleGroup'

const LAYOUT_MODES = ['pdf-ai', 'ai-pdf'] as const
type LayoutMode = (typeof LAYOUT_MODES)[number]

const LAYOUT_LABEL_KEYS: Record<LayoutMode, string> = {
  'pdf-ai': 'panel_layout_pdf_left',
  'ai-pdf': 'panel_layout_ai_left'
}

const LAYOUT_ICONS: Record<LayoutMode, IconSvgElement> = {
  'pdf-ai': LayoutPanelLeftIcon,
  'ai-pdf': LayoutTwoColumnIcon
}

/**
 * Panel arrangement moved here when the floating dock was removed. The store
 * keeps the same persisted `isLayoutSwapped` value, so the choice survives a
 * restart and the existing window-edge/native-bounds behaviour is unchanged.
 */
const PanelLayoutSettings = memo(function PanelLayoutSettings() {
  const { isLayoutSwapped, setIsLayoutSwapped } = useAppearance(
    useShallow((s) => ({
      isLayoutSwapped: s.isLayoutSwapped,
      setIsLayoutSwapped: s.setIsLayoutSwapped
    }))
  )
  const { t } = useTranslation()

  const selectedMode: LayoutMode = isLayoutSwapped ? 'ai-pdf' : 'pdf-ai'

  return (
    <SettingsSection
      icon={<AppIcon icon={LayoutTwoColumnIcon} size={16} />}
      title={t('panel_layout')}
      detail={t('panel_layout_desc')}
    >
      <AppearanceModeToggleGroup
        modes={LAYOUT_MODES}
        icons={LAYOUT_ICONS}
        labelKeys={LAYOUT_LABEL_KEYS}
        selectedMode={selectedMode}
        onModeChange={(mode) => setIsLayoutSwapped(mode === 'ai-pdf')}
      />
    </SettingsSection>
  )
})

PanelLayoutSettings.displayName = 'PanelLayoutSettings'

export default PanelLayoutSettings
