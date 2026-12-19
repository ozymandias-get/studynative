import type { AiPlatform } from '@shared-core/types'

import { GOOGLE_AI_WEB_SESSION_PARTITION } from '../../../../shared/constants/googleAiWebApps.js'

const notebooklm: AiPlatform = {
  id: 'notebooklm',
  name: 'NotebookLM',
  url: 'https://notebook.google.com',
  partition: GOOGLE_AI_WEB_SESSION_PARTITION,
  icon: 'notebooklm',
  color: '#4285f4',
  selectors: {
    input:
      'textarea.query-box-input, textarea[aria-label="Query box"], textarea[aria-label="Sorgu kutusu"], textarea[placeholder*="Ask a question or" i], textarea[placeholder*="Soru sorun veya" i]',
    button:
      'form .submit-button button, .query-box .submit-button button, .query-box button[aria-label*="Send" i], .query-box button[aria-label*="Gönder" i]',
    waitFor: 'textarea.query-box-input, .query-box form, .query-box textarea'
  },
  meta: {
    displayName: 'NotebookLM',
    submitMode: 'mixed',
    domainRegex: '^https://notebook\\.google\\.com(/.*)?$'
  }
}

export default notebooklm
