import { TOAST_DURATION } from '@shared/constants/appConstants'
import { getStorageItem, writeStorageItem } from '@shared/hooks/localStorageUtils'
import { Logger } from '@shared/lib/logger'
import { useToastStore } from '@shared/stores/toastStore'

import i18next from 'i18next'

interface JsonListStorageOptions<T> {
  key: string
  parseFailureMessage: string
  writeFailureMessage: string
  writeFailureToastKey: string
  toastFailureLogMessage: string
  sanitize: (value: unknown) => T[]
}

/**
 * JSON list persisted in localStorage with a one-shot write failure warning.
 *
 * A corrupt record reads as an empty list instead of breaking the feature, and
 * a refused write warns the user once per session until a write succeeds again.
 */
export function createJsonListStorage<T>(options: JsonListStorageOptions<T>) {
  let hasWriteFailureBeenNotified = false

  function reportWriteFailure(): void {
    if (hasWriteFailureBeenNotified) return
    hasWriteFailureBeenNotified = true
    try {
      useToastStore
        .getState()
        .showWarning(
          i18next.t(options.writeFailureToastKey),
          i18next.t('toast_system_title'),
          undefined,
          TOAST_DURATION.LONG
        )
    } catch (error) {
      // A toast failure must never break the write path.
      Logger.warn(options.toastFailureLogMessage, error)
    }
  }

  function read(): T[] {
    const raw = getStorageItem(options.key)
    if (!raw) return []
    try {
      return options.sanitize(JSON.parse(raw))
    } catch (error) {
      Logger.warn(options.parseFailureMessage, error)
      return []
    }
  }

  function write(items: T[]): boolean {
    const result = writeStorageItem(options.key, JSON.stringify(items))
    if (result.ok) {
      hasWriteFailureBeenNotified = false
      return true
    }
    Logger.warn(options.writeFailureMessage, result.error)
    reportWriteFailure()
    return false
  }

  function resetWriteFailureNotification(): void {
    hasWriteFailureBeenNotified = false
  }

  return { read, write, reportWriteFailure, resetWriteFailureNotification }
}
