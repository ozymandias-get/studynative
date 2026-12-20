import { Kbd } from '@app/components/ui/kbd'
import { cn } from '@shared/lib/uiUtils'
import {
  IconButton,
  Tooltip,
  TooltipContent,
  TooltipTrigger
} from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { Cancel01Icon } from '@hugeicons/core-free-icons'

interface FocusCloseButtonProps extends React.ComponentProps<typeof IconButton> {
  label: string
}

const FocusCloseButton = ({ label, className, ...rest }: FocusCloseButtonProps) => {
  return (
    <div className="flex shrink-0 items-center">
      {/* The visible tooltip names the only exit control in focus mode; the
          aria-label alone left sighted mouse users guessing. The Esc hint in
          the header disappears after two seconds, so the tooltip keeps the
          shortcut discoverable on the persistent close button. */}
      <Tooltip>
        <TooltipTrigger asChild>
          <IconButton
            type="button"
            size="default"
            variant="outline"
            aria-label={label}
            className={cn(
              'border-border bg-surface text-muted hover:text-foreground hover:bg-default border',
              className
            )}
            {...rest}
          >
            <AppIcon icon={Cancel01Icon} size={16} aria-hidden="true" />
          </IconButton>
        </TooltipTrigger>
        <TooltipContent className="flex items-center gap-1.5">
          <span>{label}</span>
          <Kbd size="xs">Esc</Kbd>
        </TooltipContent>
      </Tooltip>
    </div>
  )
}

export default FocusCloseButton
