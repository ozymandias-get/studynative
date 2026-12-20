import type { WebContents } from 'electron'

import { isAllowedAiOriginUrl } from '../../../shared/aiOriginPolicy.js'
import { Logger } from '../../core/logger.js'
import { getManagedAiView, liveUrlOf, type ManagedAiView, views } from './aiViewState.js'
import { isUrlTrustedForTarget } from './aiViewTargets.js'

/**
 * CDP oturumu ve belge koruması.
 *
 * Bu modül tek sorumluluk taşır: hedef `WebContents`'i kayıt defterinden
 * çözümlemek, belge kimliği + origin kilidini yakalamak, debugger oturumunu
 * (attach/detach, komut zaman aşımı, detach izleme) yönetmek ve aynı
 * görünüme gelen işlemleri serileştirmek. Başka bir bileşene ait debugger
 * oturumu asla bozulmaz: `attachedByUs` değilse `detach` çağrılmaz.
 */

type CdpDebugger = WebContents['debugger']

const DEFAULT_COMMAND_TIMEOUT_MS = 15_000
const EVALUATE_TIMEOUT_MS = 10_000

/** Aktif belge kilidi: hedef kimliği, belge sürümü, origin ve URL birlikte tutulur. */
export interface DocumentGuard {
  entry: ManagedAiView
  documentToken: string
  origin: string
  url: string
}

export function documentTokenOf(entry: ManagedAiView): string {
  return `${entry.generation}:${entry.documentRevision}`
}

export function isDocumentGuardCurrent(guard: DocumentGuard): boolean {
  const { entry } = guard
  if (views.get(entry.viewId) !== entry) return false
  if (entry.webContents.isDestroyed()) return false
  if (documentTokenOf(entry) !== guard.documentToken) return false
  const liveUrl = liveUrlOf(entry)
  if (liveUrl !== guard.url) return false
  let origin: string
  try {
    origin = new URL(liveUrl).origin
  } catch {
    return false
  }
  return origin === guard.origin
}

export type DocumentGuardResult = { ok: true; guard: DocumentGuard } | { ok: false; reason: string }

export function captureDocumentGuard(viewId: string, expectedUrl?: string): DocumentGuardResult {
  const entry = getManagedAiView(viewId)
  if (!entry) return { ok: false, reason: 'view_not_found' }
  const url = liveUrlOf(entry)
  if (expectedUrl !== undefined && url !== expectedUrl) {
    return { ok: false, reason: 'url_changed' }
  }
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return { ok: false, reason: 'invalid_url' }
  }
  if (!isAllowedAiOriginUrl(parsed) || !isUrlTrustedForTarget(entry.target, url)) {
    return { ok: false, reason: 'untrusted_origin' }
  }
  return {
    ok: true,
    guard: { entry, documentToken: documentTokenOf(entry), origin: parsed.origin, url }
  }
}

const operationTails = new Map<string, Promise<void>>()
/**
 * Zaman aşımı sonrası izolasyonu kanıtlanamayan görünümler (viewId → belge
 * kimliği). Bu görünümlerde yeni mutasyon, fallback veya submit başlatılmaz.
 * Belge değişirse eski komutun etkisi de kalmadığı için kayıt düşer.
 */
const unverifiedViews = new Map<string, string>()

class CdpSessionUnverifiedError extends Error {
  constructor() {
    super('cdp_session_unverified')
    this.name = 'CdpSessionUnverifiedError'
  }
}

/** Görünüm, aynı belgede çözümlenmemiş bir komut yüzünden kilitli mi? */
function isCdpViewUnverified(viewId: string): boolean {
  const token = unverifiedViews.get(viewId)
  if (!token) return false
  const entry = getManagedAiView(viewId)
  if (!entry || documentTokenOf(entry) !== token) {
    unverifiedViews.delete(viewId)
    return false
  }
  return true
}

/**
 * Sonuç `uncertain` olmalı mı? Hem doğrudan kapı reddi hem de bu işlem
 * sırasında oluşan (ilk komut dahil) timeout karantinası aynı politikaya tabidir.
 */
export function isSessionUnverified(viewId: string, error?: unknown): boolean {
  return error instanceof CdpSessionUnverifiedError || isCdpViewUnverified(viewId)
}

function markCdpViewUnverified(viewId: string): void {
  const entry = getManagedAiView(viewId)
  if (entry) unverifiedViews.set(viewId, documentTokenOf(entry))
}

function clearCdpViewUnverified(viewId: string): void {
  unverifiedViews.delete(viewId)
}

/** Aynı görünüme gelen CDP işlemlerini serileştirir; oturum asla çakışmaz. */
export function enqueueCdpForView<T>(viewId: string, run: () => Promise<T>): Promise<T> {
  const previous = operationTails.get(viewId) ?? Promise.resolve()
  const settled = previous.then(run, run)
  const tail = settled.then(
    () => undefined,
    () => undefined
  )
  operationTails.set(viewId, tail)
  void tail.then(() => {
    if (operationTails.get(viewId) === tail) operationTails.delete(viewId)
  })
  return settled
}

export function cdpSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

const READ_ONLY_SCRIPT_MARKERS = [
  'const __studynativeFocusCheck = true;',
  'const __studynativePayloadScan = true;',
  'const __studynativeResolveField = true;'
] as const

const SIMPLE_READ_ONLY_EXPRESSION =
  /^(?:[A-Za-z_$][\w$]*|\d+(?:\.\d+)?)(?:\s*[-+*/%<>&|^~]\s*(?:[A-Za-z_$][\w$]*|\d+(?:\.\d+)?))*$/

const LIST_LIKE_METHODS =
  '(?:setAttribute|removeAttribute|setAttributeNode|removeAttributeNode|toggleAttribute|addEventListener|removeEventListener|setSelectionRange|removeAllRanges|addRange|appendChild|removeChild|replaceChild|replaceChildren|replaceWith|insertBefore|insertAdjacentHTML|insertAdjacentText|insertAdjacentElement|dispatchEvent|innerHTML|outerHTML|\\.\\s*focus\\s*\\(|\\.\\s*blur\\s*\\(|\\.\\s*click\\s*\\(|\\.\\s*remove\\s*\\(|\\.\\s*reset\\s*\\(|\\.\\s*submit\\s*\\(|\\.\\s*write\\s*\\(|\\.\\s*writeText\\s*\\(|\\.\\s*execCommand\\s*\\(|\\.\\s*insert(?:Adjacent|Before|After)?\\s*\\(|\\.\\s*delete\\s*\\(|\\.\\s*append\\s*\\(|\\.\\s*prepend\\s*\\(|\\.\\s*before\\s*\\(|\\.\\s*after\\s*\\(|\\.\\s*setRangeText\\s*\\(|\\.\\s*setCustomValidity\\s*\\(|\\.\\s*setProperty\\s*\\(|\\.\\s*removeProperty\\s*\\(|\\.\\s*classList\\b|\\.\\s*showPicker\\s*\\(|\\.\\s*requestFullscreen\\s*\\(|\\.\\s*exitFullscreen\\s*\\(|\\.\\s*setPointerCapture\\s*\\(|\\.\\s*releasePointerCapture\\s*\\()'

const ASSIGNMENT_OPERATORS =
  '(?:\\+\\+|--|=(?!=)|\\+=|-=|\\*\\*=|\\*=|/=|%=|\\?\\?=|&&=|\\|\\|=|&=|\\^=|<<=|>>=|>>>=)'

const FORBIDDEN_READ_ONLY_PATTERN = new RegExp(
  '(?:' +
    LIST_LIKE_METHODS +
    "|window\\s*\\[|localStorage|sessionStorage|indexedDB|document\\.cookie|document\\.write|postMessage|sendBeacon|fetch\\s*\\(|XMLHttpRequest|WebSocket|EventSource|eval\\s*\\(|Function\\s*\\(|setTimeout\\s*\\(|setInterval\\s*\\(|requestAnimationFrame\\s*\\(|\\blocation\\b|\\bhistory\\b|\\bnavigator\\b|\\bdelete\\s+[\\w$.[\\]]|\\.\\s*(?:value|files|checked|textContent|innerText)\\s*=(?!=)|\\bObject\\s*\\.\\s*(?:assign|defineProperty|defineProperties|setPrototypeOf|freeze|seal|preventExtensions)\\b|\\bObject\\s*\\[|\\bReflect\\s*\\.\\s*(?:set|deleteProperty|defineProperty|setPrototypeOf)\\b|\\bReflect\\s*\\[|\\[\\s*''\\s*\\]|\\.\\s*[A-Za-z_$][\\w$]*\\s*" +
    ASSIGNMENT_OPERATORS +
    '|\\s*\\[[^\\]\\n]{1,120}\\]\\s*' +
    ASSIGNMENT_OPERATORS +
    '|(?:\\+\\+|--)\\s*[A-Za-z_$][\\w$]*\\s*(?:\\.\\s*[A-Za-z_$]|\\[)|\\[[^\\]\\n]{0,120}\\]\\s*\\()'
)

function stripNonCode(source: string): string {
  let result = ''
  let index = 0
  let previousSignificant = ''
  const isRegexStart = (char: string): boolean =>
    char === '' || '([{,;:=!?&|+-*%^~<>'.includes(char)
  while (index < source.length) {
    const char = source[index]
    const next = source[index + 1]
    if (char === '/' && next === '/') {
      index += 2
      while (index < source.length && source[index] !== '\n' && source[index] !== '\r') index++
      result += ' '
      continue
    }
    if (char === '/' && next === '*') {
      index += 2
      while (index < source.length && !(source[index] === '*' && source[index + 1] === '/')) {
        index++
      }
      index += 2
      result += ' '
      continue
    }
    if (char === "'" || char === '"' || char === '`') {
      const quote = char
      index++
      while (index < source.length) {
        if (source[index] === '\\') {
          index += 2
          continue
        }
        if (source[index] === quote) {
          index++
          break
        }
        index++
      }
      result += "''"
      previousSignificant = 'x'
      continue
    }
    if (char === '/' && isRegexStart(previousSignificant)) {
      index++
      let inCharacterClass = false
      while (index < source.length) {
        const current = source[index]
        if (current === '\\') {
          index += 2
          continue
        }
        if (current === '[') inCharacterClass = true
        else if (current === ']') inCharacterClass = false
        else if (current === '/' && !inCharacterClass) {
          index++
          break
        } else if (current === '\n' || current === '\r') {
          break
        }
        index++
      }
      result += "''"
      previousSignificant = 'x'
      continue
    }
    result += char
    if (!/\s/.test(char)) previousSignificant = char
    index++
  }
  return result
}

function isReadOnlyQuarantinedExpression(expression: string): boolean {
  const trimmed = expression.trim()
  const hasTemplateLiteral = trimmed.includes('`')
  const code = stripNonCode(trimmed)
  const hasMarker =
    !hasTemplateLiteral &&
    READ_ONLY_SCRIPT_MARKERS.some((marker) => code.startsWith(`(() => {\n    ${marker}`))
  if (hasMarker) {
    return !FORBIDDEN_READ_ONLY_PATTERN.test(code)
  }
  return SIMPLE_READ_ONLY_EXPRESSION.test(trimmed) && !code.includes('__studynative')
}

export interface CdpDebuggerSession {
  debugger: CdpDebugger
  /** DevTools zaten bağlıysa oturum bizim değildir ve biz detach etmeyiz. */
  attachedByUs: boolean
  /** İşlem sırasında detach oldu mu? */
  wasDetached: boolean
  sendCommand(
    method: string,
    params?: Record<string, unknown>,
    timeoutMs?: number
  ): Promise<unknown>
  /** Salt okuma (durum sorgulama, doğrulama). Karantinada da çalışabilir. */
  evaluate(expression: string): Promise<unknown>
  /**
   * DOM'u değiştiren Runtime.evaluate (focus, selection, etiketleme, probe
   * kurulumu). Karantinadaki görünümde çalışmaz.
   */
  evaluateMutating(expression: string): Promise<unknown>
  dispose: () => Promise<void>
}

/**
 * Debugger oturumu edinir. Attach hatasında `detach` dinleyicisi geri alınır;
 * aksi halde her başarısız denemede dinleyici birikir (sızıntı). Önceden bağlı
 * bir oturum bulunursa ona ait dinleyici yalnızca kendi `wasDetached`
 * bayrağını işaretler ve dispose oturumu kapatmaz.
 *
 * @throws attach hatası — dinleyici temizlenmiş olarak yeniden fırlatılır.
 */
export function acquireCdpDebugger(webContents: WebContents, viewId?: string): CdpDebuggerSession {
  const webContentsDebugger = webContents.debugger
  let wasDetached = false
  const onDetach = () => {
    wasDetached = true
  }
  webContentsDebugger.on('detach', onDetach)
  let attachedByUs = false
  try {
    if (!webContentsDebugger.isAttached()) {
      webContentsDebugger.attach()
      attachedByUs = true
    }
  } catch (error) {
    webContentsDebugger.removeListener('detach', onDetach)
    throw error
  }

  let hasTimedOutCommand = false
  let hasDetachedOwnSession = false

  const detachOwnedSession = (logMessage: string): boolean => {
    if (hasDetachedOwnSession || !attachedByUs || wasDetached) return false
    if (!webContentsDebugger.isAttached()) return false
    hasDetachedOwnSession = true
    try {
      webContentsDebugger.detach()
      return true
    } catch (error) {
      Logger.warn(logMessage, error)
      return false
    }
  }

  const markQuarantined = (): void => {
    hasTimedOutCommand = true
    if (viewId) markCdpViewUnverified(viewId)
  }

  const recoverTimedOutSession = (): void => {
    // Explicitly record the timed-out command so both the view quarantine and
    // dispose's isolation detach run even if a caller only saw the timeout.
    markQuarantined()
  }

  const rawSend = (
    method: string,
    params: Record<string, unknown> | undefined,
    timeoutMs: number
  ): Promise<unknown> => {
    let timer: NodeJS.Timeout | null = null
    let hasTimedOut = false
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        hasTimedOut = true
        recoverTimedOutSession()
        reject(new Error('cdp_command_timeout'))
      }, timeoutMs)
      timer.unref?.()
    })
    const command = Promise.resolve().then(() => webContentsDebugger.sendCommand(method, params))
    void command.catch((error) => {
      if (hasTimedOut) {
        Logger.warn('[AiViewCdp] CDP command rejected after timeout:', { method, error })
        recoverTimedOutSession()
      }
    })
    return Promise.race([command, timeout]).finally(() => {
      if (timer) clearTimeout(timer)
    })
  }

  const isTimeoutError = (error: unknown): boolean =>
    error instanceof Error && error.message === 'cdp_command_timeout'

  const trackTimeout = (error: unknown): void => {
    if (!isTimeoutError(error)) return
    markQuarantined()
  }

  const runEvaluate = async (expression: string, readOnly = false): Promise<unknown> => {
    let result: { result?: { value?: unknown }; exceptionDetails?: unknown } | undefined
    try {
      result = (await rawSend(
        'Runtime.evaluate',
        {
          expression,
          returnByValue: true,
          awaitPromise: !readOnly,
          ...(readOnly ? { throwOnSideEffect: true } : {})
        },
        EVALUATE_TIMEOUT_MS
      )) as typeof result
    } catch (error) {
      trackTimeout(error)
      throw error
    }
    if (result?.exceptionDetails) throw new Error('cdp_evaluate_failed')
    return result?.result?.value
  }

  const session: CdpDebuggerSession = {
    debugger: webContentsDebugger,
    attachedByUs,
    get wasDetached() {
      return wasDetached
    },
    sendCommand: async (method, params, timeoutMs = DEFAULT_COMMAND_TIMEOUT_MS) => {
      // Timeout, önceki komutun tamamlandığını kanıtlamaz: izolasyon
      // sağlanana kadar bu görünümde yeni mutasyon başlatılmaz.
      if (viewId && isCdpViewUnverified(viewId)) {
        throw new CdpSessionUnverifiedError()
      }
      try {
        return await rawSend(method, params, timeoutMs)
      } catch (error) {
        trackTimeout(error)
        throw error
      }
    },
    // Salt okuma: karantinada da doğrulama için çalışır.
    evaluate: async (expression) => {
      if (viewId && isCdpViewUnverified(viewId)) {
        if (!isReadOnlyQuarantinedExpression(expression)) {
          throw new CdpSessionUnverifiedError()
        }
        return runEvaluate(expression, true)
      }
      return runEvaluate(expression)
    },
    evaluateMutating: async (expression) => {
      if (viewId && isCdpViewUnverified(viewId)) {
        throw new CdpSessionUnverifiedError()
      }
      return runEvaluate(expression)
    },
    dispose: async () => {
      // Dinleyici, sahiplik kararı verilene kadar açık kalır: dispose sırasında
      // ayrılıp yeniden bağlanan harici oturum eski işlemce kapatılmaz.
      if (hasTimedOutCommand && viewId) {
        // Güvenli izolasyon yalnızca kendi oturumumuzu kapatmakla kanıtlanır.
        // Harici oturum hâlâ açıksa kapatılamaz; oturum zaten kapanmışsa
        // karantina kalkar.
        if (detachOwnedSession('[AiViewCdp] isolation detach failed:')) {
          clearCdpViewUnverified(viewId)
        } else if (!webContentsDebugger.isAttached()) {
          clearCdpViewUnverified(viewId)
        }
      }
      webContentsDebugger.removeListener('detach', onDetach)
      // Karar anında sahiplik yeniden okunur; ara dönemde ayrılmış oturum
      // artık bizimki olmayabilir (harici yeniden bağlanma). İzolasyon için
      // yapılan detach aynı çağrıda ikinci kez denenmez.
      detachOwnedSession('[AiViewCdp] debugger detach failed:')
    }
  }
  return session
}
