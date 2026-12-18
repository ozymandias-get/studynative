import { afterEach, describe, expect, it, vi } from 'vitest'

import { NativeMessagingRepairChallenges } from '../../../features/native-messaging/nativeMessagingRepairChallenges.js'

describe('NativeMessagingRepairChallenges', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('consumes a valid nonce after successful verification', () => {
    const challenges = new NativeMessagingRepairChallenges()
    const nonce = challenges.issue('profile-a-1234', true)

    expect(nonce).toBeTruthy()
    expect(challenges.isValid('profile-a-1234', nonce!)).toBe(true)
    expect(challenges.isValid('profile-a-1234', nonce!)).toBe(false)
  })

  it('can verify without consuming when the caller commits later', () => {
    const challenges = new NativeMessagingRepairChallenges()
    const nonce = challenges.issue('profile-a-1234', true)!

    expect(challenges.isValid('profile-a-1234', nonce, false)).toBe(true)
    expect(challenges.isValid('profile-a-1234', nonce, false)).toBe(true)
    expect(challenges.isValid('profile-a-1234', nonce)).toBe(true)
  })

  it('expires a nonce at the boundary and removes it from the map', () => {
    vi.useFakeTimers()
    vi.setSystemTime(1000)
    const challenges = new NativeMessagingRepairChallenges()
    const nonce = challenges.issue('profile-a-1234', true)!

    vi.setSystemTime(1000 + 5 * 60 * 1000)
    expect(challenges.isValid('profile-a-1234', nonce, false)).toBe(false)
    expect(challenges.issue('profile-a-1234', true)).not.toBe(nonce)
  })
})
