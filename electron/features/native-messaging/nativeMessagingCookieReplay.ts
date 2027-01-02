/**
 * Replay protection for cookie packets that carry a request id.
 *
 * A completed packet with a deterministic answer is remembered for a short
 * window so a retry (the extension lost the answer, or the service worker
 * restarted after sending) returns the same answer without importing again.
 * The same id with a different body is refused as a conflict instead of being
 * replayed. A retryable refusal or an internal failure is not remembered: the
 * next attempt has to be able to run again.
 *
 * A duplicate while the first request is still in flight is refused with a
 * retryable duplicate_request answer rather than awaited here; the first
 * request keeps the lock and its answer is cached when it finishes.
 */
import crypto from 'crypto'

/** How long a completed cookie request id is remembered. */
const COOKIE_REQUEST_TTL_MS = 10 * 60 * 1000
const MAX_COOKIE_REQUEST_IDS = 500

/** The cached answer of a completed, deterministic cookie request. */
export interface CookieReplayAnswer {
  status: number
  body: unknown
}

interface CookieReplayEntry {
  at: number
  bodyHash: string
  answer: CookieReplayAnswer
}

interface CookieInFlightEntry {
  bodyHash: string
}

export type CookieReplayLookup =
  | { state: 'new' }
  | { state: 'conflict' }
  | { state: 'in_flight' }
  | { state: 'answer'; answer: CookieReplayAnswer }

const answeredRequests = new Map<string, CookieReplayEntry>()
const inFlightRequests = new Map<string, CookieInFlightEntry>()

function pruneRequestIds(now: number): void {
  for (const [key, entry] of answeredRequests) {
    const age = now - entry.at
    // A negative age means the wall clock moved backwards: keep the entry
    // until the clock catches up instead of forgetting every replay guard.
    if (age < 0 || age <= COOKIE_REQUEST_TTL_MS) continue
    answeredRequests.delete(key)
  }
  if (answeredRequests.size <= MAX_COOKIE_REQUEST_IDS) return
  const ordered = [...answeredRequests.entries()].sort((left, right) => left[1].at - right[1].at)
  for (const [key] of ordered.slice(0, answeredRequests.size - MAX_COOKIE_REQUEST_IDS)) {
    answeredRequests.delete(key)
  }
}

export function cookieRequestKey(profileId: string, requestId: string): string {
  return `${profileId}\n${requestId}`
}

/** A hash of the raw request body, used only to tell a retry from a new packet. */
export function cookieBodyFingerprint(body: Buffer): string {
  return crypto.createHash('sha256').update(body).digest('hex')
}

/** The cached answer a retry has to get, or how the id conflicts. */
export function lookupCookieReplay(key: string, hash: string, now: number): CookieReplayLookup {
  pruneRequestIds(now)
  const answered = answeredRequests.get(key)
  if (answered) {
    if (answered.bodyHash !== hash) return { state: 'conflict' }
    return { state: 'answer', answer: answered.answer }
  }
  const inFlight = inFlightRequests.get(key)
  if (inFlight) {
    if (inFlight.bodyHash !== hash) return { state: 'conflict' }
    return { state: 'in_flight' }
  }
  return { state: 'new' }
}

export function beginCookieRequest(
  key: string,
  hash: string
): {
  settle: (answer: CookieReplayAnswer, isDeterministic: boolean) => void
} {
  inFlightRequests.set(key, { bodyHash: hash })
  let isSettled = false
  return {
    settle(answer: CookieReplayAnswer, isDeterministic: boolean): void {
      if (isSettled) return
      isSettled = true
      inFlightRequests.delete(key)
      if (!isDeterministic) return
      const at = Date.now()
      answeredRequests.set(key, { at, bodyHash: hash, answer })
      pruneRequestIds(at)
    }
  }
}
