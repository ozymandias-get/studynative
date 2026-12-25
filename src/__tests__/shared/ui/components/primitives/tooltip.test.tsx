/**
 * Tests for src/shared/ui/components/primitives/tooltip.tsx
 *
 * HeroUI/React Aria wires hover and focus on the registered trigger. In a
 * desktop shell the trigger can still disappear while hovered (tab close, an
 * LRU-evicted native panel, a re-layout) or a native `WebContentsView` can
 * swallow the pointer, so the primitive adds shared document listeners that
 * dismiss the bubble on the next real interaction — these tests pin that safety
 * net and the trigger wiring that makes the bubble open at all.
 */
import {
  Button,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  WithTooltip
} from '@shared/ui/components/primitives'

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import * as React from 'react'
import { describe, expect, it, vi } from 'vitest'

function tooltipElement(disabled = false) {
  return (
    <TooltipProvider delayDuration={0}>
      <Tooltip defaultOpen disabled={disabled}>
        <TooltipTrigger>Trigger</TooltipTrigger>
        <TooltipContent>Hint</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

function renderOpenTooltip() {
  return render(tooltipElement())
}

describe('Tooltip', () => {
  it('stays open while the pointer is still over the trigger', () => {
    renderOpenTooltip()
    const trigger = screen.getByText('Trigger')

    fireEvent.pointerMove(trigger)

    expect(screen.getByRole('tooltip')).toBeInTheDocument()
  })

  it('closes when the pointer moves outside the trigger and bubble', () => {
    renderOpenTooltip()

    fireEvent.pointerMove(document.body)

    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('closes when the window loses focus', () => {
    renderOpenTooltip()

    fireEvent.blur(window)

    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('closes when the pointer leaves the document (native view / window edge)', () => {
    renderOpenTooltip()

    // `relatedTarget === null` means no pointermove will follow inside the
    // document: the cursor crossed into an overlaid native view or left the
    // window. Waiting for a pointermove would leave the bubble frozen.
    fireEvent.pointerOut(document.body, { relatedTarget: null })

    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('closes a disabled trigger and does not reopen it on re-enable', () => {
    const { rerender } = renderOpenTooltip()
    expect(screen.getByRole('tooltip')).toBeInTheDocument()

    rerender(tooltipElement(true))
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()

    // The stored open state was reset, not just hidden: a trigger that becomes
    // enabled again must not resurrect a bubble with no hover behind it.
    rerender(tooltipElement(false))
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('closes on Escape', () => {
    renderOpenTooltip()

    fireEvent.keyDown(document, { key: 'Escape' })

    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('opens on pointer hover of an asChild button', async () => {
    render(
      <Tooltip delayDuration={0}>
        <TooltipTrigger asChild>
          <Button>Hover me</Button>
        </TooltipTrigger>
        <TooltipContent>Hint</TooltipContent>
      </Tooltip>
    )
    const button = screen.getByRole('button', { name: 'Hover me' })

    // Put React Aria's modality tracker into pointer mode, then hover.
    fireEvent.pointerDown(document.body)
    fireEvent.pointerEnter(button)

    await waitFor(() => expect(screen.getByRole('tooltip')).toBeInTheDocument())
    expect(button).toHaveAttribute('aria-describedby', screen.getByRole('tooltip').id)
  })

  it('opens on keyboard focus', async () => {
    render(
      <Tooltip delayDuration={0}>
        <TooltipTrigger asChild>
          <Button>Focus me</Button>
        </TooltipTrigger>
        <TooltipContent>Hint</TooltipContent>
      </Tooltip>
    )
    const button = screen.getByRole('button', { name: 'Focus me' })

    fireEvent.keyDown(document.body, { key: 'Tab' })
    act(() => button.focus())

    await waitFor(() => expect(screen.getByRole('tooltip')).toBeInTheDocument())
  })

  it('keeps a trigger component’s own ARIA role instead of cloning button onto it', () => {
    const TabLike = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
      (props, ref) => <div ref={ref} role="tab" aria-selected="true" {...props} />
    )

    render(
      <Tooltip defaultOpen>
        <TooltipTrigger asChild>
          <TabLike>Tab label</TabLike>
        </TooltipTrigger>
        <TooltipContent>Hint</TooltipContent>
      </Tooltip>
    )

    expect(screen.getByRole('tab', { name: 'Tab label' })).toBeInTheDocument()
  })

  it('keeps the trigger button interactive and its roving tabIndex intact', () => {
    const onClick = vi.fn()
    render(
      <Tooltip delayDuration={0}>
        <TooltipTrigger asChild>
          <Button tabIndex={-1} onClick={onClick}>
            Tab pill
          </Button>
        </TooltipTrigger>
        <TooltipContent>Hint</TooltipContent>
      </Tooltip>
    )
    const button = screen.getByRole('button', { name: 'Tab pill' })

    expect(button).toHaveAttribute('tabindex', '-1')
    fireEvent.click(button)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('forwards extra content attributes to the rendered tooltip', () => {
    render(
      <Tooltip defaultOpen>
        <TooltipTrigger>Trigger</TooltipTrigger>
        <TooltipContent side="top" align="end" data-testid="hint">
          Hint
        </TooltipContent>
      </Tooltip>
    )

    const hint = screen.getByTestId('hint')
    expect(hint).toBe(screen.getByRole('tooltip'))
    // React Aria reports the resolved axis; the `end` alignment lives in the
    // computed position because it cannot be represented as an attribute.
    expect(hint).toHaveAttribute('data-placement', 'top')
  })

  it('resolves the left placement used by top-strip controls', () => {
    render(
      <Tooltip defaultOpen>
        <TooltipTrigger>Trigger</TooltipTrigger>
        <TooltipContent side="left" shouldFlip={false}>
          Hint
        </TooltipContent>
      </Tooltip>
    )

    // The top strip opens its bubbles sideways so they stay inside the DOM
    // band instead of running off the window edge or under a native view.
    expect(screen.getByRole('tooltip')).toHaveAttribute('data-placement', 'left')
  })

  it('forwards a caller ref to the asChild trigger element', () => {
    const ref = React.createRef<HTMLElement>()
    render(
      <Tooltip defaultOpen>
        <TooltipTrigger asChild ref={ref}>
          <Button>Ref trigger</Button>
        </TooltipTrigger>
        <TooltipContent>Hint</TooltipContent>
      </Tooltip>
    )

    expect(ref.current).toBe(screen.getByRole('button', { name: 'Ref trigger' }))
  })

  it('forwards a caller ref to the non-asChild span trigger', () => {
    const ref = React.createRef<HTMLElement>()
    render(
      <Tooltip defaultOpen>
        <TooltipTrigger ref={ref}>Span trigger</TooltipTrigger>
        <TooltipContent>Hint</TooltipContent>
      </Tooltip>
    )

    expect(ref.current).toBe(screen.getByText('Span trigger'))
  })

  it('clears the trigger ref on unmount', () => {
    const ref = React.createRef<HTMLElement>()
    const { unmount } = render(
      <Tooltip defaultOpen>
        <TooltipTrigger ref={ref}>Span trigger</TooltipTrigger>
        <TooltipContent>Hint</TooltipContent>
      </Tooltip>
    )

    expect(ref.current).not.toBeNull()

    unmount()

    expect(ref.current).toBeNull()
  })

  it('opens on hover for the non-asChild span trigger', async () => {
    render(
      <Tooltip delayDuration={0}>
        <TooltipTrigger>Span trigger</TooltipTrigger>
        <TooltipContent>Hint</TooltipContent>
      </Tooltip>
    )
    const trigger = screen.getByText('Span trigger')

    fireEvent.pointerDown(document.body)
    fireEvent.pointerEnter(trigger)

    await waitFor(() => expect(screen.getByRole('tooltip')).toBeInTheDocument())
  })

  it('preserves the child ref while wiring the trigger', async () => {
    const childRef = React.createRef<HTMLButtonElement>()
    render(
      <Tooltip delayDuration={0}>
        <TooltipTrigger asChild>
          <Button ref={childRef}>Ref child</Button>
        </TooltipTrigger>
        <TooltipContent>Hint</TooltipContent>
      </Tooltip>
    )
    const button = screen.getByRole('button', { name: 'Ref child' })
    expect(childRef.current).toBe(button)

    fireEvent.pointerDown(document.body)
    fireEvent.pointerEnter(button)

    await waitFor(() => expect(screen.getByRole('tooltip')).toBeInTheDocument())
  })

  it('closes the previous tooltip when the pointer moves to another trigger', () => {
    render(
      <TooltipProvider delayDuration={0}>
        <Tooltip defaultOpen>
          <TooltipTrigger>First trigger</TooltipTrigger>
          <TooltipContent>First hint</TooltipContent>
        </Tooltip>
        <Tooltip defaultOpen>
          <TooltipTrigger>Second trigger</TooltipTrigger>
          <TooltipContent>Second hint</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    )

    expect(screen.getAllByRole('tooltip')).toHaveLength(2)
    fireEvent.pointerMove(screen.getByText('Second trigger'))

    expect(screen.queryByText('First hint')).not.toBeInTheDocument()
    expect(screen.getByText('Second hint')).toBeInTheDocument()
  })

  it('keeps the tooltip open when pointermove targets a text node inside the trigger', () => {
    renderOpenTooltip()
    const trigger = screen.getByText('Trigger')

    fireEvent.pointerMove(trigger.firstChild as Node)

    expect(screen.getByRole('tooltip')).toBeInTheDocument()
  })

  it('finds trigger and content inside a Fragment', () => {
    render(
      <Tooltip defaultOpen>
        <>
          <TooltipTrigger>Fragment trigger</TooltipTrigger>
          <TooltipContent>Fragment hint</TooltipContent>
        </>
      </Tooltip>
    )

    expect(screen.getByText('Fragment trigger')).toBeInTheDocument()
    expect(screen.getByRole('tooltip')).toHaveTextContent('Fragment hint')
  })

  it('keeps the real trigger mounted when no content is available', () => {
    render(
      <Tooltip defaultOpen>
        <TooltipTrigger asChild>
          <Button>Still visible</Button>
        </TooltipTrigger>
      </Tooltip>
    )

    expect(screen.getByRole('button', { name: 'Still visible' })).toBeInTheDocument()
  })

  it('forwards placement and delay props through WithTooltip', async () => {
    render(
      <TooltipProvider delayDuration={500}>
        <WithTooltip label="Side hint" side="left" align="end" shouldFlip={false} delayDuration={0}>
          <Button>Side trigger</Button>
        </WithTooltip>
      </TooltipProvider>
    )
    const button = screen.getByRole('button', { name: 'Side trigger' })

    fireEvent.pointerDown(document.body)
    fireEvent.pointerEnter(button)

    await waitFor(() =>
      expect(screen.getByRole('tooltip')).toHaveAttribute('data-placement', 'left')
    )
  })

  it('opens a disabled asChild trigger from its focusable wrapper without duplicate labels', async () => {
    render(
      <Tooltip delayDuration={0}>
        <TooltipTrigger asChild>
          <Button disabled aria-label="Save">
            Save
          </Button>
        </TooltipTrigger>
        <TooltipContent>Disabled hint</TooltipContent>
      </Tooltip>
    )
    const button = screen.getByRole('button', { name: 'Save' })
    const wrapper = button.closest('[data-app-tooltip-trigger]') as HTMLElement

    expect(wrapper).not.toBe(button)
    expect(wrapper).toHaveAttribute('tabindex', '0')
    expect(wrapper).not.toHaveAttribute('aria-label')

    fireEvent.pointerDown(document.body)
    fireEvent.pointerEnter(wrapper)
    await waitFor(() => expect(screen.getByRole('tooltip')).toHaveTextContent('Disabled hint'))
  })

  it('opens a disabled asChild trigger on keyboard focus of its wrapper', async () => {
    render(
      <Tooltip delayDuration={0}>
        <TooltipTrigger asChild>
          <Button disabled>Focusable disabled</Button>
        </TooltipTrigger>
        <TooltipContent>Keyboard hint</TooltipContent>
      </Tooltip>
    )
    const button = screen.getByRole('button', { name: 'Focusable disabled' })
    const wrapper = button.closest('[data-app-tooltip-trigger]') as HTMLElement

    fireEvent.keyDown(document.body, { key: 'Tab' })
    act(() => wrapper.focus())

    await waitFor(() => expect(screen.getByRole('tooltip')).toHaveTextContent('Keyboard hint'))
  })

  it('does not dismiss a tooltip when its interactive content is pressed', () => {
    render(
      <Tooltip defaultOpen>
        <TooltipTrigger>Trigger</TooltipTrigger>
        <TooltipContent>
          <button type="button">Inside tooltip</button>
        </TooltipContent>
      </Tooltip>
    )
    const inside = screen.getByRole('button', { name: 'Inside tooltip' })

    fireEvent.pointerDown(inside)

    expect(screen.getByRole('tooltip')).toBeInTheDocument()
  })
})
