import type { AutomationConfig } from '@shared-core/types'
import type {
  AutomationScriptAction,
  AutomationScriptArgsByAction,
  AutomationScriptInvokeArgs
} from '@shared-core/types/ipcContract'

import { COMPOSER_TOKEN_PATTERN } from '../../../shared/constants/cdpScripts.js'
import { failure, success } from '../../../shared/lib/typedIpc.js'
import { APP_CONFIG } from '../../app/constants.js'
import { hasTrustedIpcSender } from '../../core/ipcSecurity.js'
import { Logger } from '../../core/logger.js'
import { registerIpcHandler } from '../../core/typedIpcMain.js'
import { generateAutoSendScript } from './automationScripts/generators/autoSend.js'
import { generateClickSendScript } from './automationScripts/generators/clickSend.js'
import { generateFocusScript } from './automationScripts/generators/focus.js'
import { generateWaitForSubmitReadyScript } from './automationScripts/generators/submitReady.js'
import { generateValidateSelectorsScript } from './automationScripts/generators/validate.js'

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// SECURITY: Maximum size for text being embedded into generated scripts.
// Larger values would produce an oversized script string that could exhaust
// IPC buffer limits or cause OOM in the renderer when the script is parsed.
const MAX_AUTO_SEND_TEXT_LENGTH = 100 * 1024 // 100 KB
const MAX_AUTOMATION_CONFIG_KEYS = 256
const MAX_AUTOMATION_CONFIG_JSON_LENGTH = 128 * 1024 // 128 KB

function isBoundedObject(value: unknown): value is Record<string, unknown> {
  if (!isObject(value)) return false
  if (Object.keys(value).length > MAX_AUTOMATION_CONFIG_KEYS) return false
  try {
    const serialized = JSON.stringify(value)
    if (typeof serialized === 'string' && serialized.length > MAX_AUTOMATION_CONFIG_JSON_LENGTH) {
      return false
    }
  } catch {
    return false
  }
  return true
}

function isOptionalBoundedObject(value: unknown): value is Record<string, unknown> | undefined {
  return value === undefined || isBoundedObject(value)
}

type ActionGuard<A extends AutomationScriptAction> = (
  args: unknown[]
) => args is AutomationScriptArgsByAction[A]

function isOptionalComposerToken(value: unknown): boolean {
  return value === undefined || (typeof value === 'string' && COMPOSER_TOKEN_PATTERN.test(value))
}

const actionGuard: {
  [A in AutomationScriptAction]: ActionGuard<A>
} = {
  generateFocusScript: (args): args is [config: Record<string, unknown>, composerToken?: string] =>
    isBoundedObject(args[0]) && isOptionalComposerToken(args[1]),
  generateClickSendScript: (
    args
  ): args is [config: Record<string, unknown>, composerNodeId?: string] =>
    isBoundedObject(args[0]) && isOptionalComposerToken(args[1]),
  generateAutoSendScript: (
    args
  ): args is [config: AutomationConfig, text: string, submit: boolean, append?: boolean] =>
    isBoundedObject(args[0]) &&
    typeof args[1] === 'string' &&
    typeof args[2] === 'boolean' &&
    (args[3] === undefined || typeof args[3] === 'boolean'),
  generateValidateSelectorsScript: (args): args is [config: Record<string, unknown>] =>
    isBoundedObject(args[0]),
  generateWaitForSubmitReadyScript: (
    args
  ): args is [config: Record<string, unknown>, options?: Record<string, unknown>] =>
    isBoundedObject(args[0]) && isOptionalBoundedObject(args[1])
}

const actionHandlers: {
  [A in AutomationScriptAction]: (...args: AutomationScriptArgsByAction[A]) => string | null
} = {
  generateFocusScript,
  generateClickSendScript: (config, composerNodeId) =>
    composerNodeId === undefined
      ? generateClickSendScript(config)
      : generateClickSendScript(config, { composerNodeId }),
  generateAutoSendScript: (config, text, isSubmit, shouldAppend) =>
    generateAutoSendScript(config, text, isSubmit, shouldAppend === true),
  generateValidateSelectorsScript,
  generateWaitForSubmitReadyScript
}

let isHandlersRegistered = false

export function registerAutomationHandlers() {
  if (isHandlersRegistered) return
  isHandlersRegistered = true

  const { IPC_CHANNELS } = APP_CONFIG

  registerIpcHandler(
    IPC_CHANNELS.GET_AUTOMATION_SCRIPTS,
    (_event, ...invokeArgs: AutomationScriptInvokeArgs) => {
      const [action, ...args] = invokeArgs

      // Own properties only: `actionGuard["toString"]` would resolve through
      // Object.prototype and pass a truthy `Function` to the handler.
      if (
        typeof action !== 'string' ||
        !Object.hasOwn(actionGuard, action) ||
        !Object.hasOwn(actionHandlers, action)
      ) {
        return failure('invalid_input', 'Invalid action or arguments')
      }

      const guard = actionGuard[action as AutomationScriptAction]
      if (!guard(args)) return failure('invalid_input', 'Invalid action or arguments')

      if (action === 'generateAutoSendScript') {
        const text = args[1] as string
        if (text.length > MAX_AUTO_SEND_TEXT_LENGTH) {
          Logger.warn(
            `[Automation] Rejected oversized auto-send text: ${text.length} chars (max ${MAX_AUTO_SEND_TEXT_LENGTH})`
          )
          return failure('invalid_input', 'Oversized auto-send text rejected')
        }
      }

      const result = (
        actionHandlers[action as AutomationScriptAction] as (...a: unknown[]) => string | null
      )(...args)
      return result !== null
        ? success(result)
        : failure('internal_error', 'Script generation returned null')
    },
    hasTrustedIpcSender
  )
}
