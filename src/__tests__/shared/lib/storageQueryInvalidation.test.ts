import { invalidateQueriesForStorageKey } from '@shared/lib/storageQueryInvalidation'

import { describe, expect, it, vi } from 'vitest'

describe('invalidateQueriesForStorageKey', () => {
  it('invalidates exactly the storage-key query without scanning the whole cache', () => {
    const client = { invalidateQueries: vi.fn() }

    invalidateQueriesForStorageKey(client, 'customPrompts')

    expect(client.invalidateQueries).toHaveBeenCalledTimes(1)
    expect(client.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['customPrompts'] })
  })

  it('ignores a missing client', () => {
    expect(() => invalidateQueriesForStorageKey(null, 'customPrompts')).not.toThrow()
  })
})
