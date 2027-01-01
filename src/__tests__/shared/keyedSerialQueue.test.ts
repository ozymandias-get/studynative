import { createKeyedSerialQueue } from '@shared-core/lib/keyedSerialQueue'

import { describe, expect, it } from 'vitest'

describe('createKeyedSerialQueue', () => {
  it('runs tasks for one key in call order', async () => {
    const queue = createKeyedSerialQueue()
    const events: string[] = []
    let releaseFirst: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      releaseFirst = resolve
    })

    const first = queue.enqueue('a', async () => {
      events.push('first-start')
      await gate
      events.push('first-end')
      return 1
    })
    const second = queue.enqueue('a', () => {
      events.push('second')
      return 2
    })

    expect([...queue.keys()]).toEqual(['a'])
    expect(queue.size).toBe(1)
    releaseFirst()
    await expect(Promise.all([first, second])).resolves.toEqual([1, 2])
    expect(events).toEqual(['first-start', 'first-end', 'second'])
    expect(queue.size).toBe(0)
  })

  it.each([
    [
      'async rejection',
      async () => {
        await Promise.resolve()
        throw new Error('boom')
      }
    ],
    [
      'synchronous throw',
      () => {
        throw new Error('sync boom')
      }
    ]
  ])('releases the key before the caller resumes after %s', async (_label, task) => {
    const queue = createKeyedSerialQueue()

    try {
      await queue.enqueue('a', task)
    } catch {
      // Expected: the caller observes the task's rejection.
    }

    expect(queue.size).toBe(0)
    expect([...queue.keys()]).toEqual([])
  })
})
