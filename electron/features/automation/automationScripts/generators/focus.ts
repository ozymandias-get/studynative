import type { AutomationConfig } from '@shared-core/types'

import { CDP_COMPOSER_TAG_ATTRIBUTE } from '../../../../../shared/constants/composerSelectors.js'
import { registerTrustedAiViewScript } from '../../../ai-view/aiViewScriptAllowlist.js'
import { serializeAutomationConfig } from '../../scripts/config.js'
import { createScriptPreamble } from '../preamble.js'

/**
 * Odak betiği, çözdüğü composer öğesini aynı betik içinde kimlik etiketiyle
 * işaretler. Kimlik renderer'da üretilir ve buraya taşınır; ayrı bir
 * `activeElement` okuması yapılmaz, böylece hedef tahmini yarışı oluşmaz.
 * Geçersiz biçimdeki token yok sayılır (etiket konmaz, alan `null` döner).
 */
const COMPOSER_TOKEN_PATTERN = /^[a-zA-Z0-9-]{8,64}$/

const generateFocusScript = (config: AutomationConfig, composerToken?: string): string => {
  const serialized = serializeAutomationConfig(config)
  const tokenLiteral =
    typeof composerToken === 'string' && COMPOSER_TOKEN_PATTERN.test(composerToken)
      ? JSON.stringify(composerToken)
      : 'null'

  return registerTrustedAiViewScript(`
    ${createScriptPreamble('focus', serialized)}
        try {
            const result = await waitForElement(config.input, 'input', diagnostics.input, config, 10000, false);
            const element = result.element;
            if (!element) {
                const error = resolveLookupError(config.input, 'input_not_found', config.health);
                return {
                    success: false,
                    error,
                    diagnostics: finalizeDiagnostics(diagnostics, scriptStartedAt, error)
                };
            }

            element.focus();

            const composerToken = ${tokenLiteral};
            let composerNodeId = null;
            if (composerToken) {
                const removeComposerTagDeep = (root) => {
                    try {
                        root.querySelectorAll('[${CDP_COMPOSER_TAG_ATTRIBUTE}]').forEach((node) => {
                            node.removeAttribute('${CDP_COMPOSER_TAG_ATTRIBUTE}');
                        });
                    } catch (_) {}
                    try {
                        root.querySelectorAll('*').forEach((node) => {
                            if (node.shadowRoot) removeComposerTagDeep(node.shadowRoot);
                        });
                    } catch (_) {}
                    try {
                        root.querySelectorAll('iframe, frame').forEach((frame) => {
                            let doc = null;
                            try { doc = frame.contentDocument; } catch (_) {}
                            if (doc) removeComposerTagDeep(doc);
                        });
                    } catch (_) {}
                };
                removeComposerTagDeep(document);
                element.setAttribute('${CDP_COMPOSER_TAG_ATTRIBUTE}', composerToken);
                // Kalıcı düğüm kimliği: aynı öğede yeniden odaklamada aynı kalır;
                // pipeline refocus'un farklı bir composer'a geçip geçmediğini
                // bununla kanıtlar (token özniteliği her odaklamada değişir).
                composerNodeId = element.getAttribute('data-studynative-cdp-node');
                if (!composerNodeId) {
                    let nodeSuffix = null;
                    if (typeof crypto !== 'undefined') {
                        if (typeof crypto.randomUUID === 'function') {
                            nodeSuffix = crypto.randomUUID();
                        } else if (typeof crypto.getRandomValues === 'function') {
                            const bytes = new Uint8Array(16);
                            crypto.getRandomValues(bytes);
                            nodeSuffix = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
                        }
                    }
                    if (!nodeSuffix) {
                        nodeSuffix = Date.now().toString(36) + '-' + String(performance.now()).replace('.', '');
                    }
                    composerNodeId = 'qznode-' + nodeSuffix;
                    element.setAttribute('data-studynative-cdp-node', composerNodeId);
                }
            }

            return {
                success: true,
                composerToken: composerToken,
                composerNodeId: composerNodeId,
                diagnostics: finalizeDiagnostics(diagnostics, scriptStartedAt)
            };
        } catch (error) {
            return {
                success: false,
                error: error instanceof Error ? error.message : 'focus_failed',
                diagnostics: finalizeDiagnostics(
                    diagnostics,
                    scriptStartedAt,
                    error instanceof Error ? error.message : 'focus_failed'
                )
            };
        }
    })();
    `)
}

export { generateFocusScript }
