/**
 * Self-healing orchestrator: the single entry point both send pipelines use to
 * feed the repair loop.
 *
 * Responsibilities, in order:
 *
 *   1. **Aggregate** one logical user send into at most one observation per
 *      locator (see `logicalSendEvidence.ts`). Cheap and synchronous, so the
 *      healthy path — where nothing drifted — costs nothing and never queues.
 *   2. **Serialize** per hostname (see `repairQueue.ts`) so two sends finishing
 *      close together cannot both read the same counter and lose an update.
 *   3. **Re-read the latest persisted config** inside the queue, immediately
 *      before evaluating. The `aiConfig` snapshot handed over by the pipeline
 *      was resolved at the *start* of the send and is stale by the time the
 *      repair runs; without the re-read, serialization alone would merely
 *      serialize two writes of the same wrong value.
 *   4. **Evaluate + persist** through the existing config domain.
 *
 * Fire-and-forget by design: the caller's `void` means a user never waits on a
 * repair, and this function never rejects, so a background failure can never
 * turn a successful send into an error.
 */
import { canonicalizeHostname } from '@shared-core/selectorConfig'
import type {
  AiPlatform,
  AiSelectorConfig,
  AutomationExecutionDiagnostics
} from '@shared-core/types'

import { getElectronApi } from '@shared/lib/electronApi'
import { Logger } from '@shared/lib/logger'

import type { QueryClient } from '@tanstack/react-query'

import type { AiSendDiagnostics } from '../../model/types'
import type { ConfigCache } from '../aiSenderSupport'
import { applySelectorRepair, SELECTOR_REPAIR_LOG_PREFIX } from './applySelectorRepair'
import { evaluateSelectorRepairEvidence } from './evaluateRepairEvidence'
import { aggregateLogicalSendEvidence } from './logicalSendEvidence'
import { enqueueSelectorRepair } from './repairQueue'

interface ReportSelectorRepairParams {
  /** Config snapshot resolved at the *start* of the send; only a fallback. */
  aiConfig: AiPlatform | AiSelectorConfig
  currentUrl: string
  diagnostics: AiSendDiagnostics
  queryClient: QueryClient
  configCache: ConfigCache
}

function extractRawHostname(currentUrl: string): string | null {
  try {
    return new URL(currentUrl).hostname.toLowerCase()
  } catch {
    return null
  }
}

/** Narrows the API's config-or-map union to a single selector config. */
function asSingleSelectorConfig(
  value: AiPlatform | AiSelectorConfig | Record<string, AiSelectorConfig> | null
): AiSelectorConfig | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  // An `AiPlatform` nests its locators under `selectors`; unwrap that form
  // before deciding whether this is a single config or a hostname map.
  const nestedSelectors = record.selectors
  if (nestedSelectors && typeof nestedSelectors === 'object' && !Array.isArray(nestedSelectors)) {
    const selectorRecord = nestedSelectors as Record<string, unknown>
    const selectorKeys = ['input', 'button', 'waitFor']
    const isPlatformSelectorBag =
      selectorKeys.some((key) => key in selectorRecord) || Object.keys(selectorRecord).length === 0
    if (isPlatformSelectorBag) {
      return {
        ...(record as AiSelectorConfig),
        ...(selectorRecord as AiSelectorConfig)
      }
    }
  }
  // A map has hostnames as keys; a single config carries config fields. Checking
  // only `input`/`button` discarded the shape automatic discovery writes — a
  // staged `repair` candidate and no primary locator yet — so the repair loop
  // fell back to the stale send-time snapshot and rewrote the counter from 1.
  const isSingleConfig =
    'input' in record ||
    'button' in record ||
    'version' in record ||
    'health' in record ||
    'repair' in record ||
    'submitMode' in record
  return isSingleConfig ? (record as AiSelectorConfig) : null
}

/**
 * True when the persisted locator for `kind` no longer matches the send-time
 * snapshot (primary selector, candidates, or fingerprint changed).
 *
 * Compared per locator so an `input` re-pick does not discard valid `button`
 * evidence, and so a re-pick that keeps the same primary CSS string still
 * invalidates stale evidence when its fingerprint or candidates changed.
 * An unavailable send-time snapshot fails open (previous behavior).
 */
function isStableDeepEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true
  if (typeof left !== 'object' || left === null || typeof right !== 'object' || right === null) {
    return false
  }
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false
    return left.every((item, index) => isStableDeepEqual(item, right[index]))
  }
  const leftRecord = left as Record<string, unknown>
  const rightRecord = right as Record<string, unknown>
  const leftKeys = Object.keys(leftRecord)
    .filter((key) => leftRecord[key] !== undefined)
    .sort()
  const rightKeys = Object.keys(rightRecord)
    .filter((key) => rightRecord[key] !== undefined)
    .sort()
  if (leftKeys.length !== rightKeys.length) return false
  return leftKeys.every(
    (key, index) => key === rightKeys[index] && isStableDeepEqual(leftRecord[key], rightRecord[key])
  )
}

function hasFieldLocatorMoved(
  sendTime: AiSelectorConfig | null,
  latest: AiSelectorConfig,
  kind: 'input' | 'button'
): boolean {
  // Without a usable send-time snapshot the compare-and-swap cannot prove the
  // locator is unchanged; fail closed so stale evidence cannot overwrite the
  // latest persisted selection.
  if (!sendTime) return true
  const candidatesKey = kind === 'input' ? 'inputCandidates' : 'buttonCandidates'
  const fpKey = kind === 'input' ? 'inputFingerprint' : 'buttonFingerprint'
  // Built-in platforms inherit their default locators from the registry. A
  // persisted override that never touched this locator carries no keys for it
  // (`preserveAbsentLocators`), while the send-time snapshot includes the
  // defaults. Treat that absent group as unchanged instead of a re-pick.
  const hasPersistedField =
    latest[kind] !== undefined || latest[candidatesKey] !== undefined || latest[fpKey] !== undefined
  if (!hasPersistedField) return false
  // An inherited locator is `null` on the send-time snapshot (the registry
  // materialises `selectors.input: null`) and absent on the persisted config
  // (`preserveAbsentLocators`). Those describe the same state; comparing them
  // raw made every auto-discovered config look like it had been re-picked.
  if ((sendTime[kind] ?? null) !== (latest[kind] ?? null)) return true
  if (!isStableDeepEqual(sendTime[candidatesKey] ?? null, latest[candidatesKey] ?? null)) {
    return true
  }
  return !isStableDeepEqual(sendTime[fpKey] ?? null, latest[fpKey] ?? null)
}

/**
 * Reads the current persisted config for a hostname straight from the main
 * process, bypassing React Query and the renderer's `ConfigCache` so a queued
 * repair can never observe its own previous write as stale.
 *
 * @returns the latest config, or `null` when it cannot be read.
 */
async function readLatestSelectorConfig(hostname: string): Promise<AiSelectorConfig | null> {
  try {
    const api = getElectronApi()
    if (!api) return null
    return asSingleSelectorConfig(await api.getAiConfig(hostname))
  } catch (err) {
    Logger.warn(`${SELECTOR_REPAIR_LOG_PREFIX} could not re-read ${hostname}`, err)
    return null
  }
}

async function processRepair(params: {
  hostname: string
  evidence: AutomationExecutionDiagnostics
  aiConfig: AiPlatform | AiSelectorConfig
  queryClient: QueryClient
  configCache: ConfigCache
}): Promise<boolean> {
  const { hostname, evidence, aiConfig, queryClient, configCache } = params

  // Read *inside* the queue: the previous task has already persisted, so this
  // sees its own result and the streak advances instead of oscillating.
  const latest = await readLatestSelectorConfig(hostname)
  const sendTime = asSingleSelectorConfig(aiConfig)
  const baseConfig = latest ?? sendTime ?? (aiConfig as AiSelectorConfig)
  // Update the exact key that already exists in the store (for example
  // `chat.deepseek.com`) instead of writing a canonical alias that the exact
  // record would shadow on the next read.
  const storageHostname =
    (typeof latest?.sourceHostname === 'string' && latest.sourceHostname.trim().toLowerCase()) ||
    canonicalizeHostname(hostname) ||
    hostname
  const hasInputMoved = latest !== null && hasFieldLocatorMoved(sendTime, latest, 'input')
  const hasButtonMoved = latest !== null && hasFieldLocatorMoved(sendTime, latest, 'button')

  // Compare-and-swap per locator: if both moved, drop all stale evidence; if
  // only one moved, keep evaluating the untouched locator.
  if (hasInputMoved && hasButtonMoved) {
    Logger.info(
      `${SELECTOR_REPAIR_LOG_PREFIX} ${hostname} dropping stale evidence (locators changed since capture)`
    )
    return false
  }

  const scopedDiagnostics: AutomationExecutionDiagnostics =
    hasInputMoved || hasButtonMoved
      ? {
          ...evidence,
          ...(hasInputMoved ? { input: undefined } : {}),
          ...(hasButtonMoved ? { button: undefined } : {})
        }
      : evidence

  const evaluation = evaluateSelectorRepairEvidence({
    config: baseConfig,
    diagnostics: scopedDiagnostics
  })
  if (!evaluation?.shouldPersist) return false

  const hasPersisted = await applySelectorRepair({
    hostname: storageHostname,
    patch: evaluation.patch,
    queryClient,
    configCache
  })
  if (!hasPersisted) return false

  Logger.info(
    `${SELECTOR_REPAIR_LOG_PREFIX} ${hostname} promoted=${evaluation.promoted} ` +
      `input=${evaluation.reasons.input} button=${evaluation.reasons.button}`
  )
  return true
}

/**
 * Queues one logical send's repair evidence for evaluation.
 *
 * @returns true when this send produced and persisted a repair transition.
 */
export function reportSelectorRepair(params: ReportSelectorRepairParams): Promise<boolean> {
  const { aiConfig, currentUrl, diagnostics, queryClient, configCache } = params

  try {
    const hostname = extractRawHostname(currentUrl)
    if (!hostname) return Promise.resolve(false)
    const queueHostname = canonicalizeHostname(hostname) || hostname

    // Synchronous and cheap: a send that used no recovered locator never
    // touches the queue or the disk.
    const evidence = aggregateLogicalSendEvidence(diagnostics)
    if (!evidence) return Promise.resolve(false)

    return enqueueSelectorRepair(queueHostname, () =>
      processRepair({ hostname, evidence, aiConfig, queryClient, configCache })
    ).catch((err: unknown) => {
      // Failure isolation: log and return. The queue tail is never rejected, so
      // the next send for this host still runs.
      Logger.error(`${SELECTOR_REPAIR_LOG_PREFIX} repair failed for ${hostname}`, err)
      return false
    })
  } catch (err) {
    Logger.error(`${SELECTOR_REPAIR_LOG_PREFIX} evaluation failed`, err)
    return Promise.resolve(false)
  }
}
