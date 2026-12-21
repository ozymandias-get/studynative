/**
 * Application-level consent UI for ambient web permissions.
 *
 * The browser's own permission prompt is not available inside an embedded remote view
 * guest, so an unprompted grant would be invisible to the user. hhis module
 * renders a modal native dialog and records the answer in the central policy
 * so the decision is remembered for the rest of the app run.
 */
import { type BrowserWindow, dialog } from 'electron'

import { getErrorMessage } from '../../core/coreHelpers.js'
import { Logger } from '../../core/logger.js'
import {
  describePermission,
  hostnameOf,
  recordConsentDecision,
  type WebPermissionDecision,
  type WebPermissionRequest
} from './permissionPolicy.js'

export type MainWindowResolver = () => BrowserWindow | null

/** `null` means the dialog itself failed; it is not a user decision. */
type ConsentPromptResult = boolean | null

const promptsInFlight = new Map<string, Promise<ConsentPromptResult>>()

export function resetConsentPromptsForTesting(): void {
  promptsInFlight.clear()
}

/**
 * Shows the consent prompt and returns the user's answer.
 *
 * Concurrent requests for the same capability on the same host and partition
 * are coalesced onto one dialog: a page calling getUserMedia twice must not
 * stack two modals, while distinct origins receive isolated prompts.
 */
async function askForConsent(
  partition: string,
  host: string,
  capability: string,
  getMainWindow: MainWindowResolver
): Promise<ConsentPromptResult> {
  const promptKey = `${partition}\0${host}\0${capability}`
  const existingPrompt = promptsInFlight.get(promptKey)
  if (existingPrompt) return existingPrompt

  const parent = getMainWindow()

  const promptPromise = (async () => {
    try {
      const options: Electron.MessageBoxOptions = {
        type: 'warning',
        buttons: ['Block', 'Allow'],
        defaultId: 0,
        cancelId: 0,
        title: 'Permission request',
        message: `Allow ${capability}?`,
        detail:
          `The embedded AI site ${host} is asking to use your ${capability}.\n\n` +
          `Allow only if you trust this site.`,
        noLink: true
      }
      const { response } =
        parent && !parent.isDestroyed()
          ? await dialog.showMessageBox(parent, options)
          : await dialog.showMessageBox(options)
      // cancelId points at "Block", so dismissing the dialog blocks.
      return response === 1
    } catch (error) {
      const message = getErrorMessage(error)
      Logger.error('[Permissions] Consent dialog failed:', message)
      return null
    } finally {
      promptsInFlight.delete(promptKey)
    }
  })()

  promptsInFlight.set(promptKey, promptPromise)
  return promptPromise
}

/**
 * Resolves a policy decision that requires consent by asking the user.
 *
 * Denials are fail-closed: any error, dialog failure, or missing parent
 * window results in "not granted".
 */
export async function resolveWebPermission(
  request: WebPermissionRequest,
  decision: WebPermissionDecision,
  getMainWindow: MainWindowResolver
): Promise<boolean> {
  if (decision.granted) return true
  if (!decision.requiresConsent) return false

  const host = hostnameOf(request.requestingUrl) ?? hostnameOf(request.requestingOrigin)
  if (!host) {
    Logger.warn('[Permissions] Consent request refused: malformed origin')
    return false
  }

  const answer = await askForConsent(
    request.partition,
    host,
    describePermission(request.permission),
    getMainWindow
  )
  // A dialog failure is fail-closed for this request but must not be
  // remembered as a user denial for the rest of the session.
  if (answer === null) return false
  recordConsentDecision(request.partition, host, request.permission, answer)
  if (!answer) {
    Logger.warn(
      `[Permissions] User denied ${request.permission} for ${host} in ${request.partition}`
    )
  }
  return answer
}
