import type {
  AiSelectorConfig,
  AutomationElementFingerprint,
  SelectorRepairCandidate
} from '@shared-core/types'

export function locatorPrimary(
  config: AiSelectorConfig | null | undefined,
  field: 'input' | 'button'
): string | null {
  const value = config?.[field]
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null
}

export type StagedCandidateOrigin = 'manual' | 'discovery'

export interface StagedCandidateConfidence {
  confidenceScore: number
  confidenceLevel: 'high' | 'medium' | 'low'
}

/**
 * A first-discovery/pick candidate starts with zero real successes. The
 * verifier/extension proved the element exists, not that a send used it.
 * `strategy` matches what the runtime reports for a staged selector, so the
 * first real use advances the same identity.
 */
export function buildStagedCandidate(params: {
  selector: string
  candidates: string[]
  fingerprint: AutomationElementFingerprint
  confidence: StagedCandidateConfidence
  now: number
  baseSelector: string | null
  origin: StagedCandidateOrigin
}): SelectorRepairCandidate {
  return {
    selector: params.selector,
    strategy: 'candidate',
    confidenceScore: params.confidence.confidenceScore,
    // Verification and strict discovery gates established the identity, but
    // promotion still needs three real successes. A lower-scored candidate
    // stays usable while staged and cannot auto-promote without review.
    confidenceLevel: params.confidence.confidenceLevel,
    firstSeenAt: params.now,
    lastSeenAt: params.now,
    successCount: 0,
    consecutiveSuccessCount: 0,
    origin: params.origin,
    candidates: params.candidates,
    baseSelector: params.baseSelector,
    sourceFingerprint: params.fingerprint
  }
}
