import {
  buildAttachmentCheckScript,
  isAllowedAttachmentCheckScript
} from '@shared-core/constants/cdpScripts'

import { afterEach, describe, expect, it } from 'vitest'

const COMPOSER_NODE = 'qznode-abc12345'
const STEM = 'studynative-abc123def456'

function runScript(script: string): unknown {
  return new Function(`return ${script}`)()
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('buildAttachmentCheckScript', () => {
  it('finds the composer and its attachment inside an open shadow root', () => {
    document.body.innerHTML = '<div id="host"></div>'
    const host = document.getElementById('host') as HTMLElement
    const shadow = host.attachShadow({ mode: 'open' })
    shadow.innerHTML = `
      <form>
        <div data-studynative-cdp-node="${COMPOSER_NODE}" contenteditable="true"></div>
        <div class="composer-attachment-surface" aria-label="${STEM}.webp"></div>
      </form>
    `
    const script = buildAttachmentCheckScript({
      stems: [STEM],
      blobOnlyCount: 0,
      unclassifiedCount: 0,
      composerNodeId: COMPOSER_NODE
    })

    expect(isAllowedAttachmentCheckScript(script)).toBe(true)
    expect(runScript(script)).toBe(true)
  })

  it('matches a copy suffix separated by whitespace from the transfer stem', () => {
    document.body.innerHTML = `
      <form>
        <div data-studynative-cdp-node="${COMPOSER_NODE}" contenteditable="true"></div>
        <div class="composer-attachment-surface" aria-label="${STEM} (1).webp"></div>
      </form>
    `
    const script = buildAttachmentCheckScript({
      stems: [STEM],
      blobOnlyCount: 0,
      unclassifiedCount: 0,
      composerNodeId: COMPOSER_NODE
    })

    expect(runScript(script)).toBe(true)
  })
})
