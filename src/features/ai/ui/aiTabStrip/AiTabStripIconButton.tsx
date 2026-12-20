import { ToolbarButton } from '@shared/ui/components/primitives'
import { AppIcon, type IconSvgElement } from '@ui/components/Icons'

import { memo, useMemo } from 'react'

interface AiTabStripIconButtonProps {
  disabled?: boolean
  icon: IconSvgElement
  title: string
  tooltipSide?: 'top' | 'right' | 'bottom' | 'left'
  onClick: () => void
}

const AiTabStripIconButton = memo(function AiTabStripIconButton({
  disabled: isDisabled,
  icon,
  title,
  tooltipSide = 'top',
  onClick
}: AiTabStripIconButtonProps) {
  const IconElement = useMemo(
    () =>
      function TabStripHugeIcon({ className }: { className?: string }) {
        return <AppIcon icon={icon} size={16} className={className} />
      },
    [icon]
  )

  return (
    <div className="flex shrink-0">
      <ToolbarButton
        icon={IconElement}
        disabled={isDisabled}
        size="compact"
        tooltip={title}
        tooltipSide={tooltipSide}
        onClick={onClick}
      />
    </div>
  )
})

export default AiTabStripIconButton
