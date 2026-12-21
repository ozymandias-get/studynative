import { domSearchHelpers } from '@electron/features/automation/automationScripts/lib/domSearchHelpers'
import { siteStrategyRuntime } from '@electron/features/automation/automationScripts/lib/siteStrategyRuntime'

import { afterEach, describe, expect, it } from 'vitest'

import { stubRect } from './guestTestHelpers'

interface RuntimeStrategy {
  id: string
  produce: (kind: 'input' | 'button') => {
    element: Element
    matchedSelector: string
    strategy: 'provider'
  } | null
}

interface SiteStrategyRuntimeApi {
  list: (hostname: string) => RuntimeStrategy[]
  register: (strategy: {
    id: string
    match: { hostPatterns: string[]; priority?: number }
    produce: (kind: 'input' | 'button') => unknown
  }) => void
}

function loadRuntime(): SiteStrategyRuntimeApi {
  const harness = `
    const __installShadowRootRegistry = () => {};
    const __installShadowRootRegistryForWindow = () => {};
    const getShadowRootForHost = () => null;
    const uniqueStrings = (values) => Array.from(new Set((values || []).filter(Boolean)));
    ${domSearchHelpers}
    ${siteStrategyRuntime}
    __ensureBuiltinSiteStrategiesRegistered();
    return {
      register: __registerSiteStrategy,
      list: __listApplicableStrategies
    };
  `
  return new Function(harness)() as SiteStrategyRuntimeApi
}

function mockAllRects(root: ParentNode, width = 40, height = 40) {
  root.querySelectorAll('*').forEach((el) => stubRect(el, 0, 0, width, height))
}

function produce(
  runtime: SiteStrategyRuntimeApi,
  kind: 'input' | 'button',
  hostname = 'chatgpt.com'
) {
  const strategy = runtime.list(hostname).find((item) => item.id === 'builtin:generic')
  expect(strategy).toBeDefined()
  return strategy!.produce(kind)
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('siteStrategyRuntime', () => {
  it('registers only the generic built-in and keeps priority for custom strategies', () => {
    const runtime = loadRuntime()
    expect(runtime.list('claude.ai').map((s) => s.id)).toEqual(['builtin:generic'])
    expect(runtime.list('chatgpt.com').map((s) => s.id)).toEqual(['builtin:generic'])
    expect(runtime.list('chat.example.org').map((s) => s.id)).toEqual(['builtin:generic'])

    runtime.register({
      id: 'user:custom',
      match: { hostPatterns: ['chatgpt.com'], priority: 1000 },
      produce: () => null
    })
    expect(runtime.list('chatgpt.com')[0].id).toBe('user:custom')
    expect(runtime.list('chatgpt.com')[1].id).toBe('builtin:generic')
  })

  it('finds a visible textarea for input', () => {
    const runtime = loadRuntime()
    const textarea = document.createElement('textarea')
    stubRect(textarea, 0, 0, 200, 40)
    document.body.appendChild(textarea)

    const result = produce(runtime, 'input')
    expect(result?.element).toBe(textarea)
    expect(result?.matchedSelector).toContain('textarea')
  })

  it('returns null when nothing is findable, for input and for button', () => {
    const runtime = loadRuntime()
    expect(produce(runtime, 'input')).toBeNull()

    const tiny = document.createElement('textarea')
    stubRect(tiny, 0, 0, 10, 5)
    document.body.appendChild(tiny)

    expect(produce(runtime, 'input')).toBeNull()
    expect(produce(runtime, 'button')).toBeNull()
  })

  it('finds a send button with aria-label', () => {
    const runtime = loadRuntime()
    const button = document.createElement('button')
    button.setAttribute('aria-label', 'Send message')
    stubRect(button, 0, 0, 40, 20)
    document.body.appendChild(button)

    const result = produce(runtime, 'button')
    expect(result?.element).toBe(button)
  })

  it('picks the composer submit button on the measured chatgpt.com shape', () => {
    document.body.innerHTML = `
      <div data-composer-layout="single-line">
        <div class="ComposerLayoutBody" data-composer-body>
          <div data-rich-text-layout="single-line">
            <div contenteditable="true" role="textbox" class="ProseMirror"
                 data-composer-markdown="" aria-label="ChatGPT'ye sor"></div>
          </div>
          <button type="button" aria-label="Dosyaları ve daha fazlasını ekle"
                  data-composer-navigation-target="add-context"></button>
          <button type="button" aria-label="Dikte et" aria-busy="false"></button>
          <button type="button" aria-label="Sesli iletişimi başlat"></button>
          <button type="submit" aria-label="Gönder" class="size-token-button-composer"></button>
        </div>
      </div>
    `
    mockAllRects(document.body)

    const result = produce(loadRuntime(), 'button')
    expect(result?.element.getAttribute('aria-label')).toBe('Gönder')
  })

  it('never resolves the ChatGPT dictation button, which carries no data attribute', () => {
    document.body.innerHTML = `
      <div data-composer-body>
        <div contenteditable="true" role="textbox" class="ProseMirror"></div>
        <button id="dictate" type="button" aria-label="Dikte et" aria-busy="false"></button>
      </div>
    `
    mockAllRects(document.body)

    expect(produce(loadRuntime(), 'button')).toBeNull()
  })

  it('never resolves the ChatGPT voice-chat button', () => {
    document.body.innerHTML = `
      <div data-composer-body>
        <div contenteditable="true" role="textbox" class="ProseMirror"></div>
        <button id="voice" type="button" aria-label="Sesli iletişimi başlat"></button>
      </div>
    `
    mockAllRects(document.body)

    expect(produce(loadRuntime(), 'button')).toBeNull()
  })

  it('scopes the send search to the composer instead of the whole page', () => {
    document.body.innerHTML = `
      <header>
        <button id="header-send" aria-label="Send message"></button>
      </header>
      <div data-composer-body>
        <div class="text-size-chat in-[[data-composer-body]:has([data-composer-expand-toggle])]">
          <div contenteditable="true" role="textbox" class="ProseMirror"
               data-composer-markdown=""></div>
        </div>
        <button id="composer-send" type="submit" aria-label="Gönder"></button>
      </div>
    `
    mockAllRects(document.body)

    const result = produce(loadRuntime(), 'button')
    expect(result?.element).toBe(document.getElementById('composer-send'))
    expect(result?.matchedSelector).toBe('generic:button:composer:submit')
  })

  it('does not let the unscoped [aria-label*=Send] rule outrank button[aria-label*=Send]', () => {
    document.body.innerHTML = `
      <div class="composer">
        <span id="not-a-button" aria-label="Send feedback"></span>
        <textarea></textarea>
        <button id="real-send" aria-label="Send message">→</button>
      </div>
    `
    mockAllRects(document.body)

    const result = produce(loadRuntime(), 'button')
    expect(result?.element).toBe(document.getElementById('real-send'))
  })

  it('looks for the send button inside the composer before searching the whole page', () => {
    document.body.innerHTML = `
      <header>
        <button id="header-send" aria-label="Send message">→</button>
      </header>
      <form class="composer-form">
        <textarea></textarea>
        <button id="composer-send" aria-label="Send message">→</button>
      </form>
    `
    mockAllRects(document.body)

    const result = produce(loadRuntime(), 'button')
    expect(result?.element).toBe(document.getElementById('composer-send'))
  })

  it('falls back to the page-wide search when the composer holds no button', () => {
    document.body.innerHTML = `
      <header>
        <button id="header-send" aria-label="Send message">→</button>
      </header>
      <form class="composer-form">
        <textarea></textarea>
      </form>
    `
    mockAllRects(document.body)

    const result = produce(loadRuntime(), 'button')
    expect(result?.element).toBe(document.getElementById('header-send'))
  })

  it('never returns a dictation (microphone) control as the send button', () => {
    for (const attribute of [
      'data-start-dictation',
      'data-cancel-dictation',
      'data-submit-dictation'
    ]) {
      document.body.innerHTML = `
        <form>
          <textarea></textarea>
          <button id="mic" type="submit" ${attribute}
                  aria-label="Dikteyi başlatma">🎙</button>
        </form>
      `
      mockAllRects(document.body)

      const result = produce(loadRuntime(), 'button')
      expect(result, `${attribute} must not be resolved as the send button`).toBeNull()
    }
  })

  it('skips the dictation control and returns the real send button next to it', () => {
    document.body.innerHTML = `
      <form>
        <textarea></textarea>
        <button id="mic" type="button" data-start-dictation
                aria-label="Dikteyi başlatma">🎙</button>
        <button id="send" type="submit"
                aria-label="Mesaj gönder">→</button>
      </form>
    `
    mockAllRects(document.body)

    const result = produce(loadRuntime(), 'button')
    expect(result?.element).toBe(document.getElementById('send'))
  })

  it('does not resolve a send button that is still hidden (empty composer state)', () => {
    document.body.innerHTML = `
      <form>
        <textarea></textarea>
        <button id="hidden-send" type="submit" hidden
                aria-label="Mesaj gönder">→</button>
      </form>
    `
    mockAllRects(document.body)

    expect(produce(loadRuntime(), 'button')).toBeNull()
  })
})
