import { cn } from '@shared/lib/uiUtils'

import { Kbd as HeroKbd, Tooltip as HeroTooltip } from '@heroui/react'
import * as React from 'react'

type PropBag = Record<string, unknown>

/** Calls chained event handlers in registration order with the same event. */
function chainEventHandlers(first: unknown, second: unknown): (...args: unknown[]) => void {
  return (...args: unknown[]) => {
    if (typeof first === 'function') (first as (...values: unknown[]) => void)(...args)
    if (typeof second === 'function') (second as (...values: unknown[]) => void)(...args)
  }
}

/** Assigns a ref value to every callback/object ref it is given. */
function mergeRefs<T>(...refs: Array<React.Ref<T> | undefined>): React.RefCallback<T> {
  return (value: T | null) => {
    for (const ref of refs) {
      if (typeof ref === 'function') ref(value)
      else if (ref) (ref as React.MutableRefObject<T | null>).current = value
    }
  }
}

/**
 * Merges trigger props from React Aria with the child's own props. Event
 * handlers and class names compose; later plain values win, like React Aria's
 * `mergeProps`, without pulling in a second bundle entry for two helpers.
 */
function mergeProps(...sources: PropBag[]): PropBag {
  const result: PropBag = { ...sources[0] }
  for (const props of sources.slice(1)) {
    for (const key in props) {
      const first = result[key]
      const second = props[key]
      const isEventHandler =
        typeof first === 'function' &&
        typeof second === 'function' &&
        key.startsWith('on') &&
        key.charCodeAt(2) >= 65 &&
        key.charCodeAt(2) <= 90
      if (isEventHandler) {
        result[key] = chainEventHandlers(first, second)
      } else if (
        (key === 'className' || key === 'UNSAFE_className') &&
        typeof first === 'string' &&
        typeof second === 'string'
      ) {
        result[key] = cn(first, second)
      } else if (key === 'id' && first && second) {
        result[key] = second
      } else if (key === 'ref' && first && second) {
        result[key] = mergeRefs(first as React.Ref<unknown>, second as React.Ref<unknown>)
      } else {
        result[key] = second !== undefined ? second : first
      }
    }
  }
  return result
}

/**
 * Tooltip layer.
 *
 * HeroUI's tooltip owns placement, delay, focus/hover wiring and the accessible
 * `role="tooltip"` relationship. This wrapper adds the two things the Electron
 * app needs on top:
 *
 *  1. A global dismissal net. A tooltip trigger can disappear (tab close, an
 *     LRU-evicted native panel, a re-layout) without ever delivering
 *     `pointerleave`, and a native `WebContentsView` composites above the DOM
 *     so the pointer can cross into it and never come back. Every open tooltip
 *     therefore registers a closer and one shared set of document listeners
 *     closes them on the next real interaction.
 *  2. The shared compound API (`Tooltip` + `TooltipTrigger` +
 *     `TooltipContent`) used across ~90 call sites, keeping toolbar rendering
 *     independent of HeroUI's lower-level trigger wiring.
 *
 * The trigger deliberately renders HeroUI's own `Tooltip.Trigger`: React Aria
 * registers the anchor and hands out the hover/focus handlers through that
 * component. Cloning the button on our own skipped that registration, so the
 * bubble never opened. `render` keeps the trigger as the real button element
 * (no extra wrapper, no nested interactive element) and lets React Aria's
 * handlers merge with the button's own.
 */

const DEFAULT_TOOLTIP_DELAY_MS = 300

const openTooltipClosers = new Map<string, () => void>()
let isGlobalDismissAttached = false

function closeAllTooltips(): void {
  for (const close of openTooltipClosers.values()) close()
}

function closeAllTooltipsExcept(keepId: string | null): void {
  for (const [tooltipId, close] of openTooltipClosers) {
    if (tooltipId !== keepId) close()
  }
}

/** Both the trigger and its bubble keep a tooltip open while hovered. */
const OPEN_TOOLTIP_SELECTOR = '[data-app-tooltip-trigger], [data-app-tooltip-content]'
const TOOLTIP_CONTENT_SELECTOR = '[data-app-tooltip-content]'

function getEventElement(target: EventTarget | null): Element | null {
  if (target instanceof Element) return target
  if (target instanceof Node) return target.parentElement
  return null
}

const handlePointerMove = (event: PointerEvent): void => {
  const owner = getEventElement(event.target)?.closest<HTMLElement>(OPEN_TOOLTIP_SELECTOR) ?? null
  if (!owner) {
    closeAllTooltips()
    return
  }
  closeAllTooltipsExcept(owner.getAttribute('data-app-tooltip-id'))
}

/**
 * A pointer that leaves the document (`relatedTarget === null`) will never
 * produce the follow-up `pointermove` the containment check relies on. That is
 * exactly what happens at a window edge or when the cursor crosses into an
 * overlaid native `WebContentsView`.
 */
const handlePointerOut = (event: PointerEvent): void => {
  if (!event.relatedTarget) closeAllTooltips()
}

const handlePointerDown = (event: PointerEvent): void => {
  // Interactive tooltip content owns its own clicks. Dismissing during the
  // capture phase would remove the content before its handler can run.
  if (getEventElement(event.target)?.closest(TOOLTIP_CONTENT_SELECTOR)) return
  closeAllTooltips()
}
const handleScroll = (): void => closeAllTooltips()
const handleDragStart = (): void => closeAllTooltips()

const handleKeyDown = (event: KeyboardEvent): void => {
  if (event.key === 'Escape') closeAllTooltips()
}

const handleWindowBlur = (): void => closeAllTooltips()

const handleVisibilityChange = (): void => {
  if (document.visibilityState === 'hidden') closeAllTooltips()
}

function attachGlobalDismiss(): void {
  if (isGlobalDismissAttached) return
  isGlobalDismissAttached = true
  document.addEventListener('pointermove', handlePointerMove, { capture: true, passive: true })
  document.addEventListener('pointerout', handlePointerOut, true)
  document.addEventListener('pointerdown', handlePointerDown, true)
  document.addEventListener('scroll', handleScroll, true)
  document.addEventListener('dragstart', handleDragStart, true)
  document.addEventListener('keydown', handleKeyDown, true)
  document.addEventListener('visibilitychange', handleVisibilityChange)
  window.addEventListener('blur', handleWindowBlur)
}

function detachGlobalDismiss(): void {
  if (!isGlobalDismissAttached) return
  isGlobalDismissAttached = false
  document.removeEventListener('pointermove', handlePointerMove, true)
  document.removeEventListener('pointerout', handlePointerOut, true)
  document.removeEventListener('pointerdown', handlePointerDown, true)
  document.removeEventListener('scroll', handleScroll, true)
  document.removeEventListener('dragstart', handleDragStart, true)
  document.removeEventListener('keydown', handleKeyDown, true)
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  window.removeEventListener('blur', handleWindowBlur)
}

/**
 * HeroUI v3 has no tooltip provider, but the app still mounts one globally.
 * It carries the default delay for every tooltip that does not set one.
 */
const TooltipDelayContext = React.createContext<number | undefined>(undefined)

function TooltipProvider({
  children,
  delayDuration = DEFAULT_TOOLTIP_DELAY_MS
}: {
  children: React.ReactNode
  delayDuration?: number
}) {
  return <TooltipDelayContext value={delayDuration}>{children}</TooltipDelayContext>
}

interface TooltipTriggerProps extends React.HTMLAttributes<HTMLElement> {
  asChild?: boolean
  children?: React.ReactNode
  /** Internal link between a trigger and its open tooltip for global dismissal. */
  tooltipId?: string
}

function isDisabledTriggerChild(child: React.ReactElement<Record<string, unknown>>): boolean {
  const props = child.props
  return props.disabled === true || props.isDisabled === true || props['aria-disabled'] === true
}

/**
 * Marks the tooltip trigger. With `asChild` the single child stays the trigger
 * element (React Aria clones its handlers onto it); otherwise the trigger is
 * HeroUI's own span, so a bare-text trigger keeps the compound API working.
 * Either branch merges React Aria's anchor ref with the caller's ref.
 */
const TooltipTrigger = React.forwardRef<HTMLElement, TooltipTriggerProps>(function TooltipTrigger(
  { asChild: isAsChild = false, className, children, tooltipId, ...props },
  ref
) {
  if (isAsChild && React.isValidElement(children)) {
    const child = children as React.ReactElement<Record<string, unknown>>
    return (
      <HeroTooltip.Trigger
        className={className}
        {...props}
        render={(domProps) => {
          // `domProps.children` is the trigger element itself; passing it on
          // would replace the button's content with a recursive clone.
          // `domProps.className` includes HeroUI's `.tooltip__trigger`
          // (`display: inline-block`), which overrides `inline-flex` on child
          // buttons/toggles and shifts their icons off-center.
          const {
            children: _ignoredChildren,
            className: _triggerClassName,
            // React Aria adds `role="button"` and wrapper focusability to the
            // anchor it creates. The caller's real element already owns both
            // (a tab pill is `role="tab"` with a roving tabIndex, a toolbar
            // icon is a button, a Select trigger is already a button). Cloning
            // them over a component's own role made the tab strips announce as
            // buttons, and an extra tabIndex turned a non-interactive wrapper
            // into a second Tab stop.
            role: _triggerRole,
            tabIndex: _triggerTabIndex,
            ref: triggerRef,
            ...triggerProps
          } = domProps as Record<string, unknown>
          const childProps = child.props as Record<string, unknown>
          const tooltipDataProps = {
            'data-app-tooltip-trigger': '',
            ...(tooltipId ? { 'data-app-tooltip-id': tooltipId } : {})
          }

          // Disabled controls swallow pointer and focus events, so React Aria's
          // handlers never run. A focusable wrapper keeps the tooltip reachable
          // without adding a second accessible name to the disabled button.
          if (isDisabledTriggerChild(child)) {
            const wrapperRef = mergeRefs(
              triggerRef as React.Ref<HTMLElement> | undefined,
              ref ?? undefined
            )
            return (
              <span
                {...mergeProps(triggerProps, tooltipDataProps, {
                  className: 'pointer-events-auto inline-flex [&>*]:pointer-events-none',
                  tabIndex: 0
                })}
                ref={wrapperRef}
              >
                {child}
              </span>
            )
          }

          const mergedRef = mergeRefs(
            triggerRef as React.Ref<HTMLElement> | undefined,
            childProps.ref as React.Ref<HTMLElement> | undefined,
            ref ?? undefined
          )
          // React Aria's anchor ref, the button's own handlers and the caller's
          // ref all have to survive. `mergeProps` composes event handlers,
          // classNames and refs; the child wins for plain values such as its
          // roving `tabIndex`, so a tab pill stays out of the normal tab order.
          return React.cloneElement(child, {
            ...mergeProps(triggerProps, childProps, tooltipDataProps),
            ref: mergedRef
          })
        }}
      />
    )
  }

  return (
    <HeroTooltip.Trigger
      className={cn('inline-flex', className)}
      {...props}
      render={(domProps) => {
        const {
          children: _domChildren,
          ref: domRef,
          role: domRole,
          tabIndex: domTabIndex,
          ...domPropsWithoutRef
        } = domProps as Record<string, unknown>
        // A non-asChild trigger usually wraps bare text, where the generated
        // button role/tabIndex is what makes it focusable. When it wraps a real
        // element instead (for example a Select trigger button), that element
        // owns its own semantics; copying the generated role/tabIndex onto the
        // outer span creates a nested interactive control and a duplicate Tab
        // stop.
        const wrapperProps = React.isValidElement(children)
          ? domPropsWithoutRef
          : mergeProps(domPropsWithoutRef, {
              role: domRole,
              tabIndex: domTabIndex
            })
        return (
          <span
            {...mergeProps(wrapperProps, {
              'data-app-tooltip-trigger': '',
              ...(tooltipId ? { 'data-app-tooltip-id': tooltipId } : {})
            })}
            ref={mergeRefs(domRef as React.Ref<HTMLElement> | undefined, ref ?? undefined)}
          >
            {children}
          </span>
        )
      }}
    >
      {children}
    </HeroTooltip.Trigger>
  )
})

interface TooltipContentProps extends React.HTMLAttributes<HTMLDivElement> {
  side?: 'top' | 'right' | 'bottom' | 'left'
  align?: 'start' | 'center' | 'end'
  sideOffset?: number
  shouldFlip?: boolean
  children?: React.ReactNode
}

/**
 * Content descriptor. The parent `Tooltip` renders the real HeroUI content, so
 * this component intentionally renders nothing on its own.
 */
function TooltipContent(_props: TooltipContentProps): null {
  return null
}

interface TooltipProps {
  children: React.ReactNode
  disabled?: boolean
  defaultOpen?: boolean
  delayDuration?: number
  open?: boolean
  onOpenChange?: (isOpen: boolean) => void
}

function isTriggerElement(node: React.ReactNode): node is React.ReactElement<TooltipTriggerProps> {
  return React.isValidElement(node) && node.type === TooltipTrigger
}

function isContentElement(node: React.ReactNode): node is React.ReactElement<TooltipContentProps> {
  return React.isValidElement(node) && node.type === TooltipContent
}

function findTooltipParts(children: React.ReactNode): {
  trigger?: React.ReactElement<TooltipTriggerProps>
  content?: React.ReactElement<TooltipContentProps>
} {
  let trigger: React.ReactElement<TooltipTriggerProps> | undefined
  let content: React.ReactElement<TooltipContentProps> | undefined

  const visit = (nodes: React.ReactNode) => {
    React.Children.forEach(nodes, (node) => {
      if (isTriggerElement(node)) {
        if (!trigger) trigger = node
        return
      }
      if (isContentElement(node)) {
        if (!content) content = node
        return
      }
      if (
        React.isValidElement<{ children?: React.ReactNode }>(node) &&
        node.type === React.Fragment
      ) {
        visit(node.props.children)
      }
    })
  }

  visit(children)
  return { trigger, content }
}

function resolvePlacement(
  side: TooltipContentProps['side'],
  align: NonNullable<TooltipContentProps['align']>
): React.ComponentProps<typeof HeroTooltip.Content>['placement'] {
  if (!side) return undefined
  if (align === 'center') return side
  // React Aria names the cross-axis ends differently for horizontal placements
  // ("left top" / "left bottom") than for vertical ones ("top start").
  if (side === 'left' || side === 'right') {
    return `${side} ${align === 'start' ? 'top' : 'bottom'}`
  }
  return `${side} ${align}`
}

function Tooltip({
  children,
  disabled: isDisabled = false,
  defaultOpen: isDefaultOpen,
  delayDuration,
  open: isOpenProp,
  onOpenChange
}: TooltipProps) {
  const providerDelay = React.use(TooltipDelayContext)
  const tooltipId = React.useId()
  const isControlled = isOpenProp !== undefined
  const [isUncontrolledOpen, setIsUncontrolledOpen] = React.useState(isDefaultOpen ?? false)
  const isRawOpen = isControlled ? isOpenProp : isUncontrolledOpen
  const isOpen = !isDisabled && isRawOpen

  const setOpen = React.useCallback(
    (isNextOpen: boolean) => {
      const isEffectivelyOpen = !isDisabled && isNextOpen
      if (!isControlled) setIsUncontrolledOpen(isEffectivelyOpen)
      onOpenChange?.(isEffectivelyOpen)
    },
    [isDisabled, isControlled, onOpenChange]
  )

  // Reset the stored state, not just the derived one: a tooltip that was open
  // when its trigger got disabled must not pop back up on re-enable.
  React.useEffect(() => {
    if (isDisabled && isRawOpen) setOpen(false)
  }, [isDisabled, isRawOpen, setOpen])

  React.useEffect(() => {
    if (!isOpen) return
    const close = () => setOpen(false)
    openTooltipClosers.set(tooltipId, close)
    attachGlobalDismiss()
    return () => {
      openTooltipClosers.delete(tooltipId)
      if (openTooltipClosers.size === 0) detachGlobalDismiss()
    }
  }, [isOpen, setOpen, tooltipId])

  const { trigger, content } = findTooltipParts(children)

  // If the caller wraps trigger/content in a component we cannot inspect, keep
  // the real children mounted instead of silently dropping the trigger.
  if (!trigger || !content) return <>{children}</>

  const {
    side,
    align = 'center',
    sideOffset,
    shouldFlip = true,
    className,
    children: contentChildren,
    ...contentProps
  } = content.props

  return (
    <HeroTooltip
      delay={delayDuration ?? providerDelay ?? DEFAULT_TOOLTIP_DELAY_MS}
      isDisabled={isDisabled}
      isOpen={isOpen}
      onOpenChange={setOpen}
    >
      {React.cloneElement(trigger, { tooltipId })}
      <HeroTooltip.Content
        {...contentProps}
        data-app-tooltip-content=""
        data-app-tooltip-id={tooltipId}
        // React Aria supports cross-axis alignment in the placement string,
        // which keeps a toolbar bubble from spilling onto the native
        // WebContentsView on the AI side.
        placement={resolvePlacement(side, align)}
        offset={sideOffset}
        shouldFlip={shouldFlip}
        showArrow={false}
        className={cn('text-sn-11 max-w-64', className)}
      >
        {contentChildren}
      </HeroTooltip.Content>
    </HeroTooltip>
  )
}

function WithTooltip({
  label,
  children,
  contentClassName,
  side,
  align,
  sideOffset,
  shouldFlip,
  delayDuration,
  disabled
}: {
  label?: string
  children: React.ReactElement
  contentClassName?: string
  side?: TooltipContentProps['side']
  align?: TooltipContentProps['align']
  sideOffset?: number
  shouldFlip?: boolean
  delayDuration?: number
  disabled?: boolean
}) {
  if (!label) return children
  return (
    <Tooltip delayDuration={delayDuration} disabled={disabled}>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent
        side={side}
        align={align}
        sideOffset={sideOffset}
        shouldFlip={shouldFlip}
        className={contentClassName}
      >
        {label}
      </TooltipContent>
    </Tooltip>
  )
}

const KBD_BASE_CLASSES =
  'inline-flex items-center justify-center gap-0.5 rounded-md border border-border bg-default font-mono font-medium text-muted select-none pointer-events-none transition-colors'

const KBD_VARIANT_CLASSES = {
  default: 'text-muted',
  outline: 'border-border-secondary bg-transparent text-foreground'
} as const

const KBD_SIZE_CLASSES = {
  xs: 'text-sn-10 h-4 min-w-4 rounded-sm px-1 leading-none',
  sm: 'text-sn-11 h-5 min-w-5 rounded-md px-1.5 leading-none',
  default: 'text-sn-12 h-5.5 min-w-5.5 rounded-md px-2 leading-none'
} as const

interface KbdProps extends Omit<React.ComponentProps<'kbd'>, 'children'> {
  children: React.ReactNode
  variant?: keyof typeof KBD_VARIANT_CLASSES
  size?: keyof typeof KBD_SIZE_CLASSES
}

function Kbd({ className, variant = 'default', size = 'default', ...props }: KbdProps) {
  return (
    <HeroKbd
      className={cn(
        KBD_BASE_CLASSES,
        KBD_VARIANT_CLASSES[variant],
        KBD_SIZE_CLASSES[size],
        className
      )}
      {...props}
    />
  )
}

export { Kbd, Tooltip, TooltipContent, TooltipProvider, TooltipTrigger, WithTooltip }
