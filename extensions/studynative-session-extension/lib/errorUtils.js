/**
 * The error-text helper shared by the service worker (`background.js`, via
 * `importScripts`) and the side panel (`sidepanel.js`, via a script tag loaded
 * before it). Both contexts declare this name in their global scope; they must
 * not redeclare it.
 */
function errorMessage(error) {
  if (error && typeof error.message === 'string') return error.message
  return String(error)
}
