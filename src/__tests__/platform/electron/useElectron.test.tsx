import { createQueryClientWrapper, electronApiMockFactory } from './electronApiMock'

import { useElectronMutation, useElectronQuery } from '@platform/electron/useElectron'

import { getElectronApi } from '@shared/lib/electronApi'

import { renderHook, waitFor } from '@testing-library/react'
import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const showErrorMock = vi.fn()

vi.mock('@shared/lib/electronApi', () => electronApiMockFactory())

vi.mock('@shared/stores/toastStore', () => ({
  useToastActions: () => ({
    showError: showErrorMock
  })
}))

describe('useElectron', () => {
  let wrapper: React.FC<{ children: React.ReactNode }>
  let mockElectronApi: any

  beforeEach(() => {
    showErrorMock.mockReset()

    wrapper = createQueryClientWrapper().wrapper

    mockElectronApi = {
      testQuery: vi.fn().mockResolvedValue('query-data'),
      testMutation: vi.fn().mockResolvedValue('mutation-success')
    }
    vi.mocked(getElectronApi).mockReturnValue(mockElectronApi)
  })

  describe('useElectronQuery', () => {
    it('successfully fetches query data from the Electron API', async () => {
      const { result } = renderHook(
        () =>
          useElectronQuery({
            key: ['test-query-key'],
            queryFn: (api: any) => api.testQuery()
          }),
        { wrapper }
      )

      await waitFor(() => expect(result.current.isSuccess).toBe(true))

      expect(mockElectronApi.testQuery).toHaveBeenCalled()
      expect(result.current.data).toBe('query-data')
    })

    it('restores the IPC error code and clean message after a contextBridge copy', async () => {
      // contextBridge copies an Error by its standard fields only. The custom
      // `code` property attached in preload is lost, so the code must travel in
      // the message and be reconstructed at the renderer seam.
      // Electron may adjust the copied message's prefix; the marker can appear
      // anywhere before the original text.
      mockElectronApi.testQuery.mockRejectedValue(
        new Error('Error: [IPC:invalid_input] Not a PDF file')
      )

      const { result } = renderHook(
        () =>
          useElectronQuery({
            key: ['test-query-bridge-error'],
            queryFn: (api: any) => api.testQuery()
          }),
        { wrapper }
      )

      await waitFor(() => expect(result.current.isError).toBe(true))
      expect(result.current.error).toMatchObject({
        message: 'Not a PDF file',
        code: 'invalid_input'
      })
    })
  })

  describe('useElectronMutation', () => {
    it('successfully executes a mutation using the Electron API', async () => {
      const { result } = renderHook(
        () =>
          useElectronMutation<string, { val: string }>((api: any, vars) => api.testMutation(vars), {
            errorMessage: 'Failed'
          }),
        { wrapper }
      )

      const mutateRes = await result.current.mutateAsync({ val: 'input-val' })
      expect(mockElectronApi.testMutation).toHaveBeenCalledWith({ val: 'input-val' })
      expect(mutateRes).toBe('mutation-success')
    })

    it('invokes the custom onError and shows an error toast on mutation failure', async () => {
      const customOnError = vi.fn()
      mockElectronApi.testMutation.mockRejectedValue(new Error('IPC Connection Error'))

      const { result } = renderHook(
        () =>
          useElectronMutation<string, void>((api: any) => api.testMutation(), {
            errorMessage: 'Custom Mutation Failed',
            onError: customOnError
          }),
        { wrapper }
      )

      try {
        await result.current.mutateAsync()
      } catch {
        // Expected rejection
      }

      expect(customOnError).toHaveBeenCalled()
      expect(showErrorMock).toHaveBeenCalledWith(
        'Custom Mutation Failed',
        'Error',
        undefined,
        undefined
      )
    })

    it('restores the IPC error code on a mutation rejection crossing contextBridge', async () => {
      mockElectronApi.testMutation.mockRejectedValue(
        new Error('[IPC:invalid_input] Not a PDF file')
      )

      const { result } = renderHook(
        () =>
          useElectronMutation<string, void>((api: any) => api.testMutation(), {
            showErrorToast: false
          }),
        { wrapper }
      )

      let caught: unknown
      try {
        await result.current.mutateAsync()
      } catch (error) {
        caught = error
      }

      expect(caught).toBeInstanceOf(Error)
      expect(caught).toMatchObject({
        message: 'Not a PDF file',
        code: 'invalid_input'
      })
    })
  })
})
