import { type ClassValue, clsx } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

const HEX_COLOR_REGEX = /^#([\da-f]{3}){1,2}$/i
const HEX_COLOR_WITH_ALPHA_REGEX = /^#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i
const HEX_CHANNELS_REGEX = /^(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i

/**
 * Uygulamanın tek tipografi ölçeği `--text-sn-*` tokenlarıdır (`text-sn-10` …
 * `text-sn-20`). tailwind-merge bu özel ölçekleri tanımadığı için
 * `text-sn-12 text-muted` gibi bir dizgide birini diğerine "çakışan"
 * sanıp sonuncuyu atıyordu: renk kazanınca punto, punto kazanınca renk kayboluyordu.
 * Bu sessiz bir hataydı — birincil düğmede beyaz zemin üzerine beyaz metin gibi.
 *
 * Ölçek `font-size` grubuna **önek olmadan** (`sn-12`) kaydedilir; artık bir
 * `text-sn-*` ile bir renk sınıfı aynı anda kullanılabilir ve ikisi de korunur.
 */
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      'font-size': [
        {
          text: ['sn-10', 'sn-11', 'sn-12', 'sn-13', 'sn-14', 'sn-15', 'sn-16', 'sn-18', 'sn-20']
        }
      ]
    }
  }
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Returns true if the value is a 3- or 6-digit hex color string (with leading `#`). */
export function isValidHexColor(color: unknown): color is string {
  return typeof color === 'string' && HEX_COLOR_REGEX.test(color)
}

/** Returns true for a `#`-prefixed CSS hex color, with optional 4/8-digit alpha. */
export function isValidHexColorWithAlpha(color: unknown): color is string {
  return typeof color === 'string' && HEX_COLOR_WITH_ALPHA_REGEX.test(color)
}

function parseHexChannels(hex: string): [number, number, number] {
  const normalized = hex.startsWith('#') ? hex.slice(1) : hex
  const expanded =
    normalized.length <= 4 ? [...normalized].map((char) => char + char).join('') : normalized
  return [
    parseInt(expanded.slice(0, 2), 16),
    parseInt(expanded.slice(2, 4), 16),
    parseInt(expanded.slice(4, 6), 16)
  ]
}

/**
 * WCAG relative luminance (0 = black, 1 = white) for a hex colour. Invalid
 * values fall back to black so contrast helpers still return a deterministic
 * result instead of NaN.
 */
export function getRelativeLuminance(hex: string): number {
  const normalized = hex.startsWith('#') ? hex.slice(1) : hex
  if (!HEX_CHANNELS_REGEX.test(normalized)) return 0
  const [r, g, b] = parseHexChannels(normalized).map((channel) => {
    const srgb = channel / 255
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function contrastRatio(first: number, second: number): number {
  const lighter = Math.max(first, second)
  const darker = Math.min(first, second)
  return (lighter + 0.05) / (darker + 0.05)
}

const DARK_ACCENT_FOREGROUND = '#0c0c0e'
const LIGHT_ACCENT_FOREGROUND = '#f4f4f5'
const DARK_ACCENT_FOREGROUND_LUMINANCE = getRelativeLuminance(DARK_ACCENT_FOREGROUND)
const LIGHT_ACCENT_FOREGROUND_LUMINANCE = getRelativeLuminance(LIGHT_ACCENT_FOREGROUND)

/**
 * Picks the dark or light ink that keeps the best WCAG contrast on a user's
 * accent colour, so both very light picks (yellow/sky) and dark picks
 * (purple/red) stay legible on filled accent buttons.
 */
export function getAccentForegroundColor(hex: string): string {
  const luminance = getRelativeLuminance(hex)
  const darkContrast = contrastRatio(luminance, DARK_ACCENT_FOREGROUND_LUMINANCE)
  const lightContrast = contrastRatio(luminance, LIGHT_ACCENT_FOREGROUND_LUMINANCE)
  return darkContrast >= lightContrast ? DARK_ACCENT_FOREGROUND : LIGHT_ACCENT_FOREGROUND
}

/**
 * Expose a native `title` attribute only when an element is actually truncated
 * so non-truncated labels do not trigger jarring OS tooltips on hover.
 */
export function syncTruncatedTitle(element: HTMLElement, fullText: string) {
  if (element.scrollWidth > element.clientWidth) {
    element.title = fullText
  } else {
    element.removeAttribute('title')
  }
}

/**
 * Hex renk kodunu RGBA formatına çevirir
 * @param {string} hex - Hex renk kodu (ör: #ffffff veya ffffff)
 * @param {number} alpha - Opaklık (0-1 arası)
 * @returns {string} rgba(r, g, b, alpha)
 */
export function hexToRgba(hex: string, alpha: number = 1): string {
  const safeAlpha =
    typeof alpha === 'number' && Number.isFinite(alpha) ? Math.min(1, Math.max(0, alpha)) : 1
  if (!hex) return `rgba(0, 0, 0, ${safeAlpha})`

  const prefixedHex = hex.startsWith('#') ? hex : `#${hex}`
  if (!isValidHexColor(prefixedHex)) return `rgba(0, 0, 0, ${safeAlpha})`
  const [r, g, b] = parseHexChannels(prefixedHex)

  return `rgba(${r}, ${g}, ${b}, ${safeAlpha})`
}
