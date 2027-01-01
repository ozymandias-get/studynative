/**
 * Serial queues.
 *
 * Runs async tasks one at a time, globally or per key, in call order. A
 * failing task never blocks the next one: the stored tail is always settled to
 * `undefined`, and a key is dropped from the map once its chain drains.
 */

export interface SerialQueue {
  /** Runs `task` after everything already queued. */
  run<T>(task: () => Promise<T> | T): Promise<T>
}

export interface KeyedSerialQueue {
  /** Runs `task` after everything already queued for `key`. */
  enqueue<T>(key: string, task: () => Promise<T> | T): Promise<T>
  /** Keys that currently have an in-flight or queued task. */
  keys(): Iterable<string>
  readonly size: number
}

function chainTask<T>(
  previous: Promise<void>,
  task: () => Promise<T> | T
): { result: Promise<T>; tail: Promise<void> } {
  // Run the task on both settlement paths: a rejected predecessor must not
  // cancel the task queued behind it.
  const result = previous.then<T, T>(task, task)
  const tail = result.then(
    () => undefined,
    () => undefined
  )
  return { result, tail }
}

export function createSerialQueue(): SerialQueue {
  let tail: Promise<void> = Promise.resolve()

  return {
    run<T>(task: () => Promise<T> | T): Promise<T> {
      const next = chainTask(tail, task)
      tail = next.tail
      return next.result
    }
  }
}

export function createKeyedSerialQueue(): KeyedSerialQueue {
  const tails = new Map<string, Promise<void>>()

  return {
    enqueue<T>(key: string, task: () => Promise<T> | T): Promise<T> {
      const previous = tails.get(key) ?? Promise.resolve()
      const { result, tail } = chainTask(previous, task)
      tails.set(key, tail)
      const cleanup = () => {
        // Only drop the entry if no newer task already replaced this tail.
        if (tails.get(key) === tail) tails.delete(key)
      }
      // Attach to the result before the caller awaits it, so the key is gone
      // as soon as its task settles rather than one microtask later.
      void result.then(cleanup, cleanup)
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
