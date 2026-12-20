import { Button } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { Add01Icon, Cancel01Icon } from '@hugeicons/core-free-icons'
import { memo } from 'react'

interface SettingsAddToggleButtonProps {
  expanded: boolean
  addLabel: string
  cancelLabel: string
  onToggle: () => void
}

function SettingsAddToggleButton({
  expanded: isExpanded,
  addLabel,
  cancelLabel,
  onToggle
}: SettingsAddToggleButtonProps) {
  return (
    <Button
      type="button"
      onClick={onToggle}
      variant={isExpanded ? 'ghost' : 'default'}
      size="sm"
      aria-expanded={isExpanded}
      className="gap-1.5"
    >
      {isExpanded ? (
        <>
          <AppIcon icon={Cancel01Icon} size={14} />
          <span>{cancelLabel}</span>
        </>
      ) : (
        <>
          <AppIcon icon={Add01Icon} size={14} />
          <span>{addLabel}</span>
        </>
      )}
    </Button>
  )
}

export default memo(SettingsAddToggleButton)
