import type { AiContentController, AiContentInputEvent } from '@shared-core/types/aiContent'

import { getElectronApi, hasElectronApi } from './electronApi'
import { Logger } from './logger'

/**
 * Keyboard-simulation paste for a managed content view.
 *
 * The preferred path is the caller trying the controller's own `paste()`,
 * which reaches `webContents.paste()` in the main process through the view
 * registry. This helper is the fallback for when that is unavailable or
 * failed, and simulates Ctrl/Cmd+V, which is what the guest would receive
 * from a real paste anyway.
 */
export const safeContentPaste = async (
  content: AiContentController | null
): Promise<boolean | null> => {
  if (!content) {
    Logger.error('[ContentPaste] Content controller is undefined')
    return false
  }

  Logger.warn('[ContentPaste] content.paste() not found or failed, attempting input simulation.')

  let hasInputStarted = false
  try {
    const isMac = hasElectronApi() && getElectronApi()?.platform === 'darwin'
    const modifier = isMac ? 'meta' : 'control'

    if (typeof content.sendInputEvent === 'function') {
      const inputDef: Omit<AiContentInputEvent, 'type'> = {
        keyCode: 'v',
        modifiers: [modifier]
      }

      hasInputStarted = true
      const down = await content.sendInputEvent({ type: 'keyDown', ...inputDef })
      if (down === false) return false
      const character = await content.sendInputEvent({ type: 'char', ...inputDef })
      const up = await content.sendInputEvent({ type: 'keyUp', ...inputDef })
      return character !== false && up !== false ? true : null
    }

    Logger.error('[ContentPaste] sendInputEvent API missing')
    return false
  } catch (error) {
    Logger.error('[ContentPaste] Input simulation failed:', error)
    return hasInputStarted ? null : false
  }
}
