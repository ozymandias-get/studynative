import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * The prop contract this hook produces, declared here rather than imported
 * from the dialog component.
 *
 * `src/shared` sits below `src/app` in the layer order, so it may not import
 * the component it feeds. The direction used to be the other way round, which
 * closed a cycle the moment anything in `src/app/components/ui/` also reached
 * for a shared hook (`dialog.tsx` -> `@shared/hooks` -> this file). Declaring
 * the port with its consumer and letting the component conform to it keeps a
 * single definition and points the edge downwards.
 */
export interface ConfirmDialogProps {
  isOpen: boolean
  onConfirm: () => void
  onCancel: () => void
  title: string
  description?: string
  confirmLabel?: string
  cancelLabel?: string
  variant?: 'default' | 'destructive'
}

/** Caller-supplied subset of the props: everything except the hook-owned state. */
type ConfirmOptions = Omit<ConfirmDialogProps, 'isOpen' | 'onConfirm' | 'onCancel'>

export function useConfirmDialog() {
  const [isOpen, setIsOpen] = useState(false)
  const [options, setOptions] = useState<ConfirmOptions | null>(null)
  // The resolver is not rendered; a ref avoids a second render and keeps the
  // callbacks stable.
  const resolveRef = useRef<((isConfirmed: boolean) => void) | null>(null)

  useEffect(
    () => () => {
      const resolve = resolveRef.current
      resolveRef.current = null
      resolve?.(false)
    },
    []
  )

  const confirm = useCallback((newOptions: ConfirmOptions) => {
    // A second confirm() supersedes the still-open one. Settle the previous
    // Promise as cancelled before replacing its resolver so the first caller
    // cannot hang forever waiting for a dialog it no longer owns.
    const previousResolve = resolveRef.current
    resolveRef.current = null
    previousResolve?.(false)
    setOptions(newOptions)
    setIsOpen(true)
    return new Promise<boolean>((resolve) => {
      resolveRef.current = resolve
    })
  }, [])

  const settle = useCallback((isConfirmed: boolean) => {
    setIsOpen(false)
    const resolve = resolveRef.current
    resolveRef.current = null
    resolve?.(isConfirmed)
  }, [])

  const handleConfirm = useCallback(() => settle(true), [settle])
  const handleCancel = useCallback(() => settle(false), [settle])

  const props: ConfirmDialogProps = {
    isOpen,
    onConfirm: handleConfirm,
    onCancel: handleCancel,
    title: options?.title || '',
    description: options?.description,
    confirmLabel: options?.confirmLabel,
    cancelLabel: options?.cancelLabel,
    variant: options?.variant || 'default'
  }

  return {
    props,
    confirm
  }
}
