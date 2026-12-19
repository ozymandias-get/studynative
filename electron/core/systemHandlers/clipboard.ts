/**
 * Strip terminal control characters and escape sequences that could be
 * used in pastejacking attacks.
 */
export function sanitizeClipboardText(raw: string): string {
  let cleaned = raw.replaceAll(/\x1b\[[\d;?]*[A-Za-z]/g, '')
  cleaned = cleaned.replaceAll(/\x1b][\d;]?.*?(?:\x1b\\|\x07)/g, '')
  cleaned = cleaned.replaceAll(/\x1b[\x40-\x5F]/g, '')
  // 8-bit C1 CSI/OSC sequences active in terminals that treat 0x80-0x9F as controls.
  cleaned = cleaned.replaceAll(/\x9b[\d;?]*[A-Za-z]/g, '')
  cleaned = cleaned.replaceAll(/\x9d[\d;]?.*?(?:\x9c|\x07)/g, '')
  cleaned = cleaned.replaceAll(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F]/g, '')
  // Bidi controls can visually reorder pasted text (Trojan Source / pastejacking).
  cleaned = cleaned.replaceAll(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
  return cleaned
}
