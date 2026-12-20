import type {
  AiSelectorConfig,
  AutomationConfig,
  SelectorHealth,
  SubmitMode
} from './types/index.js'

const REGISTRABLE_THIRD_LEVEL_SUFFIXES = new Set(['co', 'com', 'net', 'org', 'gov', 'edu'])

const KNOWN_HOST_PREFIXES = new Set(['www', 'app', 'chat'])

export function normalizeSubmitMode(value: unknown): SubmitMode | undefined {
  if (typeof value !== 'string') {
    return undefined
  }

  const normalized = value.trim().toLowerCase()
  if (!normalized) {
    return undefined
  }

  if (normalized === 'enter' || normalized === 'enter_key') {
    return 'enter_key'
  }

  if (normalized === 'click' || normalized === 'mixed') {
    return normalized
  }

  return undefined
}

export function canonicalizeHostname(hostname: unknown): string | null {
  if (typeof hostname !== 'string') {
    return null
  }

  const normalized = hostname.trim().toLowerCase().replace(/\.+$/, '')
  if (!normalized) {
    return null
  }

  // IP literals and bare loopback hosts are already exact; running the label
  // heuristics on them would turn `127.0.0.1` into `0.1`.
  if (
    normalized === 'localhost' ||
    normalized.includes(':') ||
    /^\d{1,3}(?:\.\d{1,3}){3}$/.test(normalized)
  ) {
    return normalized
  }

  const labels = normalized.split('.').filter(Boolean)
  if (labels.length === 0) {
    return null
  }

  const last = labels[labels.length - 1] || ''
  const secondLast = labels[labels.length - 2] || ''
  const isThirdLevelSuffix =
    last.length === 2 &&
    secondLast.length <= 3 &&
    REGISTRABLE_THIRD_LEVEL_SUFFIXES.has(secondLast) &&
    labels.length >= 3
  // Keep at least the registrable domain: a public suffix on its own (e.g.
  // `co.uk`) must never become the canonical host for unrelated sites.
  const registrableLabelCount = isThirdLevelSuffix ? 3 : 2

  while (labels.length > registrableLabelCount && KNOWN_HOST_PREFIXES.has(labels[0] ?? '')) {
    labels.shift()
  }

  // Only strip the known prefixes above. Collapsing arbitrary subdomains onto
  // the registrable domain would merge distinct products (e.g. Gemini,
  // NotebookLM and AI Studio all live under google.com).
  return labels.join('.')
}

export function normalizeSelectorHealth(value: unknown): SelectorHealth | undefined {
  if (
    value === 'ready' ||
    value === 'migrated' ||
    value === 'repaired' ||
    value === 'needs_repick'
  ) {
    return value
  }

  return undefined
}

/**
 * Convert an `AiSelectorConfig` (potentially loose-typed) into a strict
 * `AutomationConfig` shape suitable for IPC/script generation. Centralized
 * here so that the AI sender pipeline and the Settings selectors UI use
 * the same normalization rules.
 */
export function toAutomationConfig(config: AiSelectorConfig): AutomationConfig {
  return {
    version: config.version === 2 ? 2 : undefined,
    input: typeof config.input === 'string' || config.input === null ? config.input : null,
    button: typeof config.button === 'string' || config.button === null ? config.button : null,
    waitFor: typeof config.waitFor === 'string' || config.waitFor === null ? config.waitFor : null,
    submitMode: normalizeSubmitMode(config.submitMode) || undefined,
    inputCandidates: Array.isArray(config.inputCandidates) ? config.inputCandidates : null,
    buttonCandidates: Array.isArray(config.buttonCandidates) ? config.buttonCandidates : null,
    inputFingerprint: config.inputFingerprint || null,
    buttonFingerprint: config.buttonFingerprint || null,
    sourceUrl: typeof config.sourceUrl === 'string' ? config.sourceUrl : null,
    sourceHostname: typeof config.sourceHostname === 'string' ? config.sourceHostname : null,
    canonicalHostname:
      typeof config.canonicalHostname === 'string' ? config.canonicalHostname : null,
    health: config.health,
    // A staged self-healing candidate stays usable while the primary is missing
    // or broken. The script serializer adds it as the last fallback selector.
    ...(config.repair ? { repair: config.repair } : {})
  }
}
