/**
 * Invalidation policy for storage-backed React Query caches.
 *
 * `settingsSync` is the single listener that maps a storage-key mutation to
 * its query cache invalidation. Keeping one implementation here means a
 * storage key that gains a dedicated query cache only has to be taught once.
 */
interface QueryInvalidator {
  // Method syntax keeps the parameter bivariant, so TanStack's generic
  // `QueryClient` and the small test doubles both satisfy it.
  invalidateQueries(filters: unknown): unknown
}

export function invalidateQueriesForStorageKey(client: QueryInvalidator | null, key: string): void {
  if (!client) return
  try {
    // Storage-backed queries use [storageKey] as their key.
    client.invalidateQueries({ queryKey: [key] })
  } catch {
    // Storage sync must never fail because query invalidation did.
  }
}
