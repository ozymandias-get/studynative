import { Globe02Icon } from '@hugeicons/core-free-icons'

import { AppIcon } from '../AppIcon'
import type { BrandIconProps } from '../brandIconProps'

export default function AiBrandIcon({
  className = 'w-5 h-5',
  strokeWidth = 1.5,
  style
}: BrandIconProps & { strokeWidth?: number }) {
  return (
    <AppIcon icon={Globe02Icon} className={className} strokeWidth={strokeWidth} style={style} />
  )
}
