import { reactI18nextMockFactory } from '../../../reactI18nextMock'

import { useSelectorsTabController } from '@features/settings/ui/selectors/hooks/useSelectorsTabController'

import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocked = vi.hoisted(() => ({
  tabs: [{ key: 'gemini' }],
  currentAI: 'gemini',
  activeTabId: 'tab-gemini',
  contentController: { executeJavaScript: vi.fn() } as any,
  openAiWorkspace: vi.fn(),
  showError: vi.fn(),
  showSuccess: vi.fn(),
  showWarning: vi.fn(),
  t: vi.fn((k: string) => k),
  deleteConfig: vi.fn().mockResolvedValue(undefined),
  saveAiConfig: vi.fn().mockResolvedValue(undefined),
  generateValidateSelectorsScript: vi.fn().mockResolvedValue('window.__test = true'),
  loggerError: vi.fn()
}))

vi.mock('@app/providers', () => ({
  useToastActions: () => ({
    showError: mocked.showError,
    showSuccess: mocked.showSuccess,
    showWarning: mocked.showWarning
  })
}))

vi.mock('@app/providers/ai-context', () => ({
  useAiTabActions: () => ({
    openAiWorkspace: mocked.openAiWorkspace
  }),
  useAiTabsList: () => mocked.tabs,
  useAiTabFocus: () => ({ activeTabId: mocked.activeTabId, currentAI: mocked.currentAI }),
  useAiContent: () => ({ getContentController: () => mocked.contentController }),
  useAiContentPresence: () => true
}))

vi.mock('@platform/electron/api/useAiApi', () => ({
  useSaveAiConfig: () => ({ mutateAsync: mocked.saveAiConfig, isPending: false })
}))

vi.mock('@platform/electron/api/useSettingsAiApi', () => ({
  useAiConfig: () => ({ data: { 'site.com': { submitMode: 'mixed', input: '#i', button: '#b' } } }),
  useDeleteAiConfig: () => ({ mutateAsync: mocked.deleteConfig, isPending: false })
}))

vi.mock('@platform/electron/api/automationApi', () => ({
  generateValidateSelectorsScript: mocked.generateValidateSelectorsScript
}))

vi.mock('@shared/lib/logger', () => ({
  Logger: { error: mocked.loggerError }
}))

vi.mock('react-i18next', () => reactI18nextMockFactory())

/** The selector entry every handleTestSelectors test passes for site.com. */
const entry = {
  hostname: 'site.com',
  config: { input: '#i', button: '#b', submitMode: 'mixed' }
} as never

const confirmPort = vi.fn(async (_options: unknown) => true)
const setConfirmAnswer = (value: boolean) => confirmPort.mockResolvedValue(value)

describe('useSelectorsTabController', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    confirmPort.mockReset()
    confirmPort.mockResolvedValue(true)
    mocked.currentAI = 'gemini'
    mocked.activeTabId = 'tab-gemini'
    mocked.contentController = {
      isReady: vi.fn(() => true),
      subscribeReady: vi.fn((listener: (isReady: boolean) => void) => {
        listener(true)
        return () => {}
      }),
      subscribeEvent: vi.fn((kind: string, handler: (event: unknown) => void) => {
        if (kind === 'dom-ready') handler({ kind: 'dom-ready' })
        return () => {}
      }),
      executeJavaScript: vi.fn(async (script: string) =>
        script === 'document.readyState' ? 'complete' : { success: true }
      )
    }
    mocked.generateValidateSelectorsScript.mockResolvedValue('window.__test = true')
  })

  it('aborts delete when user does not confirm', async () => {
    setConfirmAnswer(false)
    const { result } = renderHook(() => useSelectorsTabController({ confirm: confirmPort }))

    await act(async () => {
      await result.current.handleDeleteSelectors('site.com')
    })

    expect(mocked.deleteConfig).not.toHaveBeenCalled()
  })

  it('logs delete errors without throwing', async () => {
    setConfirmAnswer(true)
    mocked.deleteConfig.mockRejectedValueOnce(new Error('delete-failed'))
    const { result } = renderHook(() => useSelectorsTabController({ confirm: confirmPort }))

    await act(async () => {
      await result.current.handleDeleteSelectors('site.com')
    })

    expect(mocked.loggerError).toHaveBeenCalledWith('Failed to delete selectors', expect.any(Error))
  })

  it('normalizes invalid submit mode to mixed', async () => {
    const { result } = renderHook(() => useSelectorsTabController({ confirm: confirmPort }))

    await act(async () => {
      await result.current.handleSubmitModeChange('site.com', 'invalid' as never)
    })

    expect(mocked.saveAiConfig).toHaveBeenCalledWith({
      hostname: 'site.com',
      config: {
        version: 2,
        submitMode: 'mixed'
      }
    })
  })

  it('opens the platform workspace and resets its validation state', async () => {
    const { result } = renderHook(() => useSelectorsTabController({ confirm: confirmPort }))
    await act(async () => {
      result.current.handleOpenSite('gemini')
    })

    expect(mocked.openAiWorkspace).toHaveBeenCalledWith('gemini')
    expect(result.current.validationState.gemini).toEqual({ status: 'idle' })
  })

  it('shows warning when selector entry is missing', async () => {
    const { result } = renderHook(() => useSelectorsTabController({ confirm: confirmPort }))
    await act(async () => {
      await result.current.handleTestSelectors('gemini', null, 'card-a')
    })

    expect(mocked.showWarning).toHaveBeenCalledWith(
      'selectors_test_no_config',
      'toast_automation_title'
    )
  })

  it('opens the platform tab and parks the test instead of failing immediately', async () => {
    mocked.currentAI = 'chatgpt'
    const { result } = renderHook(() => useSelectorsTabController({ confirm: confirmPort }))

    await act(async () => {
      await result.current.handleTestSelectors('gemini', entry, 'card-b')
    })

    expect(mocked.openAiWorkspace).toHaveBeenCalledWith('gemini')
    expect(mocked.showWarning).not.toHaveBeenCalledWith(
      'selectors_test_requires_active_tab',
      expect.anything()
    )
    expect(result.current.validationState['card-b']).toEqual({ status: 'loading' })
  })

  it('runs the parked test once the opened tab becomes active', async () => {
    mocked.currentAI = 'chatgpt'
    const { result, rerender } = renderHook(() =>
      useSelectorsTabController({ confirm: confirmPort })
    )

    await act(async () => {
      await result.current.handleTestSelectors('gemini', entry, 'card-open')
    })

    mocked.currentAI = 'gemini'
    mocked.activeTabId = 'tab-gemini'

    await act(async () => {
      rerender()
      await Promise.resolve()
    })

    await vi.waitFor(() => {
      expect(result.current.validationState['card-open']).toEqual(
        expect.objectContaining({
          status: 'success',
          diagnostics: null
        })
      )
    })
    expect(mocked.openAiWorkspace).toHaveBeenCalledWith('gemini')
    expect(mocked.showSuccess).toHaveBeenCalledWith(
      'selectors_test_success',
      'toast_automation_title'
    )
  })

  it('waits for controller and document readiness before running the validation script', async () => {
    let isReady = false
    const readyListeners = new Set<(ready: boolean) => void>()
    const executeJavaScript = vi.fn(async (script: string) =>
      script === 'document.readyState' ? 'complete' : { success: true }
    )
    mocked.contentController = {
      isReady: () => isReady,
      subscribeReady: (listener: (ready: boolean) => void) => {
        readyListeners.add(listener)
        return () => {
          readyListeners.delete(listener)
        }
      },
      subscribeEvent: (kind: string, handler: (event: unknown) => void) => {
        if (kind === 'dom-ready' && isReady) handler({ kind: 'dom-ready' })
        return () => {}
      },
      executeJavaScript
    } as never
    const { result } = renderHook(() => useSelectorsTabController({ confirm: confirmPort }))

    let pending: Promise<void> = Promise.resolve()
    act(() => {
      pending = result.current.handleTestSelectors('gemini', entry, 'card-ready')
    })
    await Promise.resolve()
    expect(executeJavaScript).not.toHaveBeenCalledWith('window.__test = true')
    expect(result.current.validationState['card-ready']).toEqual({ status: 'loading' })

    isReady = true
    await act(async () => {
      for (const listener of readyListeners) listener(true)
      await pending
    })

    await vi.waitFor(() => {
      expect(result.current.validationState['card-ready']).toEqual(
        expect.objectContaining({ status: 'success' })
      )
    })
    expect(executeJavaScript).toHaveBeenCalledWith('window.__test = true')
  })

  it('maps execution error key and preserves diagnostics', async () => {
    mocked.contentController.executeJavaScript.mockResolvedValueOnce({
      success: false,
      error: 'selector_not_found',
      diagnostics: { matched: 0 }
    })
    const { result } = renderHook(() => useSelectorsTabController({ confirm: confirmPort }))

    await act(async () => {
      await result.current.handleTestSelectors('gemini', entry, 'card-c')
    })

    expect(mocked.showWarning).toHaveBeenCalledWith(
      'error_selector_not_found',
      'toast_automation_title'
    )
    expect(result.current.validationState['card-c']).toEqual(
      expect.objectContaining({
        status: 'error',
        error: 'error_selector_not_found',
        diagnostics: { matched: 0 }
      })
    )
  })

  it('handles missing script and execute errors with toast + logger', async () => {
    mocked.generateValidateSelectorsScript.mockResolvedValueOnce('')
    const { result } = renderHook(() => useSelectorsTabController({ confirm: confirmPort }))

    await act(async () => {
      await result.current.handleTestSelectors('gemini', entry, 'card-d')
    })
    expect(mocked.showError).toHaveBeenCalledWith('selectors_test_failed', 'toast_automation_title')
    expect(mocked.loggerError).toHaveBeenCalledWith(
      'Failed to validate selectors',
      expect.any(Error)
    )

    mocked.generateValidateSelectorsScript.mockResolvedValueOnce('window.__ok = true')
    mocked.contentController.executeJavaScript.mockRejectedValueOnce(new Error('exec-fail'))
    await act(async () => {
      await result.current.handleTestSelectors('gemini', entry, 'card-e')
    })
    expect(mocked.showError).toHaveBeenCalledWith('selectors_test_failed', 'toast_automation_title')
  })
})
