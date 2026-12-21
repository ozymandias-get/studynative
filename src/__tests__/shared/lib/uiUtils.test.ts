/**
 * Tests for src/shared/lib/uiUtils.ts — cn(), isValidHexColor(), hexToRgba().
 *
 * Pure utility functions used throughout the app for class merging and
 * color manipulation. If these break, dozens of components break too.
 */
import {
  cn,
  getAccentForegroundColor,
  getRelativeLuminance,
  hexToRgba,
  isValidHexColor,
  isValidHexColorWithAlpha
} from '@shared/lib/uiUtils'

import { describe, expect, it } from 'vitest'

describe('cn (className utility)', () => {
  it('merges conflicting tailwind classes (later wins)', () => {
    expect(cn('p-4', 'p-2')).toBe('p-2')
    expect(cn('text-red-500', 'text-blue-500')).toBe('text-blue-500')
  })

  // The app's typography scale is `text-sn-*`. tailwind-merge did not know it,
  // so it treated `text-sn-12` and `text-muted` as rivals and kept
  // only the last one - silently, in both orders. That is how a `default`
  // Button ended up with `bg-default` and no `text-accent-foreground`: white
  // text on a white button, on the dark surface.
  it('keeps a ql text size alongside a text color', () => {
    expect(cn('text-sn-12 text-muted')).toBe('text-sn-12 text-muted')
    expect(cn('text-accent-foreground text-sn-12')).toBe('text-accent-foreground text-sn-12')
    expect(cn('text-sn-11 text-danger')).toBe('text-sn-11 text-danger')
  })

  it('still resolves two text colors against each other', () => {
    expect(cn('text-sn-12 text-muted', 'text-foreground')).toBe('text-sn-12 text-foreground')
  })

  it('still resolves two ql text sizes against each other (later wins)', () => {
    expect(cn('text-sn-10', 'text-sn-14')).toBe('text-sn-14')
    // The scale overrides a variant size, which is what `size="sm"` supplies.
    expect(cn('text-xs text-sn-12')).toBe('text-sn-12')
  })
})

describe('isValidHexColor', () => {
  it.each([
    ['#abc', true],
    ['#FFF', true],
    ['#abcdef', true],
    ['#FFFFFF', true],
    ['#aBcDeF', true],
    ['#ABC', true],
    ['abcdef', false],
    ['#abcd', false],
    ['#abcde', false],
    ['#abcdefg', false],
    ['#', false],
    ['#xyzxyz', false],
    ['#abcdeg', false]
  ])('checks %s as %s', (input, expected) => {
    expect(isValidHexColor(input)).toBe(expected)
  })
})

describe('isValidHexColorWithAlpha', () => {
  it.each([
    ['#abc', true],
    ['#abcd', true],
    ['#abcdef', true],
    ['#abcdef12', true],
    ['abcd', false],
    ['#abcde', false],
    ['#abcdef123', false]
  ])('checks %s as %s', (input, expected) => {
    expect(isValidHexColorWithAlpha(input)).toBe(expected)
  })
})

describe('hexToRgba', () => {
  it('converts 6-digit hex to rgba', () => {
    expect(hexToRgba('#ffffff', 1)).toBe('rgba(255, 255, 255, 1)')
    expect(hexToRgba('#000000', 1)).toBe('rgba(0, 0, 0, 1)')
    expect(hexToRgba('#ff0000', 0.5)).toBe('rgba(255, 0, 0, 0.5)')
  })

  it('converts 3-digit hex to 6-digit', () => {
    expect(hexToRgba('#fff', 1)).toBe('rgba(255, 255, 255, 1)')
    expect(hexToRgba('#000', 1)).toBe('rgba(0, 0, 0, 1)')
    expect(hexToRgba('#f00', 1)).toBe('rgba(255, 0, 0, 1)')
  })

  it('accepts hex without leading #', () => {
    expect(hexToRgba('ffffff', 1)).toBe('rgba(255, 255, 255, 1)')
  })

  it('returns default rgba(0, 0, 0, alpha) for empty input', () => {
    expect(hexToRgba('', 0.3)).toBe('rgba(0, 0, 0, 0.3)')
  })

  it('defaults alpha to 1', () => {
    expect(hexToRgba('#ffffff')).toBe('rgba(255, 255, 255, 1)')
  })

  it('accepts uppercase 3-digit hex', () => {
    expect(hexToRgba('#ABC', 1)).toBe('rgba(170, 187, 204, 1)')
  })

  it('falls back for unsupported hex lengths', () => {
    expect(hexToRgba('#abcd', 1)).toBe('rgba(0, 0, 0, 1)')
    expect(hexToRgba('#ffffffff', 0.5)).toBe('rgba(0, 0, 0, 0.5)')
    expect(hexToRgba('#12345', 1)).toBe('rgba(0, 0, 0, 1)')
  })

  it('clamps alpha and falls back when alpha is not finite', () => {
    expect(hexToRgba('#ff0000', -1)).toBe('rgba(255, 0, 0, 0)')
    expect(hexToRgba('#ff0000', 2)).toBe('rgba(255, 0, 0, 1)')
    expect(hexToRgba('#ff0000', Number.NaN)).toBe('rgba(255, 0, 0, 1)')
  })
})

describe('getRelativeLuminance', () => {
  it('computes WCAG relative luminance', () => {
    expect(getRelativeLuminance('#000000')).toBe(0)
    expect(getRelativeLuminance('#ffffff')).toBe(1)
    expect(getRelativeLuminance('#7b84ff')).toBe(0.27933482004305965)
    expect(getRelativeLuminance('#123456')).toBe(0.03256466884775973)
  })

  it('falls back to black for invalid input', () => {
    expect(getRelativeLuminance('not-a-color')).toBe(0)
  })
})

describe('getAccentForegroundColor', () => {
  it('picks dark ink on light accents and light ink on dark accents', () => {
    expect(getAccentForegroundColor('#ffff00')).toBe('#0c0c0e')
    expect(getAccentForegroundColor('#7b84ff')).toBe('#0c0c0e')
    expect(getAccentForegroundColor('#000000')).toBe('#f4f4f5')
    expect(getAccentForegroundColor('#123456')).toBe('#f4f4f5')
    expect(getAccentForegroundColor('#ffffff')).toBe('#0c0c0e')
  })
})
