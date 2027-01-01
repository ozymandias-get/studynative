import {
  buildAttachmentCheckScript,
  buildClearComposerTagScript,
  buildComposerContinuityScript
} from '../../../../shared/constants/cdpScripts.js'
import { STALE_CONTENT_DETECTION_SCRIPT } from '../../../../shared/constants/staleContentScript.js'
import { extractAttachmentStems } from '../../../../shared/lib/attachmentNames.js'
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

  it('accepts generated continuity scripts only verbatim', () => {
    const script = buildComposerContinuityScript('qznode-abc12345')

    expect(isAllowedAiViewScript(script)).toBe(true)
    expect(
      isAllowedAiViewScript(script.replace('return Boolean(el && el.isConnected);', 'return true;'))
    ).toBe(false)
    expect(isAllowedAiViewScript(`${script};document.cookie`)).toBe(false)
    expect(isAllowedAiViewScript(buildComposerContinuityScript('bad"id-123'))).toBe(false)
  })

  it('enforces shared node-id length bounds across generated scripts', () => {
    const token = 'qztoken12345678'
    const node64 = 'a'.repeat(64)
    const node65 = 'a'.repeat(65)
    const node80 = 'a'.repeat(80)
    const node81 = 'a'.repeat(81)
    const attachment = {
      stems: ['studynative-abc123def456'],
      blobOnlyCount: 0,
      unclassifiedCount: 1
    }

    expect(isAllowedAiViewScript(buildComposerContinuityScript('a'.repeat(7)))).toBe(false)
    expect(isAllowedAiViewScript(buildComposerContinuityScript('a'.repeat(8)))).toBe(true)
    expect(isAllowedAiViewScript(buildComposerContinuityScript(node64))).toBe(true)
    expect(isAllowedAiViewScript(buildComposerContinuityScript(node65))).toBe(true)
    expect(isAllowedAiViewScript(buildComposerContinuityScript(node80))).toBe(true)
    expect(isAllowedAiViewScript(buildComposerContinuityScript(node81))).toBe(false)
    expect(isAllowedAiViewScript(buildClearComposerTagScript(token, node64))).toBe(true)
    expect(isAllowedAiViewScript(buildClearComposerTagScript(token, node80))).toBe(true)
    expect(isAllowedAiViewScript(buildClearComposerTagScript(token, node81))).toBe(false)
    expect(
      isAllowedAiViewScript(buildAttachmentCheckScript({ ...attachment, composerNodeId: node80 }))
    ).toBe(true)
    expect(
      isAllowedAiViewScript(buildAttachmentCheckScript({ ...attachment, composerNodeId: node81 }))
    ).toBe(false)
  })

  it('executes generated continuity scripts across open shadow roots and node-id bounds', () => {
    const nodeId = 'a'.repeat(80)
    const host = document.createElement('div')
    const shadow = host.attachShadow({ mode: 'open' })
    const target = document.createElement('div')
    target.setAttribute('data-studynative-cdp-node', nodeId)
    shadow.appendChild(target)
    document.body.appendChild(host)
    try {
      const run = new Function(`return ${buildComposerContinuityScript(nodeId)}`) as () => unknown
      expect(run()).toBe(true)
      const missing = new Function(
        `return ${buildComposerContinuityScript('b'.repeat(8))}`
      ) as () => unknown
      expect(missing()).toBe(false)
    } finally {
      host.remove()
    }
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
        valid.replace(
          'if (!resolvedNode) return false;',
          'if (!resolvedNode) return false; window.open("x");'
        )
      )
    ).toBe(false)
  })

  it('builds attachment checks from a fixed helper literal, not runtime function source', () => {
    const params = {
      stems: ['studynative-abc123def456'],
      blobOnlyCount: 0,
      unclassifiedCount: 1,
      composerNodeId: 'qznode-abc12345'
    }
    const expected = buildAttachmentCheckScript(params)
    const originalToString = extractAttachmentStems.toString

    // The renderer and main-process builds format the same helper differently.
    // Rebuilding the script from the transpiled function source would make the
    // allowlist reject a script the renderer legitimately generated.
    extractAttachmentStems.toString = () =>
      'function extractAttachmentStems(value) {\n        return [];\n}'
    try {
      expect(buildAttachmentCheckScript(params)).toBe(expected)
    } finally {
      extractAttachmentStems.toString = originalToString
    }
    expect(isAllowedAiViewScript(expected)).toBe(true)
  })
})
