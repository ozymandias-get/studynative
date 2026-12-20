import { validateAndParseUrl } from '@shared/lib/urlUtils'

/** Returns an i18n error key when the base URL is missing or malformed. */
export function validateProviderBaseUrl(value: string): string {
  if (!value.trim()) return 'error_url_required'
  const { status, url } = validateAndParseUrl(value)
  if (status === 'protocol_not_allowed') return 'error_url_protocol'
  if (status !== 'ok' || !url) return 'error_url_invalid'
  return url.hostname.includes('.') ? '' : 'error_url_invalid'
}
