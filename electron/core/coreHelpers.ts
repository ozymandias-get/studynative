import { app } from 'electron'
import path from 'path'

export const getCustomPlatformsPath = () =>
  path.join(app.getPath('userData'), 'ai_custom_platforms.json')
export const getAiConfigPath = () => path.join(app.getPath('userData'), 'ai_custom_selectors.json')
export const getAppSettingsPath = () => path.join(app.getPath('userData'), 'app_settings.json')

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

/** Reads the message of an unknown thrown value, for a failure report. */
export function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
