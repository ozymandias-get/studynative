/**
 * Small runtime helpers shared by the service worker (`background.js`, via
 * `importScripts`) and the side panel (`sidepanel.js` and its controls, via a
 * script tag loaded before them): the storage area that survives a worker
 * restart, and the shape of a pairing code.
 *
 * Both contexts declare these names in their global scope; neither consumer
 * may redeclare them.
 */

/** The storage area the state survives a service worker restart in. */
function storageArea() {
  try {
    return chrome.storage.session || chrome.storage.local || null
  } catch {
    return null
  }
}

/** Whether a value looks like the pairing code the app shows. */
function isPairingCode(value) {
  return typeof value === 'string' && /^[0-9a-f]{64}$/i.test(value.trim())
}
