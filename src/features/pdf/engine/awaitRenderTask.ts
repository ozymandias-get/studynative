/**
 * Wait for a PDF.js render, cancelling the task itself when `signal` aborts.
 *
 * `RenderTask#cancel()` rejects the promise with `RenderingCancelledException`;
 * callers recognise the abort and treat it as cancellation instead of logging
 * it as a render failure.
 */
export function awaitRenderTask(
  task: { promise: Promise<unknown>; cancel?: () => void },
  signal?: AbortSignal
): Promise<void> {
  if (!signal) return task.promise.then(() => undefined)

  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      task.cancel?.()
    }

    const onAbort = () => task.cancel?.()
    signal.addEventListener('abort', onAbort, { once: true })

    task.promise.then(
      () => {
        signal.removeEventListener('abort', onAbort)
        resolve()
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort)
        reject(error)
      }
    )
  })
}
