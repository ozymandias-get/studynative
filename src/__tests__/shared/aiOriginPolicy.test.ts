import { isAllowedAiOriginUrl } from '@shared-core/aiOriginPolicy'

import { describe, expect, it } from 'vitest'

describe('isAllowedAiOriginUrl', () => {
  it.each([
    'https://example.com/chat',
    new URL('https://example.com/chat'),
    'http://localhost:11434/',
    'http://127.0.0.1:11434/',
    'http://[::1]:11434/',
    new URL('http://[::1]:11434/')
  ])('accepts an allowed origin: %s', (url) => {
    expect(isAllowedAiOriginUrl(url)).toBe(true)
  })

  it.each([
    null,
    undefined,
    42,
    {},
    '',
    '   ',
    'not a url',
    'http://example.com/',
    'ftp://example.com/',
    'javascript:alert(1)',
    'http://localhost..:11434/'
  ])('rejects a disallowed value: %j', (url) => {
    expect(isAllowedAiOriginUrl(url)).toBe(false)
  })

  it('accepts a loopback host with one DNS root dot', () => {
    expect(isAllowedAiOriginUrl('http://localhost.:11434/')).toBe(true)
    expect(isAllowedAiOriginUrl(new URL('http://localhost.:11434/'))).toBe(true)
  })

  it.each([
    'https://user:secret@example.com/',
    'https://user@example.com/',
    'http://user:pass@localhost:11434/',
    new URL('https://user:secret@example.com/')
  ])('rejects embedded URL credentials: %s', (url) => {
    expect(isAllowedAiOriginUrl(url)).toBe(false)
  })
})
