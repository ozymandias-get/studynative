import { type ClassValue, clsx } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

const HEX_COLOR_REGEX = /^#([\da-f]{3}){1,2}$/i

/**
 * Uygulamanın tek tipografi ölçeği `--text-sn-*` tokenlarıdır (`text-sn-10` …
 * `text-sn-28`). tailwind-merge bu özel ölçekleri tanımadığı için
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
          text: [
            'sn-10',
            'sn-11',
            'sn-12',
            'sn-13',
            'sn-14',
            'sn-15',
            'sn-16',
            'sn-18',
            'sn-20',
            'sn-28'
          ]
        }
      ]
    }
  }
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Returns true if the value is a 3- or 6-digit hex color string (with leading `#`). */
export function isValidHexColor(color: string) {
  return HEX_COLOR_REGEX.test(color)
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
  const cleanHex = prefixedHex.slice(1)

  const fullHex =
    cleanHex.length === 3 ? [...cleanHex].map((char) => char + char).join('') : cleanHex

  const r = parseInt(fullHex.substring(0, 2), 16)
  const g = parseInt(fullHex.substring(2, 4), 16)
  const b = parseInt(fullHex.substring(4, 6), 16)

  return `rgba(${r}, ${g}, ${b}, ${safeAlpha})`
}
