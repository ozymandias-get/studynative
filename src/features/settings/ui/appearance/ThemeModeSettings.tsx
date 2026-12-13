import { useAppearance } from '@app/providers'
import { THEME_MODES, type ThemeMode } from '@shared/stores/appearanceStore'
import { SettingsSection } from '@shared/ui/components/primitives'
import { AppIcon, type IconSvgElement } from '@ui/components/Icons'

import { ComputerIcon, Moon02Icon, PaintBoardIcon, Sun02Icon } from '@hugeicons/core-free-icons'
import { memo } from 'react'
import { useTranslation } from 'react-i18next'
import { useShallow } from 'zustand/react/shallow'

import { AppearanceModeToggleGroup } from './AppearanceModeToggleGroup'

const THEME_ICONS: Record<ThemeMode, IconSvgElement> = {
  dark: Moon02Icon,
  light: Sun02Icon,
  system: ComputerIcon
}

const THEME_LABEL_KEYS: Record<ThemeMode, string> = {
  dark: 'theme_dark',
  light: 'theme_light',
  system: 'theme_system'
}

/**
 * Theme switch. `system` follows the OS; `dark` is the product default and the
 * value new installs start with, so an existing dark-only user sees no change
 * until they pick another mode.
 */
const ThemeModeSettings = memo(function ThemeModeSettings() {
  const { themeMode, setThemeMode } = useAppearance(
    useShallow((s) => ({
      themeMode: s.themeMode,
      setThemeMode: s.setThemeMode
    }))
  )
  const { t } = useTranslation()

  return (
    <SettingsSection
      icon={<AppIcon icon={PaintBoardIcon} size={16} />}
      title={t('theme_mode')}
      detail={t('theme_mode_desc')}
    >
      <AppearanceModeToggleGroup
        modes={THEME_MODES}
        icons={THEME_ICONS}
        labelKeys={THEME_LABEL_KEYS}
        selectedMode={themeMode ?? 'dark'}
        onModeChange={(mode) => setThemeMode?.(mode)}
      />
    </SettingsSection>
  )
})

ThemeModeSettings.displayName = 'ThemeModeSettings'

export default ThemeModeSettings
