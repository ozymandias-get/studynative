/**
 * Tests for src/platform/electron/api/useAutomationApi.ts
 *
 * Covers script generation helpers for automation.
 */
import { electronApiMockFactory } from '../electronApiMock'

import {
  generateAutoSendScript,
  generateFocusScript
} from '@platform/electron/api/useAutomationApi'

import { getElectronApi } from '@shared/lib/electronApi'

import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@shared/lib/electronApi', () => electronApiMockFactory())

describe('useAutomationApi', () => {
  let mockAutomation: any

  beforeEach(() => {
    mockAutomation = {
      generateFocusScript: vi.fn().mockResolvedValue('console.log("focus")'),
      generateAutoSendScript: vi.fn().mockResolvedValue('console.log("autoSend")')
    }

    vi.mocked(getElectronApi).mockReturnValue({
      automation: mockAutomation
    } as any)
  })

  const mockConfig = {
    inputFingerprint: { tag: 'textarea', localPath: ['body'] },
    buttonFingerprint: { tag: 'button', text: 'Send' }
  }

  it('generateAutoSendScript generates auto-send script with text and optional params', async () => {
    const params = {
      config: mockConfig as any,
      text: 'Hello',
      submit: true,
      append: true
    }
    const script = await generateAutoSendScript(params)
    expect(mockAutomation.generateAutoSendScript).toHaveBeenCalledWith(
      mockConfig,
      'Hello',
      true,
      true
    )
    expect(script).toBe('console.log("autoSend")')

    mockAutomation.generateAutoSendScript.mockClear()
    const minimal = {
      config: mockConfig as any,
      text: 'Hi',
      submit: false
    }
    await generateAutoSendScript(minimal)
    // append === true evaluates to false when append is undefined
    expect(mockAutomation.generateAutoSendScript).toHaveBeenCalledWith(
      mockConfig,
      'Hi',
      false,
      false
    )
  })

  it('returns null when Electron API returns null', async () => {
    mockAutomation.generateFocusScript.mockResolvedValueOnce(null)
    const script = await generateFocusScript({ config: mockConfig as any })
    expect(script).toBeNull()
  })

  it('rejects when the Electron API is unavailable', async () => {
    vi.mocked(getElectronApi).mockReturnValue(null)
    await expect(generateFocusScript({ config: mockConfig as any })).rejects.toThrow()
  })
})
