import { cn } from '@shared/lib/uiUtils'
import { AppIcon } from '@ui/components/Icons'

import { Tick02Icon } from '@hugeicons/core-free-icons'
import * as React from 'react'

interface MenuSurfaceProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'role'> {
  className?: string
  /**
   * ARIA role for the surface. Defaults to `"menu"`; override it when the
   * surface is used as a non-menu popover (e.g. `"dialog"` for a tab list
   * with multiple interactive controls per row) or pass `null` to keep it
   * a plain styled container.
   */
  role?: React.AriaRole | null
}

const MenuSurface = React.forwardRef<HTMLDivElement, MenuSurfaceProps>(function MenuSurface(
  { className, role = 'menu', ...props },
  ref
) {
  return (
    <div
      role={role ?? undefined}
      ref={ref}
      data-slot="menu-surface"
      data-escape-owned=""
      className={cn(
        'z-dropdown animate-surface-in border-border bg-overlay text-overlay-foreground shadow-overlay rounded-xl border p-1',
        className
      )}
      {...props}
    />
  )
})

interface MenuItemProps extends React.ComponentProps<'button'> {
  danger?: boolean
  /** Toggle state: renders a menuitemcheckbox with aria-checked and a check mark. */
  checked?: boolean
  icon?: React.ReactNode
  shortcut?: string
}

function MenuItem({
  className,
  danger: isDanger,
  checked,
  icon,
  shortcut,
  children,
  ...props
}: MenuItemProps) {
  const isCheckable = checked !== undefined
  return (
    <button
      role={isCheckable ? 'menuitemcheckbox' : 'menuitem'}
      aria-checked={isCheckable ? checked : undefined}
      type="button"
      data-slot="menu-item"
      data-checked={isCheckable ? (checked ? 'true' : 'false') : undefined}
      className={cn(
        'text-sn-12 flex min-h-8 w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start font-medium transition-colors',
        'hover:bg-default focus-visible:ring-focus focus-visible:ring-2 focus-visible:outline-none',
        'disabled:cursor-not-allowed disabled:opacity-50',
        isDanger ? 'text-danger hover:bg-danger-soft' : 'text-foreground',
        className
      )}
      {...props}
    >
      {icon && (
        <span
          aria-hidden="true"
          className={cn(
            'shrink-0 [&>svg]:size-3.5 [&>svg]:shrink-0',
            isDanger ? 'text-danger' : 'text-muted'
          )}
        >
          {icon}
        </span>
      )}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {isCheckable && checked && (
        <AppIcon icon={Tick02Icon} size={14} className="text-accent shrink-0" aria-hidden />
      )}
      {shortcut && (
        <kbd
          dir="ltr"
          className="text-sn-10 border-border bg-default text-muted shrink-0 rounded border px-1.5 py-0.5 font-mono"
        >
          {shortcut}
        </kbd>
      )}
    </button>
  )
}

function MenuSeparator({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div role="separator" className={cn('bg-border mx-1.5 my-1 h-px', className)} {...props} />
}

export { MenuItem, MenuSeparator, MenuSurface }
