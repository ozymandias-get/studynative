import { useAppearance } from '@app/providers'
import { AppIcon } from '@ui/components/Icons'

import { HighlighterIcon } from '@hugeicons/core-free-icons'
import { memo } from 'react'
import { useShallow } from 'zustand/react/shallow'

import ColorSettingSection from './ColorSettingSection'

interface SelectionColorSettingsProps {
  t: (key: string) => string
}

const SelectionColorSettings = memo(({ t }: SelectionColorSettingsProps) => {
  const { selectionColor, setSelectionColor } = useAppearance(
    useShallow((s) => ({
      selectionColor: s.selectionColor,
      setSelectionColor: s.setSelectionColor
    }))
  )

  return (
    <ColorSettingSection
      icon={<AppIcon icon={HighlighterIcon} className="h-4 w-4" />}
      title={t('selection_color_settings')}
      detail={t('selection_color_desc')}
      colorLabel={t('select_color')}
      color={selectionColor}
      onChange={setSelectionColor}
      previewHint={t('selection_color_preview_hint')}
    />
  )
})

SelectionColorSettings.displayName = 'SelectionColorSettings'
export default SelectionColorSettings
