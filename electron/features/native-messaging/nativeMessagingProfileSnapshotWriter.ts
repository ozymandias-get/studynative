import { createSerialQueue } from '../../../shared/lib/keyedSerialQueue.js'
import { getErrorMessage } from '../../core/coreHelpers.js'
import type { PersistedExtensionProfiles } from './nativeMessagingProfiles.js'

const PROFILE_LIST_UNREADABLE =
  'The Chrome profile list could not be read; it will not be overwritten.'

interface ProfileSnapshotStore {
  save(snapshot: PersistedExtensionProfiles): Promise<void>
}

/** Serializes durable profile snapshots and exposes persistence health. */
export class NativeMessagingProfileSnapshotWriter {
  private readonly queue = createSerialQueue()
  loadFailed = false
  persistenceError: string | null = null

  constructor(private readonly store: ProfileSnapshotStore) {}

  markLoadFailed(): void {
    this.loadFailed = true
    this.persistenceError = PROFILE_LIST_UNREADABLE
  }

  markLoadSucceeded(): void {
    this.loadFailed = false
    this.persistenceError = null
  }

  enqueue(build: () => Omit<PersistedExtensionProfiles, 'version'>): Promise<void> {
    return this.queue.run(() => this.save({ version: 2 as const, ...build() }))
  }

  /** Saves one snapshot with a retry for a transient lock. */
  private async save(snapshot: PersistedExtensionProfiles): Promise<void> {
    if (this.loadFailed) {
      this.persistenceError = PROFILE_LIST_UNREADABLE
      throw new Error(
        'The Chrome profile list could not be read; refusing to overwrite it with an incomplete snapshot.'
      )
    }

    let lastError: unknown
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await this.store.save(snapshot)
        this.persistenceError = null
        return
      } catch (error) {
        lastError = error
      }
    }
    this.persistenceError = getErrorMessage(lastError)
    throw lastError
  }
}
