/**
 * Lightweight send utilities — no heavy dependencies.
 * Extracted from aiSenderSupport.ts to avoid pulling errorClassifier
 * and electron-specific code into the main chunk.
 */

import { normalizeErrorCode } from '@shared-core/lib/errorNormalization'

/**
 * Resolves the effective auto-send flag for a single send request.
 *
 * The per-call `autoSend` option wins; otherwise the user's global auto-send
 * preference applies. There is deliberately no "force" escape hatch: when the
 * user turns auto-send off they want to review before anything is submitted,
 * and every composer affordance (Send button, prompt presets, Enter in the note
 * field) must honour that. Anything that submits regardless would silently
 * override a setting the user deliberately turned off.
 */
/** Success modes where the content is ready in the composer but not submitted. */
export const STAGED_SEND_MODES: ReadonlySet<string> = new Set([
  'staged',
  'paste_only',
  'paste_and_prompt'
])

export function resolveAutoSend(
  isDefaultAutoSend: boolean,
  options?: { autoSend?: boolean }
): boolean {
  if (options && options.autoSend !== undefined) return options.autoSend
  return isDefaultAutoSend
}

/**
 * Maps browser/runtime messages to stable error codes.
 */
export function normalizeSendErrorCode(raw: unknown, fallback: string): string {
  return normalizeErrorCode(raw, fallback)
}
