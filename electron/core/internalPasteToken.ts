import crypto from 'crypto'

/**
 * Shared random token that proves a synthetic clipboard event was produced by
 * the app's own automation scripts rather than by a remote page.
 *
 * Both the injected clipboard guard and `setInputValue` capture the token at
 * script-build time in their own closure, so a page script cannot read it off
 * the DOM or forge a matching event.
 */
const internalPasteToken = crypto.randomBytes(24).toString('hex')

export function getInternalPasteToken(): string {
  return internalPasteToken
}
