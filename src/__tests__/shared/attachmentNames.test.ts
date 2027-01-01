import { attachmentFileStem } from '@shared-core/lib/attachmentNames'

import { describe, expect, it } from 'vitest'

describe('attachmentFileStem', () => {
  it('extracts the stable transfer stem for generated attachment names', () => {
    expect(attachmentFileStem('studynative-abc123def456.png')).toBe('studynative-abc123def456')
  })

  it('removes a copy suffix attached without whitespace', () => {
    expect(attachmentFileStem('studynative-abc123def456(1).webp')).toBe('studynative-abc123def456')
  })

  it('removes a copy suffix separated by whitespace', () => {
    expect(attachmentFileStem('studynative-abc123def456 (1).webp')).toBe('studynative-abc123def456')
  })
})
