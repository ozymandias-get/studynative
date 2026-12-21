import { APP_CONSTANTS } from '@shared/constants/appConstants'
import { getElectronApi } from '@shared/lib/electronApi'
import { useToastActions } from '@shared/stores/toastStore'

import { useEffect, useRef } from 'react'

interface UseUpdateNoticeToastInput {
  /** False while focus mode owns the screen, or after the reader dismissed it. */
  shouldShow: boolean
  version: string | undefined
  /** Marks the notice as answered for this session. */
  onDismiss: () => void
}

/**
 * Keeps the "update available" notice inside the toast stack.
 *
 * It used to be a floating card at `bottom-4 left-4` in the `z-dropdown` layer,
 * which is the PDF draft composer's lane: an available update and an active
 * draft could cover each other, and no single z-order was right for both. The
 * toast stack already owns notification layering, dismissal and screen-reader
 * announcement, so the notice lives there and cannot push aside a working
 * surface.
 *
 * Focus mode takes the toast away (it would sit over the focus overlay's close
 * button) and leaving focus restores it. Only a real dismissal marks it as
 * answered — `removeToast` is silent, so the restore path has to call it
 * directly rather than through the toast's own close handler.
 */
export function useUpdateNoticeToast({
  shouldShow,
  version,
  onDismiss
}: UseUpdateNoticeToastInput): void {
  const { addToast, removeToast } = useToastActions()
  const currentRef = useRef<{ id: string; version: string } | null>(null)
  const addToastRef = useRef(addToast)
  const removeToastRef = useRef(removeToast)
  const onDismissRef = useRef(onDismiss)
  addToastRef.current = addToast
  removeToastRef.current = removeToast
  onDismissRef.current = onDismiss

  // The toast has `duration: 0`, so nothing removes it unless we do. The
  // effect owns the whole lifecycle and reruns only when visibility or the
  // announced version changes; callbacks are read through refs so an inline
  // handler identity cannot replace the live toast.
  useEffect(() => {
    const current = currentRef.current

    if (!shouldShow || !version) {
      if (current) {
        removeToastRef.current(current.id)
        currentRef.current = null
      }
      return
    }

    if (current) {
      removeToastRef.current(current.id)
      currentRef.current = null
    }

    const id = addToastRef.current({
      type: 'info',
      title: 'update_available',
      message: 'toast_update_available',
      params: { version },
      // 0 keeps it until the reader answers it.
      duration: 0,
      actionLabel: 'download_from_github',
      onAction: () => void getElectronApi()?.openExternal(APP_CONSTANTS.GITHUB_RELEASES_URL),
      onDismiss: () => onDismissRef.current()
    })

    if (id) currentRef.current = { id, version }

    return () => {
      const active = currentRef.current
      if (active) {
        removeToastRef.current(active.id)
        currentRef.current = null
      }
    }
  }, [shouldShow, version])
}
