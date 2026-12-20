import { reactI18nextMockFactory } from '../../reactI18nextMock'

import DraftOverflowMenu from '@app/ui/aiSendComposer/DraftOverflowMenu'

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('react-i18next', () => reactI18nextMockFactory())

const mockConfirm = vi.fn()

vi.mock('@shared/hooks/useConfirmDialog', () => ({
  useConfirmDialog: () => ({ confirm: mockConfirm, props: {} })
}))

vi.mock('@app/components/ui/confirm-dialog', () => ({
  ConfirmDialog: () => null
}))

describe('DraftOverflowMenu', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('opens the confirmation directly from the compact delete control', async () => {
    mockConfirm.mockResolvedValueOnce(false)
    render(<DraftOverflowMenu onClearAll={vi.fn()} totalItems={2} itemIds={['a', 'b']} />)

    const trigger = screen.getByTestId('ai-draft-overflow')
    expect(trigger).toHaveAccessibleName('ai_send_clear_all')

    fireEvent.click(trigger)

    await waitFor(() => expect(mockConfirm).toHaveBeenCalledTimes(1))
    expect(mockConfirm.mock.calls[0][0]).toMatchObject({
      title: 'ai_send_clear_all',
      description: 'ai_send_clear_all_confirm'
    })
    expect(screen.queryByTestId('ai-draft-overflow-menu')).not.toBeInTheDocument()
  })

  it('does not request confirmation when the queue is empty or disabled', () => {
    const { rerender } = render(
      <DraftOverflowMenu onClearAll={vi.fn()} totalItems={0} itemIds={[]} />
    )

    fireEvent.click(screen.getByTestId('ai-draft-overflow'))
    expect(mockConfirm).not.toHaveBeenCalled()

    rerender(
      <DraftOverflowMenu onClearAll={vi.fn()} totalItems={2} itemIds={['a', 'b']} disabled />
    )
    fireEvent.click(screen.getByTestId('ai-draft-overflow'))
    expect(mockConfirm).not.toHaveBeenCalled()
  })

  it('asks again instead of deleting drafts added while the dialog was open', async () => {
    const onClearAll = vi.fn()
    let resolveFirstConfirm: (value: boolean) => void = () => undefined
    mockConfirm
      .mockReturnValueOnce(
        new Promise<boolean>((resolve) => {
          resolveFirstConfirm = resolve
        })
      )
      .mockResolvedValueOnce(true)

    const { rerender } = render(
      <DraftOverflowMenu onClearAll={onClearAll} totalItems={1} itemIds={['a']} />
    )

    fireEvent.click(screen.getByTestId('ai-draft-overflow'))

    // A draft is added while the confirmation is still open.
    rerender(<DraftOverflowMenu onClearAll={onClearAll} totalItems={2} itemIds={['a', 'b']} />)

    await act(async () => {
      resolveFirstConfirm(true)
    })

    await waitFor(() => expect(mockConfirm).toHaveBeenCalledTimes(2))
    expect(mockConfirm.mock.calls[1][0]).toMatchObject({
      description: 'ai_send_clear_all_confirm'
    })
    expect(onClearAll).toHaveBeenCalledTimes(1)
  })

  it('clears immediately when the queue is unchanged', async () => {
    const onClearAll = vi.fn()
    mockConfirm.mockResolvedValueOnce(true)

    render(<DraftOverflowMenu onClearAll={onClearAll} totalItems={2} itemIds={['a', 'b']} />)

    fireEvent.click(screen.getByTestId('ai-draft-overflow'))

    await waitFor(() => expect(onClearAll).toHaveBeenCalledTimes(1))
    expect(mockConfirm).toHaveBeenCalledTimes(1)
  })
})
