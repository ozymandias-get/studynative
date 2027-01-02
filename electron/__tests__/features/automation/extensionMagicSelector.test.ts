/**
 * The page-side half of the Chrome magic selector.
 *
 * The content script is injected on demand and must behave like a temporary
 * tool, not like a resident observer: it highlights what is under the pointer,
 * swallows the click that would otherwise press the real button, and removes
 * every listener and node once the pick is sent or cancelled.
 *
 * The engine it drives is the same generated file the Electron picker uses, so
 * these tests exercise the real selector algorithm, not a stub.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { stubRect } from './guestTestHelpers'

const EXTENSION_DIR = path.join(process.cwd(), 'extensions/studynative-session-extension/content')
const ENGINE_SOURCE = readFileSync(path.join(EXTENSION_DIR, 'selector-engine.js'), 'utf-8')
const CONTENT_HELPERS_SOURCE = readFileSync(path.join(EXTENSION_DIR, 'contentHelpers.js'), 'utf-8')
const PICKER_SOURCE = readFileSync(path.join(EXTENSION_DIR, 'picker.js'), 'utf-8')

interface SentMessage {
  type: string
  sessionId?: string
  field?: string
  payload?: {
    selector?: string
    candidates?: string[]
    fingerprint?: Record<string, unknown>
    input?: {
      selector: string
      candidates: string[]
      fingerprint?: Record<string, unknown>
      sourceUrl: string
    }
    button?: {
      selector: string
      candidates: string[]
      fingerprint?: Record<string, unknown>
      sourceUrl: string
    }
    sourceUrl: string
  }
}

interface ChromeDouble {
  runtime: {
    sendMessage: (message: SentMessage, callback: (response: unknown) => void) => void
    onMessage: {
      addListener: (listener: (message: unknown) => void) => void
      removeListener: (listener: (message: unknown) => void) => void
    }
    lastError: undefined
  }
}

interface Harness {
  chrome: ChromeDouble
  sent: SentMessage[]
  respond: (response: unknown) => void
  listeners: ((message: unknown) => void)[]
  init: (options?: {
    sessionId?: string
    field?: 'input' | 'button' | 'pair'
    mode?: 'single' | 'guided' | 'auto'
  }) => void
}

function createHarness(): Harness {
  const sent: SentMessage[] = []
  const listeners: ((message: unknown) => void)[] = []
  let pending: ((response: unknown) => void) | null = null

  const chrome: ChromeDouble = {
    runtime: {
      sendMessage: (message, callback) => {
        sent.push(message)
        pending = callback
        // The worker answers asynchronously; tests decide what it says.
      },
      onMessage: {
        addListener: (listener) => listeners.push(listener),
        removeListener: (listener) => {
          const index = listeners.indexOf(listener)
          if (index >= 0) listeners.splice(index, 1)
        }
      },
      lastError: undefined
    }
  }

  const harness: Harness = {
    chrome,
    sent,
    listeners,
    respond: (response) => {
      const callback = pending
      pending = null
      callback?.(response)
    },
    init: (options = {}) => {
      for (const listener of listeners) {
        listener({
          type: 'studynative_selector_init',
          sessionId: options.sessionId ?? 'session-1',
          mode: options.mode ?? (options.field === 'pair' ? 'guided' : 'single'),
          field: options.field ?? 'input'
        })
      }
    }
  }

  vi.stubGlobal('chrome', chrome)
  // `magicSelector.js` injects `contentHelpers.js` before the picker; the
  // content script destructures the shared helpers from those globals, so run
  // it first here too.
  new Function(CONTENT_HELPERS_SOURCE)()
  ;(globalThis as { StudyNativeSelectorEngine?: unknown }).StudyNativeSelectorEngine = new Function(
    `${ENGINE_SOURCE}\n;return StudyNativeSelectorEngine;`
  )()
  // The picker UI lives in a closed shadow root. Tests opt into a handle the
  // content script would never expose to the page world.
  ;(globalThis as { __studynativePickerTestHandles?: boolean }).__studynativePickerTestHandles =
    true
  ;(
    globalThis as { __studynativePickerTestTrustedEvents?: WeakSet<Event> }
  ).__studynativePickerTestTrustedEvents = trustedEvents
  new Function(PICKER_SOURCE)()
  return harness
}

/** A DOM event the picker accepts as a real user action. */
const trustedEvents = new WeakSet<Event>()
function trustedEvent<T extends Event>(event: T): T {
  trustedEvents.add(event)
  return event
}

function pickerHost(): HTMLElement | null {
  return document.querySelector('[data-studynative-picker-ui]')
}

function shadowButton(_host: HTMLElement, index: number): HTMLButtonElement {
  const ui = (
    globalThis as {
      __studynativePickerTestUi?: {
        panel?: HTMLElement
        shadow?: ShadowRoot
        confirmButton?: HTMLButtonElement
        reselectButton?: HTMLButtonElement
        cancelButton?: HTMLButtonElement
      }
    }
  ).__studynativePickerTestUi
  if (!ui?.shadow) throw new Error('the picker UI must expose its shadow root to the test harness')
  const panelButtons = ui.panel
    ? [...ui.panel.querySelectorAll('button')].filter((btn) => btn.style.display !== 'none')
    : []
  const button = panelButtons[index] ?? ui.shadow.querySelectorAll('button')[index]
  if (!button) throw new Error(`missing picker button ${index}`)
  return button as HTMLButtonElement
}

function shadowActionButton(action: string): HTMLButtonElement {
  const root = (globalThis as { __studynativePickerTestUi?: { shadow?: ShadowRoot } })
    .__studynativePickerTestUi?.shadow
  if (!root) throw new Error('the picker UI must expose its shadow root to the test harness')
  const button = root.querySelector(`button[data-studynative-action="${action}"]`)
  if (!button) throw new Error(`missing picker action button ${action}`)
  return button as HTMLButtonElement
}

function pointerDown(element: Element, trusted = true): MouseEvent {
  const event = new window.MouseEvent('pointerdown', {
    bubbles: true,
    cancelable: true,
    button: 0
  })
  if (trusted) trustedEvent(event)
  element.dispatchEvent(event)
  return event
}

function keydown(key: string, trusted = true): KeyboardEvent {
  const event = new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
  if (trusted) trustedEvent(event)
  window.dispatchEvent(event)
  return event
}

function clickButton(button: HTMLButtonElement, trusted = true): void {
  const event = new window.MouseEvent('click', { bubbles: true, cancelable: true })
  if (trusted) trustedEvent(event)
  button.dispatchEvent(event)
}

describe('chrome magic selector content script', () => {
  beforeEach(() => {
    const cleanup = (globalThis as { __studynativePickerCleanup?: () => void })
      .__studynativePickerCleanup
    cleanup?.()
    delete (globalThis as { __studynativePickerCleanup?: unknown }).__studynativePickerCleanup
    delete (globalThis as { __studynativePickerTestUi?: unknown }).__studynativePickerTestUi
    for (const host of document.querySelectorAll('[data-studynative-picker-ui]')) host.remove()
    document.body.replaceChildren()
  })

  afterEach(() => {
    const cleanup = (globalThis as { __studynativePickerCleanup?: () => void })
      .__studynativePickerCleanup
    cleanup?.()
    delete (globalThis as { __studynativePickerCleanup?: unknown }).__studynativePickerCleanup
    delete (globalThis as { __studynativePickerTestUi?: unknown }).__studynativePickerTestUi
    delete (globalThis as { __studynativePickerTestHandles?: unknown })
      .__studynativePickerTestHandles
    delete (globalThis as { __studynativePickerTestTrustedEvents?: unknown })
      .__studynativePickerTestTrustedEvents
    vi.unstubAllGlobals()
  })

  it('picks the element under the pointer without pressing the page button', async () => {
    const harness = createHarness()
    const button = document.createElement('button')
    button.setAttribute('data-testid', 'send-button')
    button.setAttribute('aria-label', 'Send message')
    const pageClick = vi.fn()
    button.addEventListener('click', pageClick)
    document.body.appendChild(button)

    harness.init({ field: 'button' })
    const event = pointerDown(button)

    expect(event.defaultPrevented).toBe(true)
    expect(pageClick).not.toHaveBeenCalled()
    expect(pickerHost()).not.toBeNull()

    const confirm = shadowButton(pickerHost() as HTMLElement, 0)
    clickButton(confirm)

    const result = harness.sent.find((message) => message.type === 'selector_pick_result')
    expect(result?.sessionId).toBe('session-1')
    expect(result?.field).toBe('button')
    expect(result?.payload?.selector).toBe('button[data-testid="send-button"]')
    expect(result?.payload?.candidates).toContain('button[data-testid="send-button"]')
    const expectedUrl = new URL(window.location.href)
    expect(result?.payload?.sourceUrl).toBe(`${expectedUrl.origin}${expectedUrl.pathname || '/'}`)
  })

  it('omits query/fragment and user-entered input text from the transfer payload', () => {
    const harness = createHarness()
    const input = document.createElement('textarea')
    input.setAttribute('data-testid', 'prompt-textarea')
    input.value = 'my secret prompt'
    input.textContent = 'my secret prompt'
    document.body.appendChild(input)

    const originalHref = window.location.href
    window.history.replaceState({}, '', '/chat/room-1?token=secret#fragment')
    try {
      harness.init({ field: 'input' })
      pointerDown(input)
      clickButton(shadowButton(pickerHost() as HTMLElement, 0))

      const result = harness.sent.find((message) => message.type === 'selector_pick_result')
      expect(result?.payload?.sourceUrl).toBe(`${window.location.origin}/chat/room-1`)
      expect(
        (result?.payload?.fingerprint as Record<string, unknown> | undefined)?.text
      ).toBeUndefined()
    } finally {
      window.history.replaceState({}, '', originalHref)
    }
  })

  it('resolves an icon inside a button to the real button', () => {
    const harness = createHarness()
    const button = document.createElement('button')
    button.setAttribute('data-testid', 'send-button')
    const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    icon.appendChild(path)
    button.appendChild(icon)
    document.body.appendChild(button)
    harness.init({ field: 'button' })

    pointerDown(path)
    clickButton(shadowButton(pickerHost() as HTMLElement, 0))

    const result = harness.sent.find((message) => message.type === 'selector_pick_result')
    expect(result?.payload?.selector).toBe('button[data-testid="send-button"]')
  })

  it('refuses an element that does not match the requested field', () => {
    const harness = createHarness()
    const input = document.createElement('textarea')
    document.body.appendChild(input)

    harness.init({ field: 'button' })
    pointerDown(input)

    // The confirm button is shown, but pressing it reports the mismatch
    // instead of sending a selector for the wrong element type.
    clickButton(shadowButton(pickerHost() as HTMLElement, 0))
    expect(harness.sent.some((message) => message.type === 'selector_pick_result')).toBe(false)
  })

  it('cancels on Escape, removes its UI and its listeners', () => {
    const harness = createHarness()
    const button = document.createElement('button')
    document.body.appendChild(button)
    harness.init({ field: 'button' })
    pointerDown(button)
    expect(pickerHost()).not.toBeNull()

    const event = keydown('Escape')

    expect(event.defaultPrevented).toBe(true)
    expect(pickerHost()).toBeNull()
    expect(harness.listeners).toHaveLength(0)
    expect(harness.sent.some((message) => message.type === 'selector_pick_cancelled')).toBe(true)
  })

  it('does not cancel an in-flight send when the page unloads', () => {
    const harness = createHarness()
    const input = document.createElement('textarea')
    input.setAttribute('data-testid', 'prompt')
    document.body.appendChild(input)
    harness.init({ field: 'input' })

    pointerDown(input)
    clickButton(shadowButton(pickerHost() as HTMLElement, 0))
    window.dispatchEvent(new Event('beforeunload'))

    expect(harness.sent.some((message) => message.type === 'selector_pick_cancelled')).toBe(false)
    expect(harness.sent.some((message) => message.type === 'selector_pick_result')).toBe(true)
    harness.respond({ ok: true, state: 'saved' })
  })

  it('replaces the previous session instead of leaving two overlays behind', () => {
    const harness = createHarness()
    harness.init({ sessionId: 'first' })
    harness.init({ sessionId: 'second' })

    expect(document.querySelectorAll('[data-studynative-picker-ui]')).toHaveLength(1)
  })

  it('swallows Enter so the focused composer cannot send the message', () => {
    const harness = createHarness()
    const composer = document.createElement('textarea')
    document.body.appendChild(composer)
    harness.init({ field: 'input' })

    const event = keydown('Enter')
    expect(event.defaultPrevented).toBe(true)
  })

  it('blocks the real click and form submit while a pick is open', () => {
    const harness = createHarness()
    const form = document.createElement('form')
    const button = document.createElement('button')
    button.type = 'submit'
    form.appendChild(button)
    document.body.appendChild(form)
    const pageClick = vi.fn()
    const pageSubmit = vi.fn()
    button.addEventListener('click', pageClick)
    form.addEventListener('submit', pageSubmit)
    harness.init({ field: 'button' })

    pointerDown(button)
    const click = new window.MouseEvent('click', { bubbles: true, cancelable: true })
    trustedEvent(click)
    button.dispatchEvent(click)
    const submit = new window.Event('submit', { bubbles: true, cancelable: true })
    trustedEvent(submit)
    form.dispatchEvent(submit)

    expect(click.defaultPrevented).toBe(true)
    expect(submit.defaultPrevented).toBe(true)
    expect(pageClick).not.toHaveBeenCalled()
    expect(pageSubmit).not.toHaveBeenCalled()
  })

  it('swallows Space on a focused button, which would press it on keyup', () => {
    const harness = createHarness()
    const button = document.createElement('button')
    document.body.appendChild(button)
    harness.init({ field: 'button' })

    const event = new window.KeyboardEvent('keydown', {
      key: ' ',
      bubbles: true,
      cancelable: true
    })
    trustedEvent(event)
    button.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
  })

  it('reports the app outcome without leaving the picker running', async () => {
    const harness = createHarness()
    const input = document.createElement('textarea')
    input.setAttribute('data-testid', 'prompt')
    document.body.appendChild(input)
    harness.init({ field: 'input' })
    pointerDown(input)

    clickButton(shadowButton(pickerHost() as HTMLElement, 0))
    harness.respond({ ok: true, state: 'saved' })
    await Promise.resolve()

    const shadow = (globalThis as { __studynativePickerTestUi?: { shadow?: ShadowRoot } })
      .__studynativePickerTestUi?.shadow
    expect(shadow?.textContent).toContain('aktarıldı')
  })

  it('ignores a synthetic pointerdown from a page script', () => {
    const harness = createHarness()
    const button = document.createElement('button')
    button.setAttribute('data-testid', 'send')
    document.body.appendChild(button)
    harness.init({ field: 'button' })

    const event = pointerDown(button, false)
    // The page event is swallowed, but nothing is selected and nothing is sent.
    expect(event.defaultPrevented).toBe(true)
    const ui = (
      globalThis as {
        __studynativePickerTestUi?: {
          toolbarTitle?: HTMLElement
          panel?: HTMLElement
          box?: HTMLElement
        }
      }
    ).__studynativePickerTestUi
    expect(ui?.toolbarTitle?.textContent).toContain('Sihirli Seçici')
    expect(ui?.panel?.style.display).toBe('none')
    expect(ui?.box?.style.display).not.toBe('block')
    expect(harness.sent.some((message) => message.type === 'selector_pick_result')).toBe(false)
  })

  it('ignores a synthetic click on its own confirm button', async () => {
    const harness = createHarness()
    const button = document.createElement('button')
    button.setAttribute('data-testid', 'send')
    document.body.appendChild(button)
    harness.init({ field: 'button' })
    pointerDown(button)

    clickButton(shadowButton(pickerHost() as HTMLElement, 0), false)
    await Promise.resolve()
    expect(harness.sent.some((message) => message.type === 'selector_pick_result')).toBe(false)
  })

  it('does not let the previous send answer update a newer selection session', async () => {
    const harness = createHarness()
    const first = document.createElement('textarea')
    first.setAttribute('data-testid', 'first')
    document.body.append(first)
    harness.init({ field: 'input' })

    pointerDown(first)
    clickButton(shadowButton(pickerHost() as HTMLElement, 0))
    // A second start replaces the session while the first answer is in flight.
    harness.init({ sessionId: 'session-2', field: 'input' })
    harness.respond({ ok: true, state: 'saved' })
    await Promise.resolve()

    const ui = (
      globalThis as { __studynativePickerTestUi?: { shadow?: ShadowRoot; panel?: HTMLElement } }
    ).__studynativePickerTestUi
    // The new session is still running and did not inherit the old success.
    expect(ui?.panel?.style.display).toBe('none')
    expect(ui?.shadow?.textContent).not.toContain('aktarıldı')
    expect(pickerHost()).not.toBeNull()
  })

  it('supports Master-parity 3-stage guided setup with safe typing, draft preservation and pair transfer', async () => {
    vi.useFakeTimers()
    const harness = createHarness()
    const composer = document.createElement('div')
    composer.setAttribute('contenteditable', 'true')
    composer.setAttribute('role', 'textbox')
    composer.className = 'ProseMirror'
    composer.textContent = 'existing draft '
    const sendBtn = document.createElement('button')
    sendBtn.setAttribute('aria-label', 'Mesaj gönder')
    const pageSendClick = vi.fn()
    sendBtn.addEventListener('click', pageSendClick)
    const shell = document.createElement('div')
    shell.setAttribute('data-composer-body', '')
    shell.append(composer, sendBtn)
    document.body.append(shell)

    harness.init({ field: 'pair', mode: 'guided' })

    // Stage 1: select message input area
    pointerDown(composer)
    expect(composer.textContent).toBe('existing draft ')

    // Stage 2: type inside selected composer without Enter submitting
    const enterEvent = new window.KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true
    })
    trustedEvent(enterEvent)
    composer.dispatchEvent(enterEvent)
    expect(enterEvent.defaultPrevented).toBe(true)
    expect(pageSendClick).not.toHaveBeenCalled()

    // Advance cleanly or click send button in Stage 3
    vi.advanceTimersByTime(200)
    pointerDown(sendBtn)

    // Review panel appears with StudyNative'e Aktar
    const ui = (
      globalThis as {
        __studynativePickerTestUi?: { panel?: HTMLElement; panelTitle?: HTMLElement }
      }
    ).__studynativePickerTestUi
    expect(ui?.panel?.style.display).toBe('block')
    expect(ui?.panelTitle?.textContent).toContain('hazır')

    clickButton(shadowActionButton('confirm'))
    const result = harness.sent.find((message) => message.type === 'selector_pick_result')
    expect(result?.field).toBe('pair')
    expect(result?.payload?.input?.selector).toBeTruthy()
    expect(result?.payload?.button?.selector).toBe('button[aria-label="Mesaj gönder"]')
    expect(pageSendClick).not.toHaveBeenCalled()
  })

  it('accepts a visible editor even when a hidden responsive duplicate shares the selector', () => {
    const harness = createHarness()
    const hidden = document.createElement('textarea')
    hidden.setAttribute('placeholder', 'Ask anything')
    hidden.style.display = 'none'
    const visible = document.createElement('textarea')
    visible.setAttribute('placeholder', 'Ask anything')
    vi.spyOn(visible, 'getBoundingClientRect').mockReturnValue({
      left: 10,
      top: 10,
      right: 300,
      bottom: 80,
      width: 290,
      height: 70,
      x: 10,
      y: 10,
      toJSON: () => ({})
    })
    document.body.append(hidden, visible)

    harness.init({ field: 'input' })
    pointerDown(visible)
    clickButton(shadowActionButton('confirm'))

    const result = harness.sent.find((message) => message.type === 'selector_pick_result')
    expect(result?.payload?.selector).toBe('textarea[placeholder="Ask anything"]')
  })

  it('reports a config save failure without claiming the selectors were stored', async () => {
    const harness = createHarness()
    const sendBtn = document.createElement('button')
    sendBtn.setAttribute('data-testid', 'send-button')
    document.body.appendChild(sendBtn)

    harness.init({ field: 'button' })
    pointerDown(sendBtn)
    clickButton(shadowActionButton('confirm'))
    harness.respond({ ok: false, state: 'save_failed' })
    await Promise.resolve()

    const ui = (globalThis as { __studynativePickerTestUi?: { panelMessage?: HTMLElement } })
      .__studynativePickerTestUi
    expect(ui?.panelMessage?.textContent).toContain('kaydedilemedi')
    expect(ui?.panelMessage?.textContent).not.toContain('aktarıldı')
  })

  it('refuses a manual pair whose button belongs to another form', () => {
    vi.useFakeTimers()
    const harness = createHarness()
    const firstForm = document.createElement('form')
    const composer = document.createElement('textarea')
    composer.setAttribute('data-testid', 'prompt')
    firstForm.appendChild(composer)
    const secondForm = document.createElement('form')
    const sendBtn = document.createElement('button')
    sendBtn.setAttribute('data-testid', 'send-button')
    secondForm.appendChild(sendBtn)
    document.body.append(firstForm, secondForm)

    harness.init({ field: 'pair', mode: 'guided' })
    pointerDown(composer)
    vi.advanceTimersByTime(200)
    pointerDown(sendBtn)
    clickButton(shadowActionButton('confirm'))

    const ui = (globalThis as { __studynativePickerTestUi?: { panelMessage?: HTMLElement } })
      .__studynativePickerTestUi
    expect(ui?.panelMessage?.textContent).toContain('aynı mesaj alanına ait değil')
    expect(harness.sent.some((message) => message.type === 'selector_pick_result')).toBe(false)
  })

  it('refuses a same-form pair whose button belongs to a second composer', () => {
    vi.useFakeTimers()
    const harness = createHarness()
    const form = document.createElement('form')
    const firstShell = document.createElement('div')
    firstShell.setAttribute('data-composer-body', '')
    const composer = document.createElement('textarea')
    composer.setAttribute('data-testid', 'prompt')
    firstShell.appendChild(composer)
    const secondShell = document.createElement('div')
    secondShell.setAttribute('data-composer-body', '')
    const otherComposer = document.createElement('textarea')
    otherComposer.setAttribute('data-testid', 'other-prompt')
    const sendBtn = document.createElement('button')
    sendBtn.setAttribute('data-testid', 'send-button')
    secondShell.append(otherComposer, sendBtn)
    form.append(firstShell, secondShell)
    document.body.appendChild(form)
    stubRect(composer, 700, 20, 600, 48)
    stubRect(otherComposer, 800, 20, 600, 48)
    stubRect(sendBtn, 802, 650, 40, 40)

    harness.init({ field: 'pair', mode: 'guided' })
    pointerDown(composer)
    vi.advanceTimersByTime(200)
    pointerDown(sendBtn)
    clickButton(shadowActionButton('confirm'))

    const ui = (globalThis as { __studynativePickerTestUi?: { panelMessage?: HTMLElement } })
      .__studynativePickerTestUi
    expect(ui?.panelMessage?.textContent).toContain('aynı mesaj alanına ait değil')
    expect(harness.sent.some((message) => message.type === 'selector_pick_result')).toBe(false)
  })

  it('keeps a composer whose draft mentions sending classified as the message input', () => {
    const harness = createHarness()
    const composer = document.createElement('div')
    composer.setAttribute('contenteditable', 'true')
    composer.setAttribute('role', 'textbox')
    composer.setAttribute('data-testid', 'prompt-textarea')
    composer.textContent = 'please send this message'
    document.body.appendChild(composer)

    harness.init({ field: 'input' })
    pointerDown(composer)
    clickButton(shadowActionButton('confirm'))

    const result = harness.sent.find((message) => message.type === 'selector_pick_result')
    expect(result?.payload?.selector).toBe('div[data-testid="prompt-textarea"]')
  })

  it('refuses password and checkbox inputs as the message input', () => {
    const harness = createHarness()
    const password = document.createElement('input')
    password.setAttribute('type', 'password')
    const checkbox = document.createElement('input')
    checkbox.setAttribute('type', 'checkbox')
    document.body.append(password, checkbox)

    harness.init({ field: 'input' })
    pointerDown(password)
    const ui = (
      globalThis as {
        __studynativePickerTestUi?: { panel?: HTMLElement; toolbarHint?: HTMLElement }
      }
    ).__studynativePickerTestUi
    expect(ui?.panel?.style.display).toBe('none')
    expect(ui?.toolbarHint?.textContent).toContain('uygun değil')

    pointerDown(checkbox)
    expect(ui?.panel?.style.display).toBe('none')
    expect(ui?.toolbarHint?.textContent).toContain('uygun değil')
    expect(harness.sent.some((message) => message.type === 'selector_pick_result')).toBe(false)
  })

  it('cancels with Escape while the event target is the picker host itself', () => {
    const harness = createHarness()
    const composer = document.createElement('textarea')
    document.body.appendChild(composer)
    harness.init({ field: 'input' })
    pointerDown(composer)

    const host = pickerHost() as HTMLElement
    const event = new window.KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true
    })
    trustedEvent(event)
    host.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(true)
    expect(pickerHost()).toBeNull()
    expect(harness.listeners).toHaveLength(0)
    expect(harness.sent.some((message) => message.type === 'selector_pick_cancelled')).toBe(true)
  })

  it('places the caret at the end of an existing textarea draft before guided typing', () => {
    const harness = createHarness()
    const textarea = document.createElement('textarea')
    textarea.setAttribute('data-testid', 'prompt')
    textarea.value = 'existing draft'
    textarea.setSelectionRange(0, 0)
    document.body.appendChild(textarea)

    harness.init({ field: 'pair', mode: 'guided' })
    pointerDown(textarea)

    expect(textarea.selectionStart).toBe('existing draft'.length)
    expect(textarea.selectionEnd).toBe('existing draft'.length)
  })

  it('does not show a contenteditable draft in the technical details', () => {
    const harness = createHarness()
    const composer = document.createElement('div')
    composer.setAttribute('contenteditable', 'true')
    composer.setAttribute('role', 'textbox')
    composer.textContent = 'gizli taslak metni'
    document.body.appendChild(composer)

    harness.init({ field: 'input' })
    pointerDown(composer)
    const ui = (
      globalThis as { __studynativePickerTestUi?: { panel?: HTMLElement; techBody?: HTMLElement } }
    ).__studynativePickerTestUi
    expect(ui?.panel?.style.display).toBe('block')
    expect(ui?.techBody?.textContent || '').not.toContain('gizli taslak')
  })

  it('answers a stale init with start_href_mismatch and leaves no picker running', () => {
    const harness = createHarness()
    const button = document.createElement('button')
    document.body.appendChild(button)
    let response: unknown = null
    const listener = harness.listeners[0] as (
      message: unknown,
      sender: unknown,
      sendResponse: (value: unknown) => void
    ) => void

    listener(
      {
        type: 'studynative_selector_init',
        sessionId: 'stale-session',
        mode: 'single',
        field: 'button',
        startHref: 'https://example.invalid/old-page'
      },
      {},
      (value) => {
        response = value
      }
    )

    expect(response).toEqual({ ok: false, reason: 'start_href_mismatch' })
    expect(pickerHost()).toBeNull()
    const press = pointerDown(button)
    expect(press.defaultPrevented).toBe(false)
    expect(harness.sent).toHaveLength(0)
  })

  it('answers a valid init with ok and starts the picker', () => {
    const harness = createHarness()
    const button = document.createElement('button')
    button.setAttribute('data-testid', 'send-button')
    document.body.appendChild(button)
    let response: unknown = null
    const listener = harness.listeners[0] as (
      message: unknown,
      sender: unknown,
      sendResponse: (value: unknown) => void
    ) => void

    listener(
      {
        type: 'studynative_selector_init',
        sessionId: 'fresh-session',
        mode: 'single',
        field: 'button',
        startHref: window.location.href
      },
      {},
      (value) => {
        response = value
      }
    )

    expect(response).toEqual({ ok: true })
    expect(pickerHost()).not.toBeNull()
    pointerDown(button)
    clickButton(shadowActionButton('confirm'))
    const result = harness.sent.find((message) => message.type === 'selector_pick_result')
    expect(result?.sessionId).toBe('fresh-session')
    expect(result?.payload?.selector).toBe('button[data-testid="send-button"]')
  })
})

describe('chrome magic selector automatic mode', () => {
  beforeEach(() => {
    document.body.replaceChildren()
    Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true })
  })

  afterEach(() => {
    const cleanup = (globalThis as { __studynativePickerCleanup?: () => void })
      .__studynativePickerCleanup
    cleanup?.()
  })

  function buildAutoPage() {
    const shell = document.createElement('div')
    shell.setAttribute('data-composer-body', '')
    const editor = document.createElement('div')
    editor.setAttribute('contenteditable', 'true')
    editor.setAttribute('role', 'textbox')
    editor.setAttribute('data-testid', 'prompt-textarea')
    editor.setAttribute('aria-label', 'Message')
    shell.appendChild(editor)
    const send = document.createElement('button')
    send.setAttribute('type', 'submit')
    send.setAttribute('aria-label', 'Send message')
    send.setAttribute('data-testid', 'send-button')
    shell.appendChild(send)
    document.body.appendChild(shell)
    stubRect(shell, 700, 0, 800, 120)
    stubRect(editor, 720, 20, 600, 48)
    stubRect(send, 722, 730, 40, 40)
    return { editor, send }
  }

  it('finds the pair without a click and transfers only after confirmation', async () => {
    const harness = createHarness()
    buildAutoPage()
    harness.init({ mode: 'auto', field: 'pair' })

    await new Promise((resolve) => window.setTimeout(resolve, 120))

    const host = pickerHost()
    expect(host).not.toBeNull()
    const confirm = shadowButton(host as HTMLElement, 0)
    clickButton(confirm)

    await new Promise((resolve) => window.setTimeout(resolve, 10))
    const message = harness.sent.find((entry) => entry.type === 'selector_pick_result')
    expect(message?.field).toBe('pair')
    expect(message?.payload?.input?.selector).toBeTruthy()
    expect(message?.payload?.button?.selector).toBeTruthy()
    expect((message?.payload as { discovery?: { stage?: string } })?.discovery?.stage).toBeTruthy()
  })

  it('falls back to the manual picker when no composer can be identified', async () => {
    const harness = createHarness()
    document.body.appendChild(document.createElement('div'))
    harness.init({ mode: 'auto', field: 'pair' })

    await new Promise((resolve) => window.setTimeout(resolve, 120))

    const host = pickerHost()
    expect(host).not.toBeNull()
    // The review confirm button must not be offered before a manual pick; the
    // panel instead shows the manual-selection fallback.
    const ui = (
      globalThis as {
        __studynativePickerTestUi?: { panel?: HTMLElement; toolbarHint?: HTMLElement }
      }
    ).__studynativePickerTestUi
    expect(ui?.toolbarHint?.textContent || '').toContain('Manuel seçim')
    expect(harness.sent.some((entry) => entry.type === 'selector_pick_result')).toBe(false)
  })

  it('ignores page clicks while automatic discovery is still running', () => {
    const harness = createHarness()
    const { editor } = buildAutoPage()
    harness.init({ mode: 'auto', field: 'pair' })

    pointerDown(editor)
    const ui = (globalThis as { __studynativePickerTestUi?: { panel?: HTMLElement } })
      .__studynativePickerTestUi
    expect(ui?.panel?.style.display).toBe('none')
    expect(harness.sent.some((entry) => entry.type === 'selector_pick_result')).toBe(false)
  })

  it('lets the user type into an auto-found composer when the send button appears after text', async () => {
    const harness = createHarness()
    const shell = document.createElement('div')
    shell.setAttribute('data-composer-body', '')
    const editor = document.createElement('div')
    editor.setAttribute('contenteditable', 'true')
    editor.setAttribute('role', 'textbox')
    editor.setAttribute('data-testid', 'prompt-textarea')
    editor.setAttribute('aria-label', 'Message')
    shell.appendChild(editor)
    const send = document.createElement('button')
    send.setAttribute('type', 'submit')
    send.setAttribute('aria-label', 'Send message')
    send.setAttribute('data-testid', 'send-button')
    send.style.display = 'none'
    shell.appendChild(send)
    document.body.appendChild(shell)
    stubRect(shell, 700, 0, 800, 120)
    stubRect(editor, 720, 20, 600, 48)
    stubRect(send, 722, 730, 40, 40)

    harness.init({ mode: 'auto', field: 'pair' })
    await new Promise((resolve) => window.setTimeout(resolve, 120))
    const ui = (globalThis as { __studynativePickerTestUi?: { toolbarHint?: HTMLElement } })
      .__studynativePickerTestUi
    expect(ui?.toolbarHint?.textContent || '').toContain('otomatik bulundu')

    const press = pointerDown(editor)
    expect(press.defaultPrevented).toBe(false)
    editor.textContent = 'deneme'
    editor.dispatchEvent(trustedEvent(new InputEvent('input', { bubbles: true, composed: true })))
    await new Promise((resolve) => window.setTimeout(resolve, 300))

    send.style.display = ''
    pointerDown(send)
    clickButton(shadowActionButton('confirm'))
    const result = harness.sent.find((entry) => entry.type === 'selector_pick_result')
    expect(result?.field).toBe('pair')
    expect(result?.payload?.input?.selector).toBeTruthy()
    expect(result?.payload?.button?.selector).toBeTruthy()
    harness.respond({ ok: true, state: 'saved' })
    await Promise.resolve()
  })
})
