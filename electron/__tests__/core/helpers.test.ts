import { describe, expect, it, vi } from 'vitest'

import { getErrnoCode, getErrorMessage, unrefTimer } from '../../core/coreHelpers.js'

describe('electron/core/coreHelpers', () => {
  it('reads a Node errno code from thrown values', () => {
    expect(getErrnoCode(Object.assign(new Error('busy'), { code: 'EBUSY' }))).toBe('EBUSY')
    expect(getErrnoCode(new Error('plain'))).toBeUndefined()
    expect(getErrnoCode(null)).toBeUndefined()
  })

  it('extracts a safe error message', () => {
    expect(getErrorMessage(new Error('broken'))).toBe('broken')
    expect(getErrorMessage('raw failure')).toBe('raw failure')
  })

  it('unrefs a Node timer so it does not keep the process alive', () => {
    const unref = vi.fn()
    unrefTimer({ unref })

    expect(unref).toHaveBeenCalledTimes(1)
  })
})
