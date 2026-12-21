import type { AutomationConfig } from '@shared-core/types'

import { normalizeSubmitMode } from '../../../../shared/selectorConfig.js'

interface ScriptLookupConfig {
  selectors: string[]
  /** Identity of the saved primary/candidate lookup, never the staged one. */
  fingerprint: AutomationConfig['inputFingerprint']
  /** The saved primary, or null when only candidates/staged selectors exist. */
  primary?: string | null
  /** Saved primary/candidate selectors, so a staged alias cannot be confused with them. */
  primarySelectors?: string[]
  /** The first staged repair selector: resolving it is a recovery. */
  repairSelector?: string | null
  /** Every staged selector, including bounded alternatives. */
  repairSelectors?: string[]
  /** Identity belonging to the staged selectors, separate from the primary. */
  repairFingerprint?: AutomationConfig['inputFingerprint']
  /** A manual Chrome pick may be preferred over a healthy primary. */
  repairManual?: boolean
}

export interface SerializedAutomationConfig {
  input: ScriptLookupConfig
  button: ScriptLookupConfig
  waitFor: ScriptLookupConfig
  submitMode: string
  health: AutomationConfig['health'] | null
  version: number
}

/**
 * Serializes and normalizes the automation configuration before it is embedded into a script.
 *
 * Goals:
 * - Ensure selector lists are trimmed/deduplicated and include fallbacks (candidates).
 * - Ensure submitMode is normalized to the supported set.
 * - Keep the embedded JSON stable for caching and diagnostics.
 */
function uniqueSelectors(values: Array<string | null | undefined>) {
  const selectors: string[] = []

  for (const v of values) {
    if (typeof v !== 'string') continue
    const normalized = v.trim()
    if (!normalized || selectors.includes(normalized)) continue
    selectors.push(normalized)
  }

  return selectors
}

type LookupRepairCandidate = NonNullable<AutomationConfig['repair']>['input']

function buildTargetLookupConfig(
  primary: string | null | undefined,
  candidates: string[] | null | undefined,
  fingerprint: AutomationConfig['inputFingerprint'] | null | undefined,
  repairCandidate: LookupRepairCandidate | null | undefined
): ScriptLookupConfig {
  const repairSelector =
    typeof repairCandidate?.selector === 'string' ? repairCandidate.selector : null
  const primarySelectors = uniqueSelectors([
    primary,
    ...(Array.isArray(candidates) ? candidates : [])
  ])
  const repairSelectors = uniqueSelectors([
    repairSelector,
    ...(Array.isArray(repairCandidate?.candidates) ? repairCandidate.candidates : [])
  ])
  return {
    selectors: uniqueSelectors([...primarySelectors, ...repairSelectors]),
    fingerprint: fingerprint || null,
    primary: primary ?? null,
    primarySelectors,
    repairSelector,
    repairSelectors,
    repairFingerprint: repairCandidate?.sourceFingerprint ?? null,
    repairManual: repairCandidate?.origin === 'manual'
  }
}

export function serializeAutomationConfig(config: AutomationConfig): SerializedAutomationConfig {
  // A staged repair candidate is a fallback locator the runtime may resolve when
  // the primary is missing or no longer matches. It stays behind the saved
  // primary and its candidates; promotion is still decided by real successes.
  const inputLookup = buildTargetLookupConfig(
    config.input,
    config.inputCandidates,
    config.inputFingerprint,
    config.repair?.input
  )
  const buttonLookup = buildTargetLookupConfig(
    config.button,
    config.buttonCandidates,
    config.buttonFingerprint,
    config.repair?.button
  )
  return {
    input: inputLookup,
    button: buttonLookup,
    waitFor: {
      selectors: uniqueSelectors([
        config.waitFor,
        config.input,
        ...(Array.isArray(config.inputCandidates) ? config.inputCandidates : []),
        inputLookup.repairSelector
      ]),
      fingerprint: config.inputFingerprint || null
    },
    submitMode: normalizeSubmitMode(config.submitMode) || 'mixed',
    health: config.health || null,
    version:
      typeof config.version === 'number' && Number.isInteger(config.version) && config.version > 0
        ? config.version
        : 1
  }
}
