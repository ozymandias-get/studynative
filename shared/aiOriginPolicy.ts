/**
 * Shared origin policy for AI platform URLs and selector transfers.
 *
 * HTTPS is allowed without embedded credentials. Plain HTTP is allowed only for
 * loopback hosts so local AI servers (Open WebUI, Ollama, LM Studio) work
 * without opening the policy to arbitrary cleartext origins. Userinfo is
 * rejected everywhere: URLs may be persisted in configs or logs, and the other
 * AI URL gates already forbid it.
 */
function isLoopbackHostname(hostname: unknown): boolean {
  if (typeof hostname !== 'string') return false
  const normalized = hostname
    .trim()
    .toLowerCase()
    .replaceAll(/^\[|\]$/g, '')
    .replace(/\.$/, '')
  return normalized === 'localhost' || normalized === '127.0.0.1' || normalized === '::1'
}

export function isAllowedAiOriginUrl(value: unknown): boolean {
  if (value instanceof URL) {
    if (value.username || value.password) return false
    if (value.protocol === 'https:') return true
    return value.protocol === 'http:' && isLoopbackHostname(value.hostname)
  }
  if (typeof value !== 'string' || !value.trim()) return false
  try {
    return isAllowedAiOriginUrl(new URL(value))
  } catch {
    return false
  }
}
