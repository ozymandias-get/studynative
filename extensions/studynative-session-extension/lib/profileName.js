/**
 * The display name of this Chrome profile, shared by the service worker
 * (`background.js`, via `importScripts`) and the side panel (`sidepanel.js`,
 * via a script tag loaded before it) so the two surfaces can never disagree
 * about what a normalized name is.
 *
 * Both contexts declare these names in their global scope; neither consumer
 * may redeclare them.
 */

/** The name shown until the app reports a numbered profile. */
const DEFAULT_PROFILE_NAME = 'Chrome'

/** The longest profile name either surface will show or send. */
const MAX_PROFILE_NAME_LENGTH = 60

/**
 * Control and bidi characters are stripped before a name is shown or signed.
 * Mirrors `CONTROL_AND_BIDI_RE` in `electron/features/native-messaging/
 * nativeMessagingProfiles.ts` so both sides agree on the normalized name and
 * a display name cannot spoof another one with an invisible direction change.
 */
const PROFILE_NAME_CONTROL_AND_BIDI_PATTERN =
  /[\u0000-\u001F\u007F-\u009F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g

/** A name the popup may show and the app may display. */
function normalizeProfileName(value) {
  if (typeof value !== 'string') return ''
  return value
    .replaceAll(PROFILE_NAME_CONTROL_AND_BIDI_PATTERN, '')
    .trim()
    .replaceAll(/\s+/g, ' ')
    .slice(0, MAX_PROFILE_NAME_LENGTH)
}
