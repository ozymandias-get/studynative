import { useAiLifecycleSettings } from '@features/ai/hooks/useAiLifecycleSettings'
import { useAiSessionSleep } from '@features/ai/ui/useAiSessionContentView'

import { STORAGE_KEYS } from '@shared/constants/storageKeys'

import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const clearAiStorage = () => {
  window.localStorage.removeItem(STORAGE_KEYS.AI_MAX_ALIVE_TABS)
  window.localStorage.removeItem(STORAGE_KEYS.AI_SLEEP_TIMEOUT_MS)
  window.localStorage.removeItem(STORAGE_KEYS.AI_NEVER_SLEEP_SITES)
}

describe('useAiLifecycleSettings', () => {
  beforeEach(clearAiStorage)
  afterEach(clearAiStorage)

  it('returns safe defaults when storage is empty', () => {
    const { result } = renderHook(() => useAiLifecycleSettings())
    expect(result.current.maxAliveTabs).toBe(3)
    expect(result.current.sleepTimeoutMs).toBe(10 * 60_000)
    expect(result.current.neverSleepSiteIds).toEqual([])
    expect(result.current.isNeverSleepSite('any')).toBe(false)
  })

  it('persists maxAliveTabs and sleepTimeoutMs to storage', () => {
    const { result } = renderHook(() => useAiLifecycleSettings())

    act(() => result.current.setMaxAliveTabs(5))
    act(() => result.current.setSleepTimeoutMs(120_000))

    expect(window.localStorage.getItem(STORAGE_KEYS.AI_MAX_ALIVE_TABS)).toBe('5')
    expect(window.localStorage.getItem(STORAGE_KEYS.AI_SLEEP_TIMEOUT_MS)).toBe('120000')
  })

  it.each(['999', '2.5', '"3"', 'true', 'null'])(
    'falls back to the default maxAliveTabs for the stored value %s',
    (stored) => {
      window.localStorage.setItem(STORAGE_KEYS.AI_MAX_ALIVE_TABS, stored)
      const { result } = renderHook(() => useAiLifecycleSettings())
      expect(result.current.maxAliveTabs).toBe(3)
    }
  )

  it.each(['0', '12345'])(
    'falls back to the default sleep timeout for the stored value %s',
    (stored) => {
      window.localStorage.setItem(STORAGE_KEYS.AI_SLEEP_TIMEOUT_MS, stored)
      const { result } = renderHook(() => useAiLifecycleSettings())
      expect(result.current.sleepTimeoutMs).toBe(10 * 60_000)
    }
  )

  it('keeps the persisted "never sleep" value (-1)', () => {
    window.localStorage.setItem(STORAGE_KEYS.AI_SLEEP_TIMEOUT_MS, '-1')
    const { result } = renderHook(() => useAiLifecycleSettings())
    expect(result.current.sleepTimeoutMs).toBe(Infinity)
  })

  it('does not persist an invalid maxAliveTabs', () => {
    const { result } = renderHook(() => useAiLifecycleSettings())
    act(() => result.current.setMaxAliveTabs(2.5))
    expect(result.current.maxAliveTabs).toBe(3)
    expect(window.localStorage.getItem(STORAGE_KEYS.AI_MAX_ALIVE_TABS)).toBeNull()
  })

  it('stores Infinity as -1 and rejects non-finite sleep values safely', () => {
    const { result } = renderHook(() => useAiLifecycleSettings())
    act(() => result.current.setSleepTimeoutMs(Infinity))
    expect(window.localStorage.getItem(STORAGE_KEYS.AI_SLEEP_TIMEOUT_MS)).toBe('-1')
    expect(result.current.sleepTimeoutMs).toBe(Infinity)

    act(() => result.current.setSleepTimeoutMs(Number.NaN))
    expect(window.localStorage.getItem(STORAGE_KEYS.AI_SLEEP_TIMEOUT_MS)).toBe('600000')
    expect(result.current.sleepTimeoutMs).toBe(10 * 60_000)
  })

  it('passes the normalized Infinity value to a functional setter', () => {
    const { result } = renderHook(() => useAiLifecycleSettings())
    act(() => result.current.setSleepTimeoutMs(Infinity))

    act(() => {
      result.current.setSleepTimeoutMs((previous) => (previous === Infinity ? 30_000 : 60_000))
    })

    expect(result.current.sleepTimeoutMs).toBe(30_000)
    expect(window.localStorage.getItem(STORAGE_KEYS.AI_SLEEP_TIMEOUT_MS)).toBe('30000')
  })

  it('updates a background timer only when its own sleep exemption changes', () => {
    vi.useFakeTimers()
    try {
      const settings = renderHook(() => useAiLifecycleSettings())
      const session = renderHook(() => {
        const { sleepTimeoutMs, isNeverSleepSite } = useAiLifecycleSettings()
        return useAiSessionSleep(false, sleepTimeoutMs, isNeverSleepSite, 'chatgpt')
      })
      const timeout = settings.result.current.sleepTimeoutMs
      const advance = (ms: number) => {
        act(() => {
          vi.advanceTimersByTime(ms)
        })
      }

      advance(timeout / 2)
      act(() => settings.result.current.toggleNeverSleepSite('chatgpt'))
      advance(timeout)
      expect(session.result.current.isSleeping).toBe(false)

      act(() => settings.result.current.toggleNeverSleepSite('chatgpt'))
      advance(timeout / 2)
      act(() => settings.result.current.toggleNeverSleepSite('claude'))
      advance(timeout / 2 - 1)
      expect(session.result.current.isSleeping).toBe(false)
      advance(1)
      expect(session.result.current.isSleeping).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('toggleNeverSleepSite adds and removes site ids', () => {
    const { result } = renderHook(() => useAiLifecycleSettings())

    act(() => result.current.toggleNeverSleepSite('chatgpt'))
    expect(result.current.neverSleepSiteIds).toEqual(['chatgpt'])
    expect(result.current.isNeverSleepSite('chatgpt')).toBe(true)

    act(() => result.current.toggleNeverSleepSite('claude'))
    expect(result.current.neverSleepSiteIds).toEqual(['chatgpt', 'claude'])

    act(() => result.current.toggleNeverSleepSite('chatgpt'))
    expect(result.current.neverSleepSiteIds).toEqual(['claude'])
    expect(result.current.isNeverSleepSite('chatgpt')).toBe(false)
  })

  it('setNeverSleepSiteIds replaces the list atomically', () => {
    const { result } = renderHook(() => useAiLifecycleSettings())

    act(() => result.current.setNeverSleepSiteIds(['gemini', 'perplexity']))
    expect(result.current.neverSleepSiteIds).toEqual(['gemini', 'perplexity'])
  })
})
