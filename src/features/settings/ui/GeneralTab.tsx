import { useAppearance } from '@app/providers'
import { SettingsTabIcon, SettingsTabIntro } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { Settings02Icon } from '@hugeicons/core-free-icons'
import { memo } from 'react'
import { useTranslation } from 'react-i18next'
import { useShallow } from 'zustand/react/shallow'

import PanelLayoutSettings from './appearance/PanelLayoutSettings'
import SelectionColorSettings from './appearance/SelectionColorSettings'
import ThemeColorSettings from './appearance/ThemeColorSettings'
import LanguageSettings from './general/LanguageSettings'

const GENERAL_ICON = (
  <SettingsTabIcon>
    <AppIcon icon={Settings02Icon} size={20} />
  </SettingsTabIcon>
)

/**
 * The single preferences screen: panel layout, theme/accent colour, selection
 * colour and language. Each block still owns its own store subscription, so
 * merging the former Appearance and Language tabs did not move any persistence
 * here.
 */
const GeneralTab = memo(() => {
  const { selectionColor, setSelectionColor, accentColor, setAccentColor } = useAppearance(
    useShallow((s) => ({
      selectionColor: s.selectionColor,
      setSelectionColor: s.setSelectionColor,
      accentColor: s.accentColor,
      setAccentColor: s.setAccentColor
    }))
  )

  const { t } = useTranslation()

  return (
    <div className="space-y-4 pb-4">
      <SettingsTabIntro icon={GENERAL_ICON} description={t('general_description')} />

      <div className="space-y-4">
        <PanelLayoutSettings />

        <ThemeColorSettings accentColor={accentColor} setAccentColor={setAccentColor} t={t} />

        <SelectionColorSettings
          selectionColor={selectionColor}
          setSelectionColor={setSelectionColor}
          t={t}
        />

        <LanguageSettings />
      </div>
    </div>
  )
})

GeneralTab.displayName = 'GeneralTab'

export default GeneralTab
