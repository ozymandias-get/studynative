/**
 * Normalizes a runtime/automation error code to a stable lowercase form.
 * Shared by the automation classifier and renderer send pipelines so both
 * sides agree on casing, empty values and framework noise.
 */
export function normalizeErrorCode(raw: unknown, fallback: string = 'unknown'): string {
  if (typeof raw === 'number') return String(raw)

  let candidate: unknown = raw
  if (raw instanceof Error) {
    const errorCode = (raw as Error & { code?: unknown }).code
    candidate = typeof errorCode === 'string' && errorCode.trim() ? errorCode : raw.message
  } else if (typeof raw === 'object' && raw !== null) {
    const objectCode = (raw as { code?: unknown }).code
    candidate = typeof objectCode === 'string' ? objectCode : raw
  }

  if (typeof candidate === 'string') {
    const normalized = candidate.trim().toLowerCase()
    if (!normalized || normalized === 'illegal invocation') return fallback
    return normalized
  }
  return fallback
}
