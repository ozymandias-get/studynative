import { cn } from '@shared/lib/uiUtils'

import { forwardRef, type HTMLAttributes, memo } from 'react'

interface ListItemCardProps extends HTMLAttributes<HTMLDivElement> {
  active?: boolean
  interactive?: boolean
}

const ListItemCardInner = forwardRef<HTMLDivElement, ListItemCardProps>(
  (
    {
      className = '',
      children,
      active: isActive = false,
      interactive: isInteractive = true,
      ...props
    },
    ref
  ) => {
    const activeClasses = isActive
      ? 'border-border bg-surface-secondary text-foreground font-medium'
      : 'text-muted'
    const interactiveClasses = isInteractive
      ? 'cursor-pointer motion-normal ease-standard transition-[color,background-color] hover:bg-surface-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus'
      : ''

    return (
      <div
        ref={ref}
        className={cn(
          'border-border bg-surface rounded-lg border',
          interactiveClasses,
          'flex flex-col gap-2 p-3',
          activeClasses,
          className
        )}
        {...props}
      >
        {children}
      </div>
    )
  }
)

ListItemCardInner.displayName = 'ListItemCardInner'

export const ListItemCard = memo(ListItemCardInner)
