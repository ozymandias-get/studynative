import {
  buildAttachmentCheckScript,
  buildClearComposerTagScript
} from '../../../../shared/constants/cdpScripts.js'
import { STALE_CONTENT_DETECTION_SCRIPT } from '../../../../shared/constants/staleContentScript.js'
import { isAllowedAiViewScript } from '../../../features/ai-view/aiViewScriptAllowlist.js'

import { describe, expect, it } from 'vitest'

describe('ai view script allowlist', () => {
  it('accepts the fixed stale-content probe only verbatim', () => {
    expect(isAllowedAiViewScript(STALE_CONTENT_DETECTION_SCRIPT)).toBe(true)
    expect(
      isAllowedAiViewScript(
        STALE_CONTENT_DETECTION_SCRIPT.replace(
          'return resolve(false);',
          'document.cookie; return resolve(false);'
        )
      )
    ).toBe(false)
  })

  it('accepts generated composer-cleanup scripts with safe token shapes', () => {
    const withoutNode = buildClearComposerTagScript('qz0123456789abcdef0123456789abcdef')
    const withNode = buildClearComposerTagScript(
      'qz0123456789abcdef0123456789abcdef',
      'qznode-abc12345'
    )

    expect(isAllowedAiViewScript(withoutNode)).toBe(true)
    expect(isAllowedAiViewScript(withNode)).toBe(true)
    expect(
      isAllowedAiViewScript(withNode.replace('return true;', 'document.cookie; return true;'))
    ).toBe(false)
    expect(
      isAllowedAiViewScript(buildClearComposerTagScript('bad token"; document.cookie; //'))
    ).toBe(false)
  })

  it('accepts generated attachment checks and rejects injected variants', () => {
    const valid = buildAttachmentCheckScript({
      stems: ['studynative-abc123def456'],
      blobOnlyCount: 0,
      unclassifiedCount: 1,
      composerNodeId: 'qznode-abc12345'
    })

    expect(isAllowedAiViewScript(valid)).toBe(true)
    expect(isAllowedAiViewScript(valid.replace('return false;', 'return true;'))).toBe(false)
    expect(
      isAllowedAiViewScript(
        valid.replace('if (!node) return false;', 'if (!node) return false; window.open("x");')
      )
    ).toBe(false)
  })
})
