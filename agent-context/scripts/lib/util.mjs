/**
 * Small deterministic helpers shared by the agent-context tooling.
 */
import { createHash } from 'node:crypto'

/** Locale-independent string ordering for deterministic output across OSes. */
export function compareStrings(left, right) {
  if (left === right) return 0
  return left < right ? -1 : 1
}

export function sortBy(items, keyFn) {
  return [...items].sort((left, right) => compareStrings(keyFn(left), keyFn(right)))
}

export function normalizeLineEndings(text) {
  return text.replaceAll('\r\n', '\n').replaceAll('\r', '\n')
}

export function sha256(value) {
  return createHash('sha256').update(value).digest('hex')
}

export function escapeCell(value) {
  return String(value)
    .replaceAll('\\', '\\\\')
    .replaceAll('|', '\\|')
    .replaceAll('\n', ' ')
    .replaceAll('\r', ' ')
    .trim()
}

export function mdTable(headers, rows) {
  const lines = []
  lines.push(`| ${headers.map(escapeCell).join(' | ')} |`)
  lines.push(`| ${headers.map(() => '---').join(' | ')} |`)
  for (const row of rows) {
    lines.push(`| ${row.map(escapeCell).join(' | ')} |`)
  }
  return lines.join('\n')
}

export function shortList(items, max = 6) {
  if (items.length === 0) return '—'
  if (items.length <= max) return items.map((item) => `\`${item}\``).join(', ')
  return `${items
    .slice(0, max)
    .map((item) => `\`${item}\``)
    .join(', ')} (+${items.length - max} more)`
}

export function firstSentence(text, maxLength = 180) {
  const trimmed = String(text).replaceAll(/\s+/g, ' ').trim()
  if (!trimmed) return ''
  const match = trimmed.match(/^(.+?[.!?])(\s|$)/)
  const sentence = (match ? match[1] : trimmed).trim()
  if (sentence.length <= maxLength) return sentence
  return `${sentence.slice(0, maxLength - 1).trimEnd()}…`
}

const SECRET_PATTERNS = [
  /\bsk-[A-Za-z0-9_-]{10,}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{10,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{10,}\b/g,
  /\bAKIA[0-9A-Z]{12,}\b/g,
  /\bBearer\s+[A-Za-z0-9._-]{10,}/gi,
  /\b(?:api[_-]?key|token|secret|password|passwd|authorization)\s*[:=]\s*['"]?[^\s'"`]{6,}/gi,
  /[A-Za-z]:\\Users\\[^\\\s]+/g,
  /\/(?:home|Users)\/[^/\s]+\//g
]

/** Remove secret-like tokens and user-specific paths from free text. */
export function sanitizeText(text, maxLength = 180) {
  let value = String(text)
  for (const pattern of SECRET_PATTERNS) {
    value = value.replaceAll(pattern, (match) => {
      if (match.includes('Users\\') || match.startsWith('/home/') || match.startsWith('/Users/')) {
        return '<user-path>'
      }
      return '<redacted>'
    })
  }
  value = value.replaceAll(/[A-Za-z0-9+/=]{32,}/g, '<redacted>')
  return firstSentence(value, maxLength)
}

export function uniqueSorted(values, compare = compareStrings) {
  return [...new Set(values)].sort(compare)
}

export function countBy(items, keyFn) {
  const counts = new Map()
  for (const item of items) {
    const key = keyFn(item)
    counts.set(key, (counts.get(key) || 0) + 1)
  }
  return counts
}
