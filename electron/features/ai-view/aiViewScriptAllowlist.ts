import {
  buildComposerContinuityScript,
  isAllowedAttachmentCheckScript,
  isAllowedClearComposerTagScript
} from '../../../shared/constants/cdpScripts.js'
import { STALE_CONTENT_DETECTION_SCRIPT } from '../../../shared/constants/staleContentScript.js'
import { Logger } from '../../core/logger.js'

/**
 * Allowlist for scripts the renderer is allowed to run inside a managed AI
 * view.
 *
 * The renderer is untrusted: it may only execute scripts the main process
 * itself generated (registered here when the generator ran) or one of the
 * fixed, parameter-free lifecycle/CDP probes below. Anything else is refused
 * before it reaches `webContents.executeJavaScript`.
 */
const MAX_TRUSTED_SCRIPTS = 500
const TRUSTED_SCRIPT_TTL_MS = 10 * 60 * 1000

const trustedScripts = new Map<string, number>()

function pruneTrustedScripts(now: number): void {
  for (const [script, expiresAt] of trustedScripts) {
    if (expiresAt <= now || expiresAt - now > TRUSTED_SCRIPT_TTL_MS) {
      trustedScripts.delete(script)
    }
  }
  while (trustedScripts.size >= MAX_TRUSTED_SCRIPTS) {
    const oldest = trustedScripts.keys().next().value
    if (typeof oldest !== 'string') break
    trustedScripts.delete(oldest)
  }
}

/** Registers a main-process-generated script and returns it unchanged. */
export function registerTrustedAiViewScript<T extends string>(script: T): T {
  const now = Date.now()
  pruneTrustedScripts(now)
  trustedScripts.delete(script)
  trustedScripts.set(script, now + TRUSTED_SCRIPT_TTL_MS)
  return script
}

const ABORT_PENDING_AUTOMATION_SCRIPT =
  'try{if(!window.__studynativeSubmitAttempted){window.__studynativeAbortController&&window.__studynativeAbortController.abort()}}catch(e){}'

function isContinuityCheckScript(script: string): boolean {
  const match =
    /^\(\(\) => \{ const __studynativeContinuityCheck = true; void __studynativeContinuityCheck; const attribute = 'data-studynative-cdp-node'; const value = ("(?:\\.|[^"\\])*"); /.exec(
      script
    )
  if (!match) return false
  let nodeId: unknown
  try {
    nodeId = JSON.parse(match[1])
  } catch {
    return false
  }
  if (typeof nodeId !== 'string' || !/^[A-Za-z0-9-]{8,64}$/.test(nodeId)) return false
  return script === buildComposerContinuityScript(nodeId)
}

function isKnownLifecycleOrCdpScript(script: string): boolean {
  const trimmed = script.trim()
  if (trimmed === 'document.readyState') return true
  if (trimmed === ABORT_PENDING_AUTOMATION_SCRIPT) return true
  if (trimmed === STALE_CONTENT_DETECTION_SCRIPT.trim()) return true
  if (isAllowedClearComposerTagScript(script)) return true
  if (isContinuityCheckScript(trimmed)) return true
  if (isAllowedAttachmentCheckScript(script)) return true
  return false
}

export function isAllowedAiViewScript(script: string): boolean {
  if (typeof script !== 'string' || script.length === 0) return false
  const now = Date.now()
  const expiresAt = trustedScripts.get(script)
  if (expiresAt !== undefined) {
    if (expiresAt > now && expiresAt - now <= TRUSTED_SCRIPT_TTL_MS) return true
    trustedScripts.delete(script)
  }
  return isKnownLifecycleOrCdpScript(script)
}

export function logRejectedAiViewScript(viewId: string): void {
  Logger.warn('[AiView] Refused script outside allowlist:', { viewId })
}
