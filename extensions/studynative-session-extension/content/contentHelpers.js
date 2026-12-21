/**
 * Runtime and DOM helpers shared by the picker and behavioral-learning content
 * scripts.
 *
 * Loaded as a classic script before either consumer in the same isolated world,
 * so `globalThis.StudyNativeContentRuntime` and `globalThis.StudyNativePickerDom`
 * always exist when a consumer's IIFE runs. The helpers only touch Chrome APIs
 * when called, so evaluating this file has no side effects.
 *
 * `isUserEvent` also accepts the test-only trusted-event set next to real
 * browser-trusted events; a production page never carries that set.
 */
;(() => {
  'use strict'

  function cleanupPrevious(names) {
    for (const cleanupName of names) {
      if (typeof globalThis[cleanupName] === 'function') {
        try {
          globalThis[cleanupName]()
        } catch {
          // Ignore cleanup failure from previous instance.
        }
      }
    }
  }

  function createMessageListenerSlot() {
    let listener = null
    return {
      set(next) {
        listener = next
      },
      remove() {
        if (!listener) return
        try {
          chrome.runtime.onMessage.removeListener(listener)
        } catch {
          // Listener already dropped.
        }
        listener = null
      }
    }
  }

  function sendToWorker(message, failure, errorFailure) {
    const failWith = errorFailure || failure
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(message, (response) => {
          if (chrome.runtime.lastError) {
            resolve(failWith(chrome.runtime.lastError.message))
            return
          }
          resolve(response || failure())
        })
      } catch (error) {
        resolve(failWith(String(error)))
      }
    })
  }

  globalThis.StudyNativeContentRuntime = {
    cleanupPrevious,
    createMessageListenerSlot,
    sendToWorker
  }
})()

;(() => {
  'use strict'

  function isUserEvent(event) {
    if (!event) return false
    if (event.isTrusted === true) return true
    const testTrusted = globalThis.__studynativePickerTestTrustedEvents
    return Boolean(testTrusted) && typeof testTrusted.has === 'function' && testTrusted.has(event)
  }

  function elementOf(node) {
    if (!node) return null
    if (node.nodeType === 1) return node
    return node.parentElement || null
  }

  globalThis.StudyNativePickerDom = { elementOf, isUserEvent }
})()
