import { describe, expect, it } from 'vitest'

import {
  isAutoCleanCooldownActive,
  shouldTriggerAutoClean,
  SMART_CACHE_CONFIG,
  type CachePressure
} from '@electron/core/smartCachePolicy'

function pressure(shouldAutoClean: boolean): CachePressure {
  return {
    level: shouldAutoClean ? 'warning' : 'normal',
    percentage: shouldAutoClean ? 80 : 20,
    usedBytes: 0,
    limitBytes: 100,
    excessBytes: 0,
    shouldAutoClean
  }
}

const COOLDOWN_MS = SMART_CACHE_CONFIG.AUTO_CLEAN_COOLDOWN_MS

describe('isAutoCleanCooldownActive', () => {
  it('is inactive when no auto-clean has run', () => {
    expect(isAutoCleanCooldownActive({ lastAutoCleanAt: null, cooldownMs: COOLDOWN_MS }, 0)).toBe(
      false
    )
  })

  it('stays active for the 10 minute cooldown and expires at the boundary', () => {
    const config = { lastAutoCleanAt: 1_000, cooldownMs: COOLDOWN_MS }

    expect(isAutoCleanCooldownActive(config, 1_000 + COOLDOWN_MS - 1)).toBe(true)
    expect(isAutoCleanCooldownActive(config, 1_000 + COOLDOWN_MS)).toBe(false)
  })

  it('treats a backwards clock jump as inactive so cleanup is not blocked', () => {
    const config = { lastAutoCleanAt: 1_000, cooldownMs: COOLDOWN_MS }

    expect(isAutoCleanCooldownActive(config, 500)).toBe(false)
  })
})

describe('shouldTriggerAutoClean', () => {
  it('requires auto-clean pressure', () => {
    expect(
      shouldTriggerAutoClean(pressure(false), { lastAutoCleanAt: null, cooldownMs: COOLDOWN_MS }, 0)
    ).toBe(false)
  })

  it('blocks during cooldown and allows once it expires or the clock moves back', () => {
    const config = { lastAutoCleanAt: 1_000, cooldownMs: COOLDOWN_MS }

    expect(shouldTriggerAutoClean(pressure(true), config, 1_000 + COOLDOWN_MS - 1)).toBe(false)
    expect(shouldTriggerAutoClean(pressure(true), config, 1_000 + COOLDOWN_MS)).toBe(true)
    expect(shouldTriggerAutoClean(pressure(true), config, 500)).toBe(true)
  })
})
