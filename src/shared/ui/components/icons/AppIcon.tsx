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

function hasText(value: unknown): boolean {
  return typeof value === 'string' && value.trim().length > 0
}

/**
 * Shared Hugeicons Stroke Rounded wrapper.
 * Enforces the project default strokeWidth (1.8), defaults to `aria-hidden="true"`
 * when the icon has no accessible name, and forwards SVG refs and attributes.
 *
 * An `aria-label` or `aria-labelledby` makes the icon meaningful, so it also gets
 * `role="img"` and is no longer hidden. An explicit `aria-hidden` always wins.
 */
export const AppIcon = forwardRef<SVGSVGElement, AppIconProps>(
  ({ size = 16, strokeWidth = ICON_DEFAULT_STROKE_WIDTH, ...rest }, ref) => {
    const hasAccessibleName = hasText(rest['aria-label']) || hasText(rest['aria-labelledby'])
    const ariaHidden = rest['aria-hidden'] ?? (hasAccessibleName ? undefined : true)
    const role = rest.role ?? (hasAccessibleName ? 'img' : undefined)
    return (
      <HugeiconsIcon
        ref={ref}
        size={size}
        strokeWidth={strokeWidth}
        aria-hidden={ariaHidden}
        role={role}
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
