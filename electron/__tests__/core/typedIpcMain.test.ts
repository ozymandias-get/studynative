import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mockHandle = vi.fn()
const mockOn = vi.fn()
let channelSeq = 0

function nextChannel(): any {
  channelSeq += 1
  return `test-channel-${channelSeq}`
}

vi.mock('electron', () => ({
  ipcMain: {
    handle: mockHandle,
    on: mockOn
  }
}))

describe('registerIpcHandler', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.resetAllMocks()
  })

  it('registers on the given channel and forwards the event and arguments to the handler', async () => {
    const { registerIpcHandler } = await import('../../core/typedIpcMain.js')
    const handler = vi.fn().mockResolvedValue('hello')

    const channel = nextChannel()
    registerIpcHandler(channel, handler)

    expect(mockHandle).toHaveBeenCalledWith(channel, expect.any(Function))

    const wrappedHandler = mockHandle.mock.calls[0][1]
    const result = await wrappedHandler({} as any, 'arg1', 'arg2')
    expect(result).toBe('hello')
    expect(handler).toHaveBeenCalledWith(expect.any(Object), 'arg1', 'arg2')
  })

  it('skips handler when trustedCheck returns false', async () => {
    const { registerIpcHandler } = await import('../../core/typedIpcMain.js')
    const handler = vi.fn().mockResolvedValue('result')
    const trustedCheck = vi.fn().mockReturnValue(false)

    registerIpcHandler(nextChannel(), handler, trustedCheck, 'fallback')

    const wrappedHandler = mockHandle.mock.calls[0][1]
    const result = await wrappedHandler({} as any, 'arg')
    expect(result).toBe('fallback')
    expect(handler).not.toHaveBeenCalled()
  })

  it('calls handler when trustedCheck returns true', async () => {
    const { registerIpcHandler } = await import('../../core/typedIpcMain.js')
    const handler = vi.fn().mockResolvedValue('result')
    const trustedCheck = vi.fn().mockReturnValue(true)

    registerIpcHandler(nextChannel(), handler, trustedCheck, 'fallback')

    const wrappedHandler = mockHandle.mock.calls[0][1]
    const result = await wrappedHandler({} as any, 'arg')
    expect(result).toBe('result')
    expect(handler).toHaveBeenCalled()
  })

  it.each([
    [
      'a synchronous throw',
      () => {
        throw new Error('boom')
      },
      'boom'
    ],
    ['an async rejection', () => Promise.reject(new Error('async boom')), 'async boom'],
    [
      'a non-Error string throw',
      () => {
        throw 'plain string'
      },
      'Unknown error'
    ],
    [
      'a non-Error object throw',
      () => {
        throw { some: 'value' }
      },
      'Unknown error'
    ]
  ])(
    'converts %s into a structured failure instead of rejecting',
    async (_label, impl, message) => {
      const { registerIpcHandler } = await import('../../core/typedIpcMain.js')
      const handler = vi.fn().mockImplementation(impl as () => never)

      registerIpcHandler(nextChannel(), handler)

      const wrappedHandler = mockHandle.mock.calls[mockHandle.mock.calls.length - 1][1]
      const result = await wrappedHandler({} as any)
      expect(result).toEqual({
        ok: false,
        error: { code: 'internal_error', message }
      })
    }
  )

  it('converts a trustedCheck throw into a structured failure', async () => {
    const { registerIpcHandler } = await import('../../core/typedIpcMain.js')
    const handler = vi.fn().mockResolvedValue('result')
    const trustedCheck = vi.fn().mockImplementation(() => {
      throw new Error('check failed')
    })

    registerIpcHandler(nextChannel(), handler, trustedCheck, 'fallback')

    const wrappedHandler = mockHandle.mock.calls[0][1]
    const result = await wrappedHandler({} as any)
    expect(result).toEqual({
      ok: false,
      error: { code: 'internal_error', message: 'check failed' }
    })
    expect(handler).not.toHaveBeenCalled()
  })

  it('ignores a duplicate registration for the same channel', async () => {
    const { registerIpcHandler } = await import('../../core/typedIpcMain.js')
    const channel = nextChannel()
    const handler = vi.fn().mockResolvedValue('result')

    registerIpcHandler(channel, handler)
    registerIpcHandler(channel, handler)

    expect(mockHandle).toHaveBeenCalledTimes(1)
  })

  it('ignores a duplicate listener registration for the same channel', async () => {
    const { registerIpcListener } = await import('../../core/typedIpcMain.js')
    const channel = nextChannel()
    const listener = vi.fn()

    registerIpcListener(channel, listener)
    registerIpcListener(channel, listener)

    expect(mockOn).toHaveBeenCalledTimes(1)
  })

  it('defaults omitted untrustedFallback to an unauthorized failure and survives circular thrown objects', async () => {
    const { registerIpcHandler } = await import('../../core/typedIpcMain.js')
    const circular: Record<string, unknown> = {}
    circular.self = circular
    const handler = vi.fn().mockImplementation(() => {
      throw circular
    })

    registerIpcHandler('test-untrusted-default' as any, handler, () => false)
    const untrustedWrapped = mockHandle.mock.calls[0][1]
    await expect(untrustedWrapped({} as any)).resolves.toEqual({
      ok: false,
      error: { code: 'unauthorized', message: 'Not authorized' }
    })
    expect(handler).not.toHaveBeenCalled()

    registerIpcHandler('test-circular-throw' as any, handler)
    const throwWrapped = mockHandle.mock.calls[1][1]
    await expect(throwWrapped({} as any)).resolves.toEqual({
      ok: false,
      error: { code: 'internal_error', message: 'Unknown error' }
    })
  })
})
