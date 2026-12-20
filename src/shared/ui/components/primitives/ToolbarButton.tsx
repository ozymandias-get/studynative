import { cn } from '@shared/lib/uiUtils'
import { AppIcon, type IconSvgElement } from '@shared/ui/components/Icons'

import { ToggleButton } from '@heroui/react'
import {
  type AriaAttributes,
  type ElementType,
  forwardRef,
  useCallback,
  useLayoutEffect,
  useRef
} from 'react'

import { IconButton, type IconButtonSize } from './icon-button'
import { Tooltip, TooltipContent, TooltipTrigger } from './tooltip'

interface ToolbarButtonProps {
  onClick?: () => void
  icon: ElementType | IconSvgElement
  tooltip?: string
  /**
   * Real pressed state. Omit it for one-shot actions (reload, pin, overflow):
   * those stay plain buttons instead of pretending to be toggles.
   */
  isActive?: boolean
  className?: string
  disabled?: boolean
  /** Control size contract: `compact` = 28px (dense toolbars), `default` = 32px. */
  size?: IconButtonSize
  tooltipSide?: 'top' | 'right' | 'bottom' | 'left'
  tooltipAvoidCollisions?: boolean
  'aria-expanded'?: boolean
  'aria-haspopup'?: AriaAttributes['aria-haspopup']
  'aria-controls'?: string
}

function isIconSvgElement(icon: ElementType | IconSvgElement): icon is IconSvgElement {
  return Array.isArray(icon)
}

export const ToolbarButton = forwardRef<HTMLButtonElement, ToolbarButtonProps>(
  (
    {
      onClick,
      icon,
      tooltip,
      isActive,
      className,
      disabled: isDisabled = false,
      size = 'default',
      tooltipSide,
      tooltipAvoidCollisions: shouldTooltipAvoidCollisions,
      'aria-expanded': ariaExpanded,
      'aria-haspopup': ariaHasPopup,
      'aria-controls': ariaControls
    },
    ref
  ) => {
    const isToggle = isActive !== undefined
    const toggleRef = useRef<HTMLButtonElement | null>(null)
    const setToggleRef = useCallback(
      (node: HTMLButtonElement | null) => {
        toggleRef.current = node
        if (typeof ref === 'function') ref(node)
        else if (ref) ref.current = node
      },
      [ref]
    )

    useLayoutEffect(() => {
      if (!isToggle) return
      const node = toggleRef.current
      if (!node) return
      const attributes: Array<[string, string | boolean | undefined]> = [
        ['aria-expanded', ariaExpanded],
        ['aria-haspopup', ariaHasPopup],
        ['aria-controls', ariaControls]
      ]
      for (const [name, value] of attributes) {
        if (value === undefined) node.removeAttribute(name)
        else node.setAttribute(name, value === true ? 'true' : String(value))
      }
    })

    const controlSize = size === 'compact' ? 'size-7 md:size-7' : 'size-8 md:size-8'
    const iconSize = size === 'compact' ? 14 : 16
    const iconElement = isIconSvgElement(icon) ? (
      <AppIcon icon={icon} size={iconSize} />
    ) : (
      (() => {
        const Icon = icon
        return <Icon className={size === 'compact' ? 'size-3.5' : 'size-4'} />
      })()
    )

    const content = isToggle ? (
      <ToggleButton
        ref={setToggleRef}
        isIconOnly
        isSelected={isActive}
        isDisabled={isDisabled}
        variant={isActive ? 'default' : 'ghost'}
        onChange={() => onClick?.()}
        aria-label={tooltip}
        aria-expanded={ariaExpanded}
        aria-haspopup={ariaHasPopup}
        aria-controls={ariaControls}
        className={cn(
          'inline-flex shrink-0 items-center justify-center rounded-md p-0 [&>svg]:m-0',
          controlSize,
          !isActive && 'text-muted hover:text-foreground',
          className
        )}
      >
        {iconElement}
      </ToggleButton>
    ) : (
      <IconButton
        ref={ref}
        type="button"
        size={size}
        variant="ghost"
        onClick={onClick}
        disabled={isDisabled}
        aria-label={tooltip}
        aria-expanded={ariaExpanded}
        aria-haspopup={ariaHasPopup}
        aria-controls={ariaControls}
        className={cn(
          'text-muted hover:text-foreground',
          ariaExpanded === true && 'bg-default text-foreground',
          className
        )}
      >
        {iconElement}
      </IconButton>
    )

    if (!tooltip) {
      return content
    }

    return (
      <Tooltip>
        <TooltipTrigger asChild>{content}</TooltipTrigger>
        <TooltipContent side={tooltipSide} shouldFlip={shouldTooltipAvoidCollisions}>
          {tooltip}
        </TooltipContent>
      </Tooltip>
    )
  }
)

ToolbarButton.displayName = 'ToolbarButton'
