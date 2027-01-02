/**
 * Behavioral learning reads element identity, never message content.
 *
 * The test drives the real generated engine and the real content script with
 * trusted events, then inspects the only thing that leaves the page: the
 * transfer message.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const EXTENSION_DIR = path.join(process.cwd(), 'extensions/studynative-session-extension/content')
const ENGINE_SOURCE = readFileSync(path.join(EXTENSION_DIR, 'selector-engine.js'), 'utf-8')
const CONTENT_HELPERS_SOURCE = readFileSync(path.join(EXTENSION_DIR, 'contentHelpers.js'), 'utf-8')
const LEARNING_SOURCE = readFileSync(path.join(EXTENSION_DIR, 'learning.js'), 'utf-8')

interface SentMessage {
  type: string
  sessionId?: string
  reason?: string
  payload?: Record<string, unknown>
}

const trustedEvents = new WeakSet<Event>()
function trusted<T extends Event>(event: T): T {
  trustedEvents.add(event)
  return event
}

import { stubRect } from './guestTestHelpers'

function buildPage() {
  Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true })
  const shell = document.createElement('div')
  shell.setAttribute('data-composer-body', '')
  const editor = document.createElement('div')
  editor.setAttribute('contenteditable', 'true')
  editor.setAttribute('role', 'textbox')
  editor.setAttribute('data-testid', 'prompt-textarea')
  editor.setAttribute('aria-label', 'Message')
  const send = document.createElement('button')
  send.setAttribute('type', 'submit')
  send.setAttribute('aria-label', 'Send message')
  shell.append(editor, send)
  const conversation = document.createElement('main')
  document.body.append(shell, conversation)
  stubRect(shell, 700, 0, 800, 120)
  stubRect(editor, 720, 20, 600, 48)
  stubRect(send, 722, 730, 40, 40)
  return { editor, send, conversation }
}

describe('behavioral learning content script', () => {
  let sent: SentMessage[]
  let listeners: Array<(message: unknown) => void>

  beforeEach(() => {
    document.body.replaceChildren()
    sent = []
    listeners = []
    vi.stubGlobal('chrome', {
      runtime: {
        sendMessage: (message: SentMessage, callback: (response: unknown) => void) => {
          sent.push(message)
          callback({ ok: true })
        },
        onMessage: {
          addListener: (listener: (message: unknown) => void) => listeners.push(listener),
          removeListener: () => {}
        },
        lastError: undefined
      }
    })
    // `magicSelector.js` injects `contentHelpers.js` before learning; the
    // content script destructures the shared helpers from those globals, so run
    // it first here too.
    new Function(CONTENT_HELPERS_SOURCE)()
    ;(globalThis as { StudyNativeSelectorEngine?: unknown }).StudyNativeSelectorEngine =
      new Function(`${ENGINE_SOURCE}\n;return StudyNativeSelectorEngine;`)()
    ;(
      globalThis as { __studynativePickerTestTrustedEvents?: WeakSet<Event> }
    ).__studynativePickerTestTrustedEvents = trustedEvents
    new Function(LEARNING_SOURCE)()
  })

  afterEach(() => {
    ;(globalThis as { __studynativeLearningCleanup?: () => void }).__studynativeLearningCleanup?.()
    vi.unstubAllGlobals()
  })

  it('learns the pair after a real send and never carries the message text', async () => {
    const { editor, send, conversation } = buildPage()
    for (const listener of listeners) {
      listener({ type: 'studynative_selector_learn', sessionId: 'learn-1' })
    }

    editor.dispatchEvent(trusted(new FocusEvent('focusin', { bubbles: true })))

    editor.textContent = 'gizli kullanıcı mesajı'
    editor.dispatchEvent(trusted(new InputEvent('input', { bubbles: true, composed: true })))

    // The site swaps the mic for a send control while text exists.
    send.style.display = ''
    send.dispatchEvent(trusted(new MouseEvent('click', { bubbles: true })))

    editor.textContent = ''
    const bubble = document.createElement('article')
    bubble.setAttribute('data-message-author-role', 'user')
    bubble.textContent = 'gizli kullanıcı mesajı'
    conversation.appendChild(bubble)

    await new Promise((resolve) => window.setTimeout(resolve, 1200))

    const recorded = sent.find((entry) => entry.type === 'selector_learned_pair')
    expect(recorded?.payload?.input).toBeTruthy()
    expect(recorded?.payload?.button).toBeTruthy()
    const discovery = recorded?.payload?.discovery as
      { behavioral?: Record<string, unknown> } | undefined
    expect(discovery?.behavioral).toMatchObject({
      sendControlClicked: true,
      composerCleared: true,
      conversationChanged: true
    })
    // Privacy: the serialized transfer contains element identity only. The
    // draft and the assistant reply must not appear anywhere in it.
    const serialized = JSON.stringify(recorded)
    expect(serialized).not.toContain('gizli kullanıcı mesajı')
    expect(serialized).not.toContain('assistant reply')
  })

  it('keeps the observation window open for a delayed new user message', async () => {
    const { editor, send, conversation } = buildPage()
    for (const listener of listeners) {
      listener({ type: 'studynative_selector_learn', sessionId: 'learn-delayed' })
    }

    editor.dispatchEvent(trusted(new FocusEvent('focusin', { bubbles: true })))
    editor.textContent = 'mesaj'
    editor.dispatchEvent(trusted(new InputEvent('input', { bubbles: true, composed: true })))
    send.dispatchEvent(trusted(new MouseEvent('click', { bubbles: true })))
    editor.textContent = ''

    await new Promise((resolve) => window.setTimeout(resolve, 900))
    const bubble = document.createElement('article')
    bubble.setAttribute('data-message-author-role', 'user')
    bubble.textContent = 'mesaj'
    conversation.appendChild(bubble)

    await new Promise((resolve) => window.setTimeout(resolve, 900))

    expect(sent.some((entry) => entry.type === 'selector_learned_pair')).toBe(true)
    expect(
      sent.some(
        (entry) =>
          entry.type === 'selector_learning_incomplete' &&
          entry.reason === 'enter_without_button_evidence'
      )
    ).toBe(false)
  }, 10000)

  it('does not invent a button after an Enter-only interaction without evidence', async () => {
    const { editor } = buildPage()
    for (const listener of listeners) {
      listener({ type: 'studynative_selector_learn', sessionId: 'learn-2' })
    }

    editor.dispatchEvent(trusted(new FocusEvent('focusin', { bubbles: true })))
    editor.dispatchEvent(trusted(new InputEvent('input', { bubbles: true, composed: true })))
    editor.dispatchEvent(
      trusted(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    )
    editor.textContent = ''

    await new Promise((resolve) => window.setTimeout(resolve, 700))

    expect(sent.some((entry) => entry.type === 'selector_learned_pair')).toBe(false)
  })

  it('ignores a new assistant turn and unrelated loading blocks', async () => {
    const { editor, send, conversation } = buildPage()
    for (const listener of listeners) {
      listener({ type: 'studynative_selector_learn', sessionId: 'learn-5' })
    }

    editor.dispatchEvent(trusted(new FocusEvent('focusin', { bubbles: true })))
    editor.textContent = 'mesaj'
    editor.dispatchEvent(trusted(new InputEvent('input', { bubbles: true, composed: true })))
    send.dispatchEvent(trusted(new MouseEvent('click', { bubbles: true })))
    editor.textContent = ''

    // A new assistant message and a loading placeholder are not the user's
    // sent message.
    const assistantTurn = document.createElement('article')
    assistantTurn.setAttribute('data-message-author-role', 'assistant')
    assistantTurn.textContent = 'assistant reply'
    conversation.appendChild(assistantTurn)
    const loading = document.createElement('div')
    loading.setAttribute('class', 'loading-spinner')
    conversation.appendChild(loading)

    await new Promise((resolve) => window.setTimeout(resolve, 1200))

    expect(sent.some((entry) => entry.type === 'selector_learned_pair')).toBe(false)
  })

  it('drops the attempt when the composer element is replaced after the click', async () => {
    const { editor, send, conversation } = buildPage()
    for (const listener of listeners) {
      listener({ type: 'studynative_selector_learn', sessionId: 'learn-6' })
    }

    editor.dispatchEvent(trusted(new FocusEvent('focusin', { bubbles: true })))
    editor.textContent = 'mesaj'
    editor.dispatchEvent(trusted(new InputEvent('input', { bubbles: true, composed: true })))
    send.dispatchEvent(trusted(new MouseEvent('click', { bubbles: true })))

    // The site re-renders the composer (new element, new identity).
    const replacement = editor.cloneNode(true) as HTMLElement
    replacement.textContent = ''
    editor.replaceWith(replacement)
    const userTurn = document.createElement('article')
    userTurn.setAttribute('data-message-author-role', 'user')
    userTurn.textContent = 'mesaj'
    conversation.appendChild(userTurn)

    await new Promise((resolve) => window.setTimeout(resolve, 1200))

    expect(sent.some((entry) => entry.type === 'selector_learned_pair')).toBe(false)
  })

  it('learns an icon-only send control that static discovery could not score', async () => {
    document.body.replaceChildren()
    Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true })
    const shell = document.createElement('div')
    shell.setAttribute('data-composer-body', '')
    const editor = document.createElement('div')
    editor.setAttribute('contenteditable', 'true')
    editor.setAttribute('role', 'textbox')
    editor.setAttribute('data-testid', 'prompt-textarea')
    editor.setAttribute('aria-label', 'Message')
    const controls = document.createElement('div')
    const iconSend = document.createElement('button')
    const mic = document.createElement('button')
    mic.setAttribute('aria-label', 'Start voice mode')
    controls.append(iconSend, mic)
    shell.append(editor, controls)
    const conversation = document.createElement('main')
    document.body.append(shell, conversation)
    stubRect(shell, 700, 0, 800, 120)
    stubRect(editor, 720, 20, 600, 48)
    stubRect(iconSend, 722, 730, 40, 40)
    stubRect(mic, 722, 690, 40, 40)

    for (const listener of listeners) {
      listener({ type: 'studynative_selector_learn', sessionId: 'learn-7' })
    }

    editor.dispatchEvent(trusted(new FocusEvent('focusin', { bubbles: true })))
    editor.textContent = 'mesaj'
    editor.dispatchEvent(trusted(new InputEvent('input', { bubbles: true, composed: true })))
    iconSend.dispatchEvent(trusted(new MouseEvent('click', { bubbles: true })))
    editor.textContent = ''
    const userTurn = document.createElement('article')
    userTurn.setAttribute('data-message-author-role', 'user')
    userTurn.textContent = 'mesaj'
    conversation.appendChild(userTurn)

    await new Promise((resolve) => window.setTimeout(resolve, 1200))

    const recorded = sent.find((entry) => entry.type === 'selector_learned_pair')
    // Identity, not truthiness: the fixture's second control is the mic button,
    // so a non-empty string alone would also pass if the learner recorded it.
    const buttonBundle = recorded?.payload?.button as
      { selector?: string; fingerprint?: { ariaLabel?: string | null } } | undefined
    expect(buttonBundle?.selector).toBeTruthy()
    expect(buttonBundle?.fingerprint?.ariaLabel ?? null).toBeNull()
  })

  it('rejects a wrapper whose only role is an assistant turn', async () => {
    const { editor, send, conversation } = buildPage()
    for (const listener of listeners) {
      listener({ type: 'studynative_selector_learn', sessionId: 'learn-8' })
    }

    editor.dispatchEvent(trusted(new FocusEvent('focusin', { bubbles: true })))
    editor.textContent = 'mesaj'
    editor.dispatchEvent(trusted(new InputEvent('input', { bubbles: true, composed: true })))
    send.dispatchEvent(trusted(new MouseEvent('click', { bubbles: true })))
    editor.textContent = ''

    const wrapper = document.createElement('div')
    const assistant = document.createElement('article')
    assistant.setAttribute('data-message-author-role', 'assistant')
    assistant.textContent = 'reply'
    wrapper.appendChild(assistant)
    conversation.appendChild(wrapper)

    await new Promise((resolve) => window.setTimeout(resolve, 1200))

    expect(sent.some((entry) => entry.type === 'selector_learned_pair')).toBe(false)
  })

  it('rejects an unknown-role conversation block', async () => {
    const { editor, send, conversation } = buildPage()
    for (const listener of listeners) {
      listener({ type: 'studynative_selector_learn', sessionId: 'learn-9' })
    }

    editor.dispatchEvent(trusted(new FocusEvent('focusin', { bubbles: true })))
    editor.textContent = 'mesaj'
    editor.dispatchEvent(trusted(new InputEvent('input', { bubbles: true, composed: true })))
    send.dispatchEvent(trusted(new MouseEvent('click', { bubbles: true })))
    editor.textContent = ''

    const wrapper = document.createElement('div')
    wrapper.setAttribute('data-testid', 'conversation-turn')
    wrapper.textContent = 'bilinmeyen blok'
    conversation.appendChild(wrapper)

    await new Promise((resolve) => window.setTimeout(resolve, 1200))

    expect(sent.some((entry) => entry.type === 'selector_learned_pair')).toBe(false)
  })

  it('does not treat a re-rendered old user turn as a new message', async () => {
    const { editor, send, conversation } = buildPage()
    const oldTurn = document.createElement('article')
    oldTurn.setAttribute('data-message-author-role', 'user')
    oldTurn.textContent = 'eski mesaj'
    conversation.appendChild(oldTurn)

    for (const listener of listeners) {
      listener({ type: 'studynative_selector_learn', sessionId: 'learn-10' })
    }

    editor.dispatchEvent(trusted(new FocusEvent('focusin', { bubbles: true })))
    editor.textContent = 'mesaj'
    editor.dispatchEvent(trusted(new InputEvent('input', { bubbles: true, composed: true })))
    send.dispatchEvent(trusted(new MouseEvent('click', { bubbles: true })))
    editor.textContent = ''

    // Re-render replaces the element but the number of user turns is unchanged.
    const clone = oldTurn.cloneNode(true)
    oldTurn.replaceWith(clone)

    await new Promise((resolve) => window.setTimeout(resolve, 1200))

    expect(sent.some((entry) => entry.type === 'selector_learned_pair')).toBe(false)
  })

  it('does not attribute a different chat load to the previous attempt', async () => {
    const { editor, send, conversation } = buildPage()
    for (const listener of listeners) {
      listener({ type: 'studynative_selector_learn', sessionId: 'learn-11' })
    }

    editor.dispatchEvent(trusted(new FocusEvent('focusin', { bubbles: true })))
    editor.textContent = 'mesaj'
    editor.dispatchEvent(trusted(new InputEvent('input', { bubbles: true, composed: true })))
    send.dispatchEvent(trusted(new MouseEvent('click', { bubbles: true })))
    editor.textContent = ''

    // A different conversation loads several user turns at once.
    for (const text of ['eski 1', 'eski 2', 'eski 3']) {
      const turn = document.createElement('article')
      turn.setAttribute('data-message-author-role', 'user')
      turn.textContent = text
      conversation.appendChild(turn)
    }

    await new Promise((resolve) => window.setTimeout(resolve, 1200))

    expect(sent.some((entry) => entry.type === 'selector_learned_pair')).toBe(false)
  })

  it('learns a clicked control even when static pair evidence says no button', async () => {
    const { editor, send, conversation } = buildPage()
    for (const listener of listeners) {
      listener({ type: 'studynative_selector_learn', sessionId: 'learn-12' })
    }

    // The static pass found the composer but no button, so its pair evidence is
    // naturally rejected. A real click on the send control must still reach the
    // fallback path.
    const engine = (globalThis as { StudyNativeSelectorEngine?: Record<string, unknown> })
      .StudyNativeSelectorEngine as {
      discoverComposerPair: () => {
        result: Record<string, unknown>
        inputElement: Element | null
        buttonElement: Element | null
      }
    }
    const initial = engine.discoverComposerPair()
    const original = engine.discoverComposerPair
    engine.discoverComposerPair = () => ({
      inputElement: initial.inputElement,
      buttonElement: null,
      result: {
        ...initial.result,
        button: null,
        buttonEvidence: null,
        pairEvidence: {
          score: 0,
          rejected: true,
          signals: ['missing_element'],
          commonAncestorDepth: 99,
          visualDistance: 9999,
          sameComposerContainer: false,
          sameForm: false
        }
      }
    })

    try {
      editor.dispatchEvent(trusted(new FocusEvent('focusin', { bubbles: true })))
      editor.textContent = 'mesaj'
      editor.dispatchEvent(trusted(new InputEvent('input', { bubbles: true, composed: true })))
      send.dispatchEvent(trusted(new MouseEvent('click', { bubbles: true })))
      editor.textContent = ''
      const userTurn = document.createElement('article')
      userTurn.setAttribute('data-message-author-role', 'user')
      userTurn.textContent = 'mesaj'
      conversation.appendChild(userTurn)

      await new Promise((resolve) => window.setTimeout(resolve, 1200))

      const recorded = sent.find((entry) => entry.type === 'selector_learned_pair')
      expect(recorded?.payload?.button).toBeTruthy()
      const discovery = recorded?.payload?.discovery as
        { stage?: string; behavioral?: { sendControlClicked?: boolean } } | undefined
      expect(discovery?.stage).toBe('behavioral')
      expect(discovery?.behavioral?.sendControlClicked).toBe(true)
    } finally {
      engine.discoverComposerPair = original
    }
  })

  it('does not attribute a one-message chat load after navigation to the attempt', async () => {
    const { editor, send, conversation } = buildPage()
    for (const listener of listeners) {
      listener({ type: 'studynative_selector_learn', sessionId: 'learn-13' })
    }

    editor.dispatchEvent(trusted(new FocusEvent('focusin', { bubbles: true })))
    editor.textContent = 'mesaj'
    editor.dispatchEvent(trusted(new InputEvent('input', { bubbles: true, composed: true })))
    send.dispatchEvent(trusted(new MouseEvent('click', { bubbles: true })))
    editor.textContent = ''

    window.history.pushState({}, '', '/c/another-chat')
    const userTurn = document.createElement('article')
    userTurn.setAttribute('data-message-author-role', 'user')
    userTurn.textContent = 'başka sohbet'
    conversation.appendChild(userTurn)

    await new Promise((resolve) => window.setTimeout(resolve, 1200))

    expect(sent.some((entry) => entry.type === 'selector_learned_pair')).toBe(false)
  })

  it('disarms the mutation observer instead of cancelling the session at the mutation budget', async () => {
    const { editor, send, conversation } = buildPage()
    for (const listener of listeners) {
      listener({ type: 'studynative_selector_learn', sessionId: 'learn-14' })
    }

    editor.dispatchEvent(trusted(new FocusEvent('focusin', { bubbles: true })))
    editor.textContent = 'mesaj'
    editor.dispatchEvent(trusted(new InputEvent('input', { bubbles: true, composed: true })))
    send.dispatchEvent(trusted(new MouseEvent('click', { bubbles: true })))
    editor.textContent = ''

    for (let index = 0; index < 130; index += 1) {
      const block = document.createElement('div')
      block.textContent = `block ${index}`
      conversation.appendChild(block)
    }

    await new Promise((resolve) => window.setTimeout(resolve, 300))

    const stopped = sent.find((entry) => entry.type === 'selector_learning_stopped')
    expect(stopped).toBeUndefined()
  })

  it('keeps click-time button evidence after the site removes the control', async () => {
    const { editor, send, conversation } = buildPage()
    for (const listener of listeners) {
      listener({ type: 'studynative_selector_learn', sessionId: 'learn-3' })
    }

    editor.dispatchEvent(trusted(new FocusEvent('focusin', { bubbles: true })))
    editor.textContent = 'mesaj'
    editor.dispatchEvent(trusted(new InputEvent('input', { bubbles: true, composed: true })))
    send.dispatchEvent(trusted(new MouseEvent('click', { bubbles: true })))

    // The site swaps the send control out again as soon as the composer empties.
    send.remove()
    editor.textContent = ''
    const bubble = document.createElement('article')
    bubble.setAttribute('data-message-author-role', 'user')
    bubble.textContent = 'mesaj'
    conversation.appendChild(bubble)

    await new Promise((resolve) => window.setTimeout(resolve, 1200))

    const recorded = sent.find((entry) => entry.type === 'selector_learned_pair')
    expect(recorded?.payload?.button).toBeTruthy()
    const discovery = recorded?.payload?.discovery as { buttonGap?: number } | undefined
    expect(discovery?.buttonGap ?? 0).toBeGreaterThan(0)
  })

  it('does not overwrite a failed transfer with a generic learning_failed stop', async () => {
    const chromeDouble = (
      globalThis as unknown as {
        chrome: {
          runtime: {
            sendMessage: (message: SentMessage, callback: (response: unknown) => void) => void
          }
        }
      }
    ).chrome
    chromeDouble.runtime.sendMessage = (message, callback) => {
      sent.push(message)
      callback(
        message.type === 'selector_learned_pair'
          ? { ok: false, state: 'timeout', retryable: true }
          : { ok: true }
      )
    }
    const { editor, send, conversation } = buildPage()
    for (const listener of listeners) {
      listener({ type: 'studynative_selector_learn', sessionId: 'learn-failed' })
    }

    editor.dispatchEvent(trusted(new FocusEvent('focusin', { bubbles: true })))
    editor.textContent = 'mesaj'
    editor.dispatchEvent(trusted(new InputEvent('input', { bubbles: true, composed: true })))
    send.dispatchEvent(trusted(new MouseEvent('click', { bubbles: true })))
    editor.textContent = ''
    const userTurn = document.createElement('article')
    userTurn.setAttribute('data-message-author-role', 'user')
    userTurn.textContent = 'mesaj'
    conversation.appendChild(userTurn)

    await new Promise((resolve) => window.setTimeout(resolve, 1200))

    expect(sent.some((entry) => entry.type === 'selector_learned_pair')).toBe(true)
    expect(
      sent.some(
        (entry) => entry.type === 'selector_learning_stopped' && entry.reason === 'learning_failed'
      )
    ).toBe(false)
    expect(document.querySelector('[data-studynative-learning-ui]')).toBeNull()
  })

  it('ignores side-panel mutations and streaming inside an existing answer', async () => {
    const { editor, send, conversation } = buildPage()
    const existingTurn = document.createElement('article')
    existingTurn.setAttribute('data-message-author-role', 'assistant')
    existingTurn.textContent = 'previous answer'
    conversation.appendChild(existingTurn)

    for (const listener of listeners) {
      listener({ type: 'studynative_selector_learn', sessionId: 'learn-4' })
    }

    editor.dispatchEvent(trusted(new FocusEvent('focusin', { bubbles: true })))
    editor.textContent = 'mesaj'
    editor.dispatchEvent(trusted(new InputEvent('input', { bubbles: true, composed: true })))
    send.dispatchEvent(trusted(new MouseEvent('click', { bubbles: true })))

    editor.textContent = ''
    // Streaming continues inside the previous AI turn; this is not a new user
    // message and must not be counted as one.
    const chunk = document.createElement('span')
    chunk.textContent = 'more streamed text'
    existingTurn.appendChild(chunk)
    // A side panel outside the conversation root must be ignored too.
    const side = document.createElement('aside')
    side.textContent = 'notification'
    document.body.appendChild(side)

    await new Promise((resolve) => window.setTimeout(resolve, 1200))

    expect(sent.some((entry) => entry.type === 'selector_learned_pair')).toBe(false)
  })

  it('learns a send control rendered as an input[type=button]', async () => {
    document.body.replaceChildren()
    Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true })
    const shell = document.createElement('div')
    shell.setAttribute('data-composer-body', '')
    const editor = document.createElement('div')
    editor.setAttribute('contenteditable', 'true')
    editor.setAttribute('role', 'textbox')
    editor.setAttribute('data-testid', 'prompt-textarea')
    editor.setAttribute('aria-label', 'Message')
    const send = document.createElement('input')
    send.setAttribute('type', 'button')
    send.setAttribute('aria-label', 'Send message')
    shell.append(editor, send)
    const conversation = document.createElement('main')
    document.body.append(shell, conversation)
    stubRect(shell, 700, 0, 800, 120)
    stubRect(editor, 720, 20, 600, 48)
    stubRect(send, 722, 730, 40, 40)

    for (const listener of listeners) {
      listener({ type: 'studynative_selector_learn', sessionId: 'learn-input-button' })
    }

    editor.dispatchEvent(trusted(new FocusEvent('focusin', { bubbles: true })))
    editor.textContent = 'mesaj'
    editor.dispatchEvent(trusted(new InputEvent('input', { bubbles: true, composed: true })))
    send.dispatchEvent(trusted(new MouseEvent('click', { bubbles: true })))
    editor.textContent = ''
    const userTurn = document.createElement('article')
    userTurn.setAttribute('data-message-author-role', 'user')
    userTurn.textContent = 'mesaj'
    conversation.appendChild(userTurn)

    await new Promise((resolve) => window.setTimeout(resolve, 1200))

    const recorded = sent.find((entry) => entry.type === 'selector_learned_pair')
    const buttonBundle = recorded?.payload?.button as
      { fingerprint?: { tag?: string; ariaLabel?: string } } | undefined
    expect(buttonBundle?.fingerprint?.tag).toBe('input')
    expect(buttonBundle?.fingerprint?.ariaLabel).toBe('Send message')
  })

  it('does not learn when discovery resolves a different composer input', async () => {
    const { editor, send, conversation } = buildPage()
    for (const listener of listeners) {
      listener({ type: 'studynative_selector_learn', sessionId: 'learn-mismatch' })
    }

    const engine = (globalThis as { StudyNativeSelectorEngine?: Record<string, unknown> })
      .StudyNativeSelectorEngine as {
      discoverComposerPair: () => {
        result: Record<string, unknown>
        inputElement: Element | null
        buttonElement: Element | null
      }
    }
    const initial = engine.discoverComposerPair()
    const other = document.createElement('textarea')
    other.setAttribute('data-testid', 'other-input')
    document.body.appendChild(other)
    const original = engine.discoverComposerPair
    engine.discoverComposerPair = () => ({
      inputElement: other,
      buttonElement: initial.buttonElement,
      result: {
        ...initial.result,
        input: {
          selector: 'textarea[data-testid="other-input"]',
          candidates: ['textarea[data-testid="other-input"]'],
          fingerprint: {
            tag: 'textarea',
            dataTestId: 'other-input',
            localPath: ['textarea:nth-child(2)', 'body']
          }
        }
      }
    })

    try {
      editor.dispatchEvent(trusted(new FocusEvent('focusin', { bubbles: true })))
      editor.textContent = 'mesaj'
      editor.dispatchEvent(trusted(new InputEvent('input', { bubbles: true, composed: true })))
      send.dispatchEvent(trusted(new MouseEvent('click', { bubbles: true })))
      editor.textContent = ''
      const userTurn = document.createElement('article')
      userTurn.setAttribute('data-message-author-role', 'user')
      userTurn.textContent = 'mesaj'
      conversation.appendChild(userTurn)

      await new Promise((resolve) => window.setTimeout(resolve, 1200))

      expect(sent.some((entry) => entry.type === 'selector_learned_pair')).toBe(false)
    } finally {
      engine.discoverComposerPair = original
    }
  })

  it('closes the learning session after the worker records an incomplete Enter send', async () => {
    document.body.replaceChildren()
    Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true })
    const shell = document.createElement('div')
    shell.setAttribute('data-composer-body', '')
    const editor = document.createElement('div')
    editor.setAttribute('contenteditable', 'true')
    editor.setAttribute('role', 'textbox')
    editor.setAttribute('data-testid', 'prompt-textarea')
    editor.setAttribute('aria-label', 'Message')
    shell.appendChild(editor)
    const conversation = document.createElement('main')
    document.body.append(shell, conversation)
    stubRect(shell, 700, 0, 800, 120)
    stubRect(editor, 720, 20, 600, 48)

    for (const listener of listeners) {
      listener({ type: 'studynative_selector_learn', sessionId: 'learn-incomplete' })
    }

    editor.dispatchEvent(trusted(new FocusEvent('focusin', { bubbles: true })))
    editor.textContent = 'mesaj'
    editor.dispatchEvent(trusted(new InputEvent('input', { bubbles: true, composed: true })))
    editor.dispatchEvent(
      trusted(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    )
    editor.textContent = ''
    const userTurn = document.createElement('article')
    userTurn.setAttribute('data-message-author-role', 'user')
    userTurn.textContent = 'mesaj'
    conversation.appendChild(userTurn)

    await new Promise((resolve) => window.setTimeout(resolve, 700))

    expect(
      sent.some(
        (entry) =>
          entry.type === 'selector_learning_incomplete' &&
          entry.reason === 'enter_without_button_evidence'
      )
    ).toBe(true)
    expect(sent.some((entry) => entry.type === 'selector_learning_stopped')).toBe(false)
    expect(document.querySelector('[data-studynative-learning-ui]')).toBeNull()
  })

  it('answers a stale learn init with start_href_mismatch and starts no learning session', () => {
    const addSpy = vi.spyOn(document, 'addEventListener')
    let response: unknown = null
    let listenerCalls = 0
    const listener = listeners[0] as (
      message: unknown,
      sender: unknown,
      sendResponse: (value: unknown) => void
    ) => void
    try {
      listener(
        {
          type: 'studynative_selector_learn',
          sessionId: 'stale-learn',
          startHref: 'https://example.invalid/old-page'
        },
        {},
        (value) => {
          response = value
        }
      )
      listenerCalls = addSpy.mock.calls.length
    } finally {
      addSpy.mockRestore()
    }

    expect(response).toEqual({ ok: false, reason: 'start_href_mismatch' })
    expect(document.querySelector('[data-studynative-learning-ui]')).toBeNull()
    expect(listenerCalls).toBe(0)
    expect(sent).toHaveLength(0)
  })

  it('answers a valid learn init with ok and starts learning', () => {
    buildPage()
    let response: unknown = null
    const listener = listeners[0] as (
      message: unknown,
      sender: unknown,
      sendResponse: (value: unknown) => void
    ) => void

    listener(
      {
        type: 'studynative_selector_learn',
        sessionId: 'fresh-learn',
        startHref: window.location.href
      },
      {},
      (value) => {
        response = value
      }
    )

    expect(response).toEqual({ ok: true })
    expect(document.querySelector('[data-studynative-learning-ui]')).not.toBeNull()
  })
})
