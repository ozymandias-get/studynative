/**
 * Sanitization of the element fingerprints the picker persists alongside a
 * selector.
 *
 * A fingerprint is attacker-reachable through the same IPC payload as the
 * config, so it is validated field by field and rebuilt from scratch: unknown
 * keys never survive because the returned object is assembled explicitly.
 */
import type { AutomationElementFingerprint, AutomationHostDescriptor } from '@shared-core/types'

import {
  MAX_CLASS_TOKEN_LENGTH,
  MAX_CLASS_TOKENS,
  MAX_HOST_NTH_CHILD,
  MAX_PATH_SEGMENTS,
  MAX_SEGMENT_LENGTH
} from './aiConfigConstants.js'
import {
  sanitizeBoundedNumber,
  sanitizeSelector,
  sanitizeString,
  sanitizeStringList,
  setIfDefined
} from './aiConfigScalars.js'

function sanitizeClassTokens(value: unknown): string[] | null | undefined {
  return sanitizeStringList(value, {
    maxLength: MAX_CLASS_TOKEN_LENGTH,
    maxCount: MAX_CLASS_TOKENS,
    dedupe: true
  })
}

function sanitizePathSegments(value: unknown): string[] | null | undefined {
  if (value === undefined) return undefined
  if (value === null) return null
  if (!Array.isArray(value) || value.length > MAX_PATH_SEGMENTS) return undefined
  const normalized: string[] = []
  for (const entry of value) {
    const item = sanitizeString(entry, MAX_SEGMENT_LENGTH)
    if (typeof item !== 'string') return undefined
    normalized.push(item)
  }
  return normalized
}

function sanitizeHostDescriptor(value: unknown): AutomationHostDescriptor | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const raw = value as Partial<AutomationHostDescriptor>
  const selector = sanitizeSelector(raw.selector)
  const tag = sanitizeString(raw.tag, 64)
  if (!selector || !tag) {
    return null
  }

  const safeId = sanitizeString(raw.safeId, 256)
  const dataTestId = sanitizeString(raw.dataTestId, 256)
  const classTokens = sanitizeClassTokens(raw.classTokens)
  const nthChild =
    typeof raw.nthChild === 'number' && Number.isInteger(raw.nthChild)
      ? sanitizeBoundedNumber(raw.nthChild, MAX_HOST_NTH_CHILD, 1)
      : undefined

  return {
    selector,
    tag,
    ...setIfDefined('safeId', safeId),
    ...setIfDefined('dataTestId', dataTestId),
    ...setIfDefined('classTokens', classTokens),
    ...setIfDefined('nthChild', nthChild)
  }
}

function sanitizeHostChain(value: unknown): AutomationHostDescriptor[] | null | undefined {
  if (value === undefined) return undefined
  if (value === null) return null
  if (!Array.isArray(value)) return undefined

  if (value.length > MAX_PATH_SEGMENTS) return undefined
  const normalized: AutomationHostDescriptor[] = []
  for (const entry of value) {
    const descriptor = sanitizeHostDescriptor(entry)
    if (!descriptor) return undefined
    normalized.push(descriptor)
  }
  return normalized
}

export function sanitizeFingerprint(
  value: unknown
): AutomationElementFingerprint | null | undefined {
  if (value === undefined) return undefined
  if (value === null) return null
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined

  const raw = value as Partial<AutomationElementFingerprint>
  const tag = sanitizeString(raw.tag, 64)
  if (!tag) return undefined

  const role = sanitizeString(raw.role, 128)
  const type = sanitizeString(raw.type, 64)
  const text = sanitizeString(raw.text, 256)
  const name = sanitizeString(raw.name, 256)
  const placeholder = sanitizeString(raw.placeholder, 256)
  const ariaLabel = sanitizeString(raw.ariaLabel, 256)
  const dataTestId = sanitizeString(raw.dataTestId, 256)
  const safeId = sanitizeString(raw.safeId, 256)
  const classTokens = sanitizeClassTokens(raw.classTokens)
  const localPath = sanitizePathSegments(raw.localPath)
  const hostChain = sanitizeHostChain(raw.hostChain)
  const isContentEditable =
    typeof raw.contentEditable === 'boolean' ? raw.contentEditable : undefined

  return {
    tag,
    ...setIfDefined('role', role),
    ...setIfDefined('type', type),
    ...setIfDefined('contentEditable', isContentEditable),
    ...setIfDefined('text', text),
    ...setIfDefined('name', name),
    ...setIfDefined('placeholder', placeholder),
    ...setIfDefined('ariaLabel', ariaLabel),
    ...setIfDefined('dataTestId', dataTestId),
    ...setIfDefined('safeId', safeId),
    ...setIfDefined('classTokens', classTokens),
    ...setIfDefined('localPath', localPath),
    ...setIfDefined('hostChain', hostChain)
  }
}
