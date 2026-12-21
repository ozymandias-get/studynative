/**
 * Tests for electron/core/cacheScheduler.ts
 *
 * startCacheScheduler/stopCacheScheduler set up intervals and
 * idle detection. Tests verify they wire up correctly without
 * actually running cleanup.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mockRunIdleCleanup = vi.fn().mockResolvedValue(undefined)
const mockRunQuickCheck = vi.fn().mockResolvedValue(undefined)
const mockStartIdleDetection = vi.fn()
const mockStopIdleDetection = vi.fn()
const mockMeasureSmartState = vi.fn().mockResolvedValue({
  breakdown: {
    total: 0,
    chromiumCache: 0,
    codeCache: 0,
    gpuCache: 0,
    partitionCaches: {},
    tempFiles: 0
  },
  pressure: {
    level: 'normal' as const,
    percentage: 0,
    usedBytes: 0,
    limitBytes: 1024 * 1024 * 1024,
    excessBytes: 0,
    shouldAutoClean: false
  },
  recommendation: { action: 'none', reason: 'normal', targetPartitions: [], estimatedFreeBytes: 0 }
})

const normalPressure = {
  level: 'normal' as const,
  percentage: 0,
  usedBytes: 0,
  limitBytes: 1024 * 1024 * 1024,
  excessBytes: 0,
  shouldAutoClean: false
}

vi.mock('@electron/core/cacheCleanup', () => ({
  runIdleCleanup: (...args: any[]) => mockRunIdleCleanup(...args),
  runQuickCheck: (...args: any[]) => mockRunQuickCheck(...args),
  startIdleDetection: (cb: () => void, onActive?: () => void) =>
    mockStartIdleDetection(cb, onActive),
  stopIdleDetection: () => mockStopIdleDetection()
}))

vi.mock('@electron/core/cacheMonitor', () => ({
  measureSmartCacheState: (...args: any[]) => mockMeasureSmartState(...args),
  measureCacheBreakdown: vi.fn().mockResolvedValue({
    total: 0,
    chromiumCache: 0,
    codeCache: 0,
    gpuCache: 0,
    partitionCaches: {},
    tempFiles: 0
  })
}))

vi.mock('@electron/core/smartCachePolicy', async () => {
  const actual = await vi.importActual<typeof import('@electron/core/smartCachePolicy')>(
    '@electron/core/smartCachePolicy'
  )
  return {
    ...actual,
    shouldTriggerAutoClean: vi.fn(() => false)
  }
})

vi.mock('@electron/core/logger', () => ({
  Logger: {
    info: vi.fn(),
    error: vi.fn()
  }
}))

const { startCacheScheduler, stopCacheScheduler } = await import('@electron/core/cacheScheduler')

/** Mirrors SMART_CHECK_INTERVAL_MS in cacheScheduler.ts. */
const SMART_TICK_MS = 5 * 60 * 1000

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
})

afterEach(() => {
  stopCacheScheduler()
  vi.useRealTimers()
})

describe('cacheScheduler', () => {
  describe('startCacheScheduler', () => {
    it('does not start duplicate timers on second call', () => {
      startCacheScheduler()
      startCacheScheduler()
      expect(mockStartIdleDetection).toHaveBeenCalledTimes(1)
    })

    it('hands the already-measured total to runQuickCheck instead of re-walking', async () => {
      // runSmartForegroundCheck already measured the whole userData tree to
      // derive the pressure level. Re-measuring it inside runQuickCheck doubled
      // the recursive directory walks on every tick.
      mockMeasureSmartState.mockResolvedValueOnce({
        breakdown: {
          total: 12345,
          chromiumCache: 0,
          codeCache: 0,
          gpuCache: 0,
          partitionCaches: {},
          tempFiles: 0
        },
        pressure: normalPressure,
        recommendation: {
          action: 'none',
          reason: 'normal',
          targetPartitions: [],
          estimatedFreeBytes: 0
        }
      })

      startCacheScheduler()
      vi.advanceTimersByTime(SMART_TICK_MS)
      await vi.advanceTimersByTimeAsync(0)
      await Promise.resolve()

      expect(mockRunQuickCheck).toHaveBeenCalledWith(12345)
    })

    it('runs the idle sweep when the recommendation names a cleanup action', async () => {
      // Warning pressure is below the hard cap, so runQuickCheck() deletes
      // nothing; the auto-clean path must still perform the idle sweep.
      const { shouldTriggerAutoClean } = await import('@electron/core/smartCachePolicy')
      vi.mocked(shouldTriggerAutoClean).mockReturnValueOnce(true)

      mockMeasureSmartState.mockResolvedValueOnce({
        breakdown: {
          total: 777,
          chromiumCache: 0,
          codeCache: 0,
          gpuCache: 0,
          partitionCaches: {},
          tempFiles: 0
        },
        pressure: {
          level: 'warning' as const,
          percentage: 80,
          usedBytes: 777,
          limitBytes: 1000,
          excessBytes: 0,
          shouldAutoClean: true
        },
        recommendation: {
          action: 'clean_cold',
          reason: 'warning_over_partition_limit',
          targetPartitions: ['chatgpt'],
          estimatedFreeBytes: 100
        }
      })

      startCacheScheduler()
      vi.advanceTimersByTime(SMART_TICK_MS)
      await vi.advanceTimersByTimeAsync(0)
      await Promise.resolve()

      expect(mockRunIdleCleanup).toHaveBeenCalledTimes(1)
      expect(mockRunQuickCheck).not.toHaveBeenCalled()
    })

    it('does not run the idle sweep when the policy recommendation is none', async () => {
      const { shouldTriggerAutoClean } = await import('@electron/core/smartCachePolicy')
      vi.mocked(shouldTriggerAutoClean).mockReturnValueOnce(true)

      mockMeasureSmartState.mockResolvedValueOnce({
        breakdown: {
          total: 777,
          chromiumCache: 0,
          codeCache: 0,
          gpuCache: 0,
          partitionCaches: {},
          tempFiles: 0
        },
        pressure: {
          level: 'warning' as const,
          percentage: 80,
          usedBytes: 777,
          limitBytes: 1000,
          excessBytes: 0,
          shouldAutoClean: true
        },
        recommendation: {
          action: 'none',
          reason: 'warning_monitor',
          targetPartitions: [],
          estimatedFreeBytes: 0
        }
      })

      startCacheScheduler()
      vi.advanceTimersByTime(SMART_TICK_MS)
      await vi.advanceTimersByTimeAsync(0)
      await Promise.resolve()

      expect(mockRunIdleCleanup).not.toHaveBeenCalled()
    })

    it('does not start the auto-clean cooldown when the fallback quick check frees nothing', async () => {
      // Earlier tests may have marked a cleanup; move past the cooldown so
      // this test starts from a clean throttle window.
      vi.setSystemTime(Date.now() + 11 * 60 * 1000)
      mockMeasureSmartState.mockRejectedValueOnce(new Error('measurement failed'))
      mockRunQuickCheck.mockResolvedValueOnce({
        filesDeleted: 0,
        bytesFreed: 0,
        errors: 0,
        duration: 0
      })

      startCacheScheduler()
      vi.advanceTimersByTime(SMART_TICK_MS)
      await vi.advanceTimersByTimeAsync(0)
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
      expect(mockRunQuickCheck).toHaveBeenCalledTimes(1)

      vi.advanceTimersByTime(SMART_TICK_MS)
      await vi.advanceTimersByTimeAsync(0)
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
      expect(mockRunQuickCheck).toHaveBeenCalledTimes(2)
    })

    it('drives the smart check from a single timer', async () => {
      // A 15-minute foreground timer used to call the exact same function as
      // the 5-minute smart timer, so every 15-minute boundary paid for a second
      // full tree walk. One hour must now produce exactly 12 ticks, not 12 + 4.
      // Move past any cooldown left by an earlier test in this shared module.
      vi.setSystemTime(Date.now() + 11 * 60 * 1000)
      startCacheScheduler()

      for (let tick = 0; tick < 12; tick += 1) {
        vi.advanceTimersByTime(SMART_TICK_MS)
        await vi.advanceTimersByTimeAsync(0)
        await Promise.resolve()
      }

      expect(mockRunQuickCheck).toHaveBeenCalledTimes(12)
    })

    it('idle detection callback triggers runIdleCleanup', () => {
      startCacheScheduler()
      const idleCallback = mockStartIdleDetection.mock.calls[0][0]

      idleCallback()
      expect(mockRunIdleCleanup).toHaveBeenCalledTimes(1)
    })

    it('stops the idle repeat cleanup when the user becomes active', () => {
      startCacheScheduler()
      const idleCallback = mockStartIdleDetection.mock.calls[0][0]
      const activeCallback = mockStartIdleDetection.mock.calls[0][1]

      idleCallback()
      expect(mockRunIdleCleanup).toHaveBeenCalledTimes(1)

      activeCallback()
      vi.advanceTimersByTime(30 * 60 * 1000)
      expect(mockRunIdleCleanup).toHaveBeenCalledTimes(1)
    })
  })

  describe('stopCacheScheduler', () => {
    it('stops idle detection', () => {
      startCacheScheduler()
      stopCacheScheduler()
      expect(mockStopIdleDetection).toHaveBeenCalled()
    })

    it('stops foreground interval', () => {
      startCacheScheduler()
      stopCacheScheduler()
      // Advance time — no more quick checks should fire
      vi.advanceTimersByTime(30 * 60 * 1000)
      const callsBefore = mockRunQuickCheck.mock.calls.length
      // The calls that happened during start are already recorded
      // After stop there should be no new calls
      vi.advanceTimersByTime(30 * 60 * 1000)
      expect(mockRunQuickCheck.mock.calls.length).toBe(callsBefore)
    })
  })
})
