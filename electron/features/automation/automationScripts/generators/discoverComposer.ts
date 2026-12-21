/**
 * Automatic composer discovery inside the page that renders it.
 *
 * Reads the DOM once and returns the semantic + pair verdict without writing to
 * the page. Automatic discovery uses this read-only scan exclusively.
 *
 * Hard rules encoded here (and asserted in the tests):
 *   - never submit, never press Enter, never click the send control;
 *   - never clear a draft, never overwrite an external edit, never steal focus;
 *   - stop on navigation, abort, detachment or any user interaction;
 *   - never observe outside the composer region.
 */
import type { AutomationConfig } from '@shared-core/types'

import { registerTrustedAiViewScript } from '../../../ai-view/aiViewScriptAllowlist.js'
import { buildInjectedDiscoveryHelpers } from '../../lib/injectedPickerDom.js'
import { serializeAutomationConfig } from '../../scripts/config.js'
import { createScriptPreamble } from '../preamble.js'

export function generateDiscoverComposerScript(): string {
  const config: AutomationConfig = {
    version: 2,
    submitMode: 'mixed',
    input: null,
    inputCandidates: null,
    inputFingerprint: null,
    button: null,
    buttonCandidates: null,
    buttonFingerprint: null
  }
  const serialized = serializeAutomationConfig(config)
  const discoveryHelpers = buildInjectedDiscoveryHelpers()

  return registerTrustedAiViewScript(`
    ${createScriptPreamble('validate', serialized, true)}
        try {
            ${discoveryHelpers}
            const discovered = discoveryDiscoverComposerPair();
            const result = discovered.result;
            result.stage = result.button ? 'pair' : 'semantic';
            result.href = String(location.href || '');
            return result;
        } catch (error) {
            return {
                stage: 'static',
                href: String(location.href || ''),
                cancelled: false,
                input: null,
                button: null,
                inputEvidence: null,
                buttonEvidence: null,
                pairEvidence: null,
                differential: null,
                behavioral: null,
                error: error instanceof Error ? error.message : 'discovery_failed'
            };
        }
    })();
    `)
}
