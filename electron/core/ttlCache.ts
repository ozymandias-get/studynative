/**
 * Short-lived in-memory value cache with an invalidation generation.
 *
 * The generation lets an async producer check that no invalidation happened
 * while its work was in flight, so a stale snapshot is never written back.
 * A backwards clock jump expires the entry instead of treating old data as
 * fresh.
 */
export interface TtlCache<T> {
  read(): T | null
  write(value: T, at?: number): void
  invalidate(): void
  generation(): number
}

export function createTtlCache<T>(ttlMs: number): TtlCache<T> {
  let cached: { value: T; at: number } | null = null
  let currentGeneration = 0

  return {
    read(): T | null {
      if (!cached) return null
      const now = Date.now()
      const elapsed = now - cached.at
      if (elapsed < 0 || elapsed >= ttlMs) {
        cached = null
        return null
      }
      return cached.value
    },

    write(value: T, at: number = Date.now()): void {
      cached = { value, at }
    },

    invalidate(): void {
      currentGeneration += 1
      cached = null
    },

    generation(): number {
      return currentGeneration
    }
  }
}
