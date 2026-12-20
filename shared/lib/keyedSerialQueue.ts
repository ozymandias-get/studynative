/**
 * Keyed serial queue.
 *
 * Runs async tasks one at a time per key while unrelated keys stay
 * independent. A failing task never blocks the next one: the stored tail is
 * always settled to `undefined`, and a key is dropped from the map once its
 * chain drains.
 */

export interface KeyedSerialQueue {
  /** Runs `task` after everything already queued for `key`. */
  enqueue<T>(key: string, task: () => Promise<T> | T): Promise<T>
  /** Keys that currently have an in-flight or queued task. */
  keys(): Iterable<string>
  readonly size: number
}

export function createKeyedSerialQueue(): KeyedSerialQueue {
  const tails = new Map<string, Promise<void>>()

  return {
    enqueue<T>(key: string, task: () => Promise<T> | T): Promise<T> {
      const previous = tails.get(key) ?? Promise.resolve()
      // Run the task on both settlement paths: a rejected predecessor must not
      // cancel the task queued behind it.
      const result = previous.then<T, T>(task, task)
      const tail = result.then(
        () => undefined,
        () => undefined
      )
      tails.set(key, tail)
      void tail.then(() => {
        // Only drop the entry if no newer task already replaced this tail.
        if (tails.get(key) === tail) tails.delete(key)
      })
      return result
    },
    keys() {
      return tails.keys()
    },
    get size() {
      return tails.size
    }
  }
}
