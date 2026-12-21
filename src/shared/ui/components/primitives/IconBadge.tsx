import { cn } from '@shared/lib/uiUtils'

import type { ElementType } from 'react'

interface IconBadgeProps {
  icon: ElementType
  variant?: 'primary' | 'success' | 'warning' | 'danger' | 'info' | 'ghost'
  size?: 'sm' | 'md' | 'lg' | 'xl'
  className?: string
}

const SIZE_CLASSES = {
  sm: 'size-6 rounded-md',
  md: 'size-10 rounded-xl',
  lg: 'size-12 rounded-2xl',
  xl: 'size-16 rounded-2xl'
}

const ICON_SIZE_CLASSES = {
  sm: 'size-3.5',
  md: 'size-5',
  lg: 'size-6',
  xl: 'size-8'
}

const ACCENT_VARIANT_CLASSES = 'border-accent/25 bg-default-soft text-accent'

const VARIANT_CLASSES = {
  primary: ACCENT_VARIANT_CLASSES,
  // Text on a soft status fill uses the matching `*-soft-foreground` token:
  // the full status hue is a fill colour and measures below 4.5:1 as text on
  // its own 15% tint.
  success: 'border-success/25 bg-success-soft text-success-soft-foreground',
  warning: 'border-warning/25 bg-warning-soft text-warning-soft-foreground',
  danger: 'border-danger/25 bg-danger-soft text-danger-soft-foreground',
  info: ACCENT_VARIANT_CLASSES,
  ghost: 'border-border bg-default text-muted'
}

export const IconBadge = ({
  icon: Icon,
  variant = 'primary',
  size = 'md',
  className
}: IconBadgeProps) => {
  return (
    <div
      className={cn(
        'flex shrink-0 items-center justify-center border',
        SIZE_CLASSES[size],
        VARIANT_CLASSES[variant],
        className
      )}
    >
      <Icon className={ICON_SIZE_CLASSES[size]} />
    </div>
  )
}
