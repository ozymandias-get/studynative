import { useCheckForUpdates } from '@platform/electron/api/useSystemApi'

import { useUpdate } from '@app/providers/useUpdate'

import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@platform/electron/api/useSystemApi', () => ({
  useCheckForUpdates: vi.fn()
}))

describe('useUpdate', () => {
  let mockRefetch: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.clearAllMocks()
    mockRefetch = vi.fn()
    vi.mocked(useCheckForUpdates).mockReturnValue({
      data: undefined,
      isFetching: false,
      isFetched: false,
      refetch: mockRefetch
    } as any)
  })

  it('only observes the shared query cache without enabling an early fetch', () => {
    const { result } = renderHook(() => useUpdate())

    expect(useCheckForUpdates).toHaveBeenCalledWith(false)
    expect(result.current).toMatchObject({
      hasUpdateAvailable: false,
      updateInfo: null,
      isCheckingUpdate: false,
      hasCheckedUpdate: false
    })
  })

  it('exposes available update data and fetch state', () => {
    vi.mocked(useCheckForUpdates).mockReturnValue({
      data: { available: true, version: '1.2.3' },
      isFetching: true,
      isFetched: true,
      refetch: mockRefetch
    } as any)

    const { result } = renderHook(() => useUpdate())

    expect(result.current.hasUpdateAvailable).toBe(true)
    expect(result.current.updateInfo?.version).toBe('1.2.3')
    expect(result.current.isCheckingUpdate).toBe(true)
    expect(result.current.hasCheckedUpdate).toBe(true)
  })

  it('returns the refetched result and falls back when refetch has no data', async () => {
    mockRefetch.mockResolvedValueOnce({ data: { available: true, version: '2.0.0' } })
    const { result } = renderHook(() => useUpdate())

    await act(async () => {
      await expect(result.current.checkForUpdates()).resolves.toEqual({
        available: true,
        version: '2.0.0'
      })
    })

    mockRefetch.mockResolvedValueOnce({ data: undefined })
    await act(async () => {
      await expect(result.current.checkForUpdates()).resolves.toEqual({
        available: false,
        error: 'Refetch failed'
      })
    })
    expect(mockRefetch).toHaveBeenCalledTimes(2)
  })
})
