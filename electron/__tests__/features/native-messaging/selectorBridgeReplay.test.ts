import { describe, expect, it } from 'vitest'

import { SELECTOR_REQUEST_TTL_MS } from '../../../../shared/constants/selectorTransfer.js'
import {
  beginRequest,
  bodyFingerprint,
  lookupReplay,
  requestKey
} from '../../../features/native-messaging/selectorBridgeReplay.js'

describe('selectorBridgeReplay', () => {
  it('keeps answered request ids when the clock moves backwards', () => {
    const key = requestKey('profile', 'clock-rollback-request')
    const hash = bodyFingerprint('{"selector":"#ask"}')
    const entry = beginRequest(key, hash)
    entry.settle({ status: 200, body: { ok: true } }, true)

    expect(lookupReplay(key, hash, Date.now() - 60_000)).toMatchObject({ state: 'answer' })
    expect(
      lookupReplay(key, bodyFingerprint('{"selector":"#other"}'), Date.now() - 60_000)
    ).toEqual({
      state: 'conflict'
    })
  })

  it('forgets an answered request id once it is older than the TTL', () => {
    const key = requestKey('profile', 'expired-request')
    const hash = bodyFingerprint('{"selector":"#ask"}')
    const entry = beginRequest(key, hash)
    entry.settle({ status: 200, body: { ok: true } }, true)

    expect(lookupReplay(key, hash, Date.now() + SELECTOR_REQUEST_TTL_MS + 1_000)).toEqual({
      state: 'new'
    })
  })
})
