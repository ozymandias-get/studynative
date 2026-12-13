import { HugeiconsIcon, type HugeiconsIconProps, type IconSvgElement } from '@hugeicons/react'
import { forwardRef } from 'react'

import {
  ICON_DEFAULT_STROKE_WIDTH,
  ICON_SIZE_PX,
  ICON_VARIANT_STROKE_WIDTHS,
  type IconProps,
  resolveIconClasses
} from './iconProps'

export type { IconSvgElement }

export interface AppIconProps extends Omit<HugeiconsIconProps, 'strokeWidth' | 'size'> {
  icon: IconSvgElement
  size?: number | string
  strokeWidth?: number
}

/**
 * Shared Hugeicons Stroke Rounded wrapper.
 * Enforces the project default strokeWidth (1.8), defaults to `aria-hidden="true"`
 * when no `aria-label` is provided, and forwards SVG refs and attributes.
 */
export const AppIcon = forwardRef<SVGSVGElement, AppIconProps>(
  ({ size = 16, strokeWidth = ICON_DEFAULT_STROKE_WIDTH, ...rest }, ref) => {
    const ariaHidden = rest['aria-hidden'] ?? (rest['aria-label'] ? undefined : true)
    return (
      <HugeiconsIcon
        ref={ref}
        size={size}
        strokeWidth={strokeWidth}
        aria-hidden={ariaHidden}
        {...rest}
      />
    )
  }
)

AppIcon.displayName = 'AppIcon'

/**
 * Adapts an `IconSvgElement` to the legacy `IconProps` token contract
 * (`size: 'xs' | 'sm' | 'default' | 'lg'`, `variant: 'default' | 'subtle'`).
 */
export function TokenHugeIcon({
  icon,
  size = 'default',
  variant = 'default',
  strokeWidth,
  className,
  style
}: IconProps & { icon: IconSvgElement }) {
  const numericStroke =
    strokeWidth !== undefined ? Number(strokeWidth) : ICON_VARIANT_STROKE_WIDTHS[variant]
  return (
    <AppIcon
      icon={icon}
      size={ICON_SIZE_PX[size]}
      strokeWidth={Number.isNaN(numericStroke) ? ICON_DEFAULT_STROKE_WIDTH : numericStroke}
      className={resolveIconClasses(size, className)}
      style={style}
    />
  )
}
