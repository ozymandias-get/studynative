import { useAiContentRegistry } from '@app/providers/ai/useAiContentRegistry'

import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

const controller = (id: string) => ({ id }) as never

describe('useAiContentRegistry', () => {
  it('tracks only the active tab and ignores background registrations for re-renders', () => {
    let renders = 0
    const { result, rerender } = renderHook(
      ({ activeTabId }: { activeTabId: string }) => {
        renders += 1
        return useAiContentRegistry(activeTabId)
      },
      { initialProps: { activeTabId: 'tab-1' } }
    )

    expect(result.current.hasActiveContent).toBe(false)
    const rendersBeforeBackground = renders

    act(() => {
      result.current.registerContent('tab-2', controller('tab-2'))
    })

    expect(result.current.hasActiveContent).toBe(false)
    expect(result.current.getContentController('tab-2')).not.toBeNull()
    expect(renders).toBe(rendersBeforeBackground)

    rerender({ activeTabId: 'tab-2' })
    expect(result.current.hasActiveContent).toBe(true)

    act(() => {
      result.current.registerContent('tab-2', null)
    })
    expect(result.current.hasActiveContent).toBe(false)
  })
})
