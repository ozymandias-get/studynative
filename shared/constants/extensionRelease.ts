/**
 * The identity of the Chrome site-session extension.
 *
 * The extension ships inside the app and is loaded once as an unpacked
 * extension from the folder the app prepares. The app only shows the folder
 * path and the pairing code the extension needs.
 *
 * One unified extension serves both the installed release app (`prod`) and the
 * `npm run dev` app (`dev`). Its manifest `key` pins a single deterministic
 * Chrome extension id (`STUDYNATIVE_EXTENSION_ID`). The two apps stay isolated
 * by using disjoint loopback port ranges, separate user data directories,
 * separate pairing codes, and the `x-studynative-environment` header, so both
 * apps can run side by side while the user only installs one extension in
 * Chrome.
 */

/** Which of the two StudyNative app environments is in play. */
export type StudyNativeEnvironment = 'prod' | 'dev'

/**
 * The id Chrome derives from the public key pinned in the extension manifest.
 *
 * Both the release and development bridges accept only this extension origin,
 * so a different extension cannot talk to either app even if it knows the
 * pairing code. The constant is checked against the manifest by the extension
 * contract test.
 */
export const STUDYNATIVE_EXTENSION_ID = 'follalbajmbjmkejipfikekdiodbkggp'

/** The origin of the extension, as the browser reports it on every request. */
export const STUDYNATIVE_EXTENSION_ORIGIN = `chrome-extension://${STUDYNATIVE_EXTENSION_ID}`

/** The name Chrome shows for the extension. */
const EXTENSION_NAME = 'StudyNative Site Session Bridge'

/**
 * The shared application folder under `appData` that both environments use for
 * the single unpacked extension copy Chrome loads.
 *
 * It deliberately sits outside the environment-specific `userData` folders:
 * Chrome can load only one folder per extension id, so separate dev and release
 * copies make the two apps overwrite a folder Chrome is not reading and force
 * the user to reload and re-pair on every switch.
 */
export const SHARED_EXTENSION_INSTALL_FOLDER = 'StudyNative'

/** The id of the unified extension used by both environments. */
export function extensionIdForEnvironment(_environment: StudyNativeEnvironment): string {
  return STUDYNATIVE_EXTENSION_ID
}

/** The origin the bridge accepts for either environment. */
export function extensionOriginForEnvironment(_environment: StudyNativeEnvironment): string {
  return STUDYNATIVE_EXTENSION_ORIGIN
}

/** The display name of the unified extension. */
export function extensionNameForEnvironment(_environment: StudyNativeEnvironment): string {
  return EXTENSION_NAME
}
