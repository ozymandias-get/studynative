import { useAppearance } from '@app/providers'
import { getAccentForegroundColor } from '@shared/lib/uiUtils'
import { AppIcon } from '@ui/components/Icons'

import { PaintBoardIcon } from '@hugeicons/core-free-icons'
import { memo } from 'react'
import { useShallow } from 'zustand/react/shallow'

import ColorSettingSection from './ColorSettingSection'

interface ThemeColorSettingsProps {
  t: (key: string) => string
}

const ThemeColorSettings = memo(({ t }: ThemeColorSettingsProps) => {
  const { accentColor, setAccentColor } = useAppearance(
    useShallow((s) => ({
      accentColor: s.accentColor,
      setAccentColor: s.setAccentColor
    }))
  )

  return (
    <ColorSettingSection
      icon={<AppIcon icon={PaintBoardIcon} size={16} />}
      title={t('theme_color_settings')}
      detail={t('theme_color_desc')}
      colorLabel={t('theme_color_select')}
      color={accentColor}
      onChange={setAccentColor}
      previewHint={t('theme_color_preview_hint')}
      previewForegroundColor={getAccentForegroundColor(accentColor)}
    />
  )
})

ThemeColorSettings.displayName = 'ThemeColorSettings'
export default ThemeColorSettings
