import { HugeiconsIcon, type HugeiconsIconProps, type IconSvgElement } from '@hugeicons/react'
import { forwardRef } from 'react'

const DEFAULT_ICON_STROKE_WIDTH = 1.8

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
  ({ size = 16, strokeWidth = DEFAULT_ICON_STROKE_WIDTH, ...rest }, ref) => {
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
