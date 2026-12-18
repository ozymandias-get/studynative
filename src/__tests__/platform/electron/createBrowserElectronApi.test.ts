import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createBrowserElectronApi } from '../../../../src/platform/electron/createBrowserElectronApi'

describe('createBrowserElectronApi', () => {
  let originalClipboardDescriptor: PropertyDescriptor | undefined

  beforeEach(() => {
    originalClipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
  })

  afterEach(() => {
    // Restore navigator.clipboard to prevent state leaking across test files
    if (originalClipboardDescriptor) {
      Object.defineProperty(navigator, 'clipboard', originalClipboardDescriptor)
    } else {
      delete (navigator as unknown as Record<string, unknown>).clipboard
    }
  })

  it('blocks unsafe external URL protocols and reports popup-blocked opens', async () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null)
    const api = createBrowserElectronApi()

    expect(await api.openExternal('javascript:alert(1)')).toBe(false)
    expect(await api.openExternal('https://example.com')).toBe(false)
    expect(openSpy).toHaveBeenCalledTimes(1)

    openSpy.mockImplementation(() => ({}) as Window)
    expect(await api.openExternal('https://example.com')).toBe(true)
  })

  it('applies name/url limits and duplicate checks to custom AI entries', async () => {
    const api = createBrowserElectronApi()

    expect(
      (
        await api.addCustomAi({
          name: 'x'.repeat(81),
          url: 'https://example.com/tool'
        })
      ).ok
    ).toBe(false)
    expect(
      (
        await api.addCustomAi({
          name: 'Long URL',
          url: `https://example.com/${'a'.repeat(2048)}`
        })
      ).ok
    ).toBe(false)

    expect(
      (
        await api.addCustomAi({
          name: 'My Tool',
          url: 'https://example.com/tool'
        })
      ).ok
    ).toBe(true)
    expect(
      (
        await api.addCustomAi({
          name: 'my tool',
          url: 'https://example.com/other'
        })
      ).ok
    ).toBe(false)
    expect(
      (
        await api.addCustomAi({
          name: 'Other Tool',
          url: 'https://example.com/tool'
        })
      ).ok
    ).toBe(false)
  })

  it('stores and exposes custom AI platforms in registry', async () => {
    const api = createBrowserElectronApi()
    const result = await api.addCustomAi({
      name: 'My Tool',
      url: 'https://example.com/tool'
    })
    expect(result.ok).toBe(true)

    const registry = (await api.getAiRegistry())!
    expect(
      Object.values(registry.aiRegistry).some((platform) => platform.displayName === 'My Tool')
    ).toBe(true)
  })

  it('rejects custom AI entries with unsafe protocols', async () => {
    const api = createBrowserElectronApi()
    const result = await api.addCustomAi({
      name: 'Unsafe Tool',
      url: 'javascript:alert(1)'
    })

    expect(result.ok).toBe(false)
  })

  it('uses clipboard writeText in browser fallback copy', async () => {
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText }
    })

    const api = createBrowserElectronApi()
    expect(await api.copyTextToClipboard('hello')).toBe(true)
    expect(writeText).toHaveBeenCalledWith('hello')
  })
})
