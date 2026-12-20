import type { AutomationConfig } from '@shared-core/types'

import { registerTrustedAiViewScript } from '../../../ai-view/aiViewScriptAllowlist.js'
import { serializeAutomationConfig } from '../../scripts/config.js'
import { createScriptPreamble } from '../preamble.js'

const generateValidateSelectorsScript = (config: AutomationConfig): string => {
  const serialized = serializeAutomationConfig(config)
  const isEnterOnly = serialized.submitMode === 'enter_key'
  const buttonCheck = isEnterOnly
    ? `const buttonResult = { element: null };
            const isButtonFound = true;`
    : `const buttonResult = await waitForElement(config.button, 'button', diagnostics.button, config, 2000, false);
            const isButtonFound = Boolean(buttonResult.element);`

  return registerTrustedAiViewScript(`
    ${createScriptPreamble('validate', serialized, true)}
        try {
            const inputResult = await waitForElement(config.input, 'input', diagnostics.input, config, 2000, false);
            ${buttonCheck}
            const isInputFound = Boolean(inputResult.element);
            const error = !isInputFound
                ? resolveLookupError(config.input, 'input_not_found', config.health)
                : (!isButtonFound ? resolveLookupError(config.button, 'button_not_found', config.health) : null);

            return {
                success: isInputFound && isButtonFound,
                action: 'validate',
                mode: config.submitMode,
                diagnostics: finalizeDiagnostics(diagnostics, scriptStartedAt, error),
                ...(error ? { error } : {})
            };
        } catch (error) {
            return {
                success: false,
                error: error instanceof Error ? error.message : 'validate_failed',
                diagnostics: finalizeDiagnostics(
                    diagnostics,
                    scriptStartedAt,
                    error instanceof Error ? error.message : 'validate_failed'
                )
            };
        }
    })();
    `)
}

export { generateValidateSelectorsScript }
