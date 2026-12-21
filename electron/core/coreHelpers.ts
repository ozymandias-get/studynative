import { getErrorMessage, getErrorOnlyMessage } from '../../shared/lib/errorUtils.js'

export { getErrorMessage, getErrorOnlyMessage }

type UnrefableTimer = { unref?: () => void }

/** Calls `unref()` on a Node timer so it never keeps Electron alive. */
export function unrefTimer(timer: UnrefableTimer | number | null | undefined): void {
  if (timer && typeof timer === 'object' && typeof timer.unref === 'function') {
    timer.unref()
  }
}

/** Reads a Node errno code from an unknown thrown value. */
export function getErrnoCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined
  const code = (error as NodeJS.ErrnoException).code
  return typeof code === 'string' ? code : undefined
}
