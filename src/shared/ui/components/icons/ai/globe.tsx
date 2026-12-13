import { Globe02Icon } from '@hugeicons/core-free-icons'

import { TokenHugeIcon } from '../AppIcon'
import type { IconProps } from '../iconProps'

export default function AiBrandIcon({
  className = 'w-5 h-5',
  strokeWidth = 1.5,
  style
}: IconProps) {
  return (
    <TokenHugeIcon
      icon={Globe02Icon}
      className={className}
      strokeWidth={strokeWidth}
      style={style}
    />
  )
}
