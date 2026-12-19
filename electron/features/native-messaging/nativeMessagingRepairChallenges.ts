import crypto from 'crypto'

interface RepairChallenge {
  nonce: string
  expiresAt: number
}

const CHALLENGE_TTL_MS = 5 * 60 * 1000
const MAX_CHALLENGES = 32

function normalizeProfileId(profileId: string): string | null {
  if (typeof profileId !== 'string') return null
  const trimmed = profileId.trim()
  return trimmed.length > 0 ? trimmed : null
}

/** Short-lived nonces for explicit revoked-profile re-pairing. */
export class NativeMessagingRepairChallenges {
  private readonly challenges = new Map<string, RepairChallenge>()

  issue(profileId: string, isProfileRevoked: boolean): string | null {
    if (!isProfileRevoked) return null

    const id = normalizeProfileId(profileId)
    if (!id) return null

    const now = Date.now()
    for (const [key, entry] of this.challenges) {
      const remaining = entry.expiresAt - now
      if (remaining <= 0 || remaining > CHALLENGE_TTL_MS) this.challenges.delete(key)
    }

    // A health poll of a running extension may run while the user is pairing.
    // Reuse an unexpired challenge instead of invalidating a pairing request.
    const existing = this.challenges.get(id)
    if (existing && existing.expiresAt > now) return existing.nonce

    // Bound requests from local processes that do not hold the pairing secret.
    if (this.challenges.size >= MAX_CHALLENGES) {
      const oldest = [...this.challenges.entries()].sort(
        (left, right) => left[1].expiresAt - right[1].expiresAt
      )[0]
      if (oldest) this.challenges.delete(oldest[0])
    }

    const nonce = crypto.randomBytes(24).toString('hex')
    this.challenges.set(id, { nonce, expiresAt: now + CHALLENGE_TTL_MS })
    return nonce
  }

  isValid(profileId: string, nonce: string, shouldConsume = true): boolean {
    const id = normalizeProfileId(profileId)
    if (!id) return false
    const pending = this.challenges.get(id)
    if (!pending) return false
    const remaining = pending.expiresAt - Date.now()
    if (remaining <= 0 || remaining > CHALLENGE_TTL_MS) {
      this.challenges.delete(id)
      return false
    }
    if (typeof nonce !== 'string') return false
    const expected = Buffer.from(pending.nonce, 'utf8')
    const actual = Buffer.from(nonce, 'utf8')
    if (expected.length !== actual.length) return false
    const isValid = crypto.timingSafeEqual(expected, actual)
    if (isValid && shouldConsume) this.challenges.delete(id)
    return isValid
  }

  delete(profileId: string): void {
    const id = normalizeProfileId(profileId)
    if (id) this.challenges.delete(id)
  }

  clear(): void {
    this.challenges.clear()
  }
}
