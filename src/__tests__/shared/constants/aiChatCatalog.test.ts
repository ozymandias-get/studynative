import { ADDITIONAL_AI_CHAT_PLATFORMS } from '@shared-core/constants/aiChatCatalog'
import { describe, expect, it } from 'vitest'

describe('AI chat catalogue integration', () => {
  it('configures valid partitions on catalogue platforms', () => {
    for (const platform of Object.values(ADDITIONAL_AI_CHAT_PLATFORMS)) {
      expect(new URL(platform.url).protocol).toBe('https:')
      expect(platform.partition).toMatch(/^persist:ai_|^persist:gemini_web_profile/)
    }
  })

  it('keeps every additional service opt-in by default', () => {
    for (const platform of Object.values(ADDITIONAL_AI_CHAT_PLATFORMS)) {
      expect(platform.defaultEnabled).toBe(false)
    }
  })

  it.each([
    [
      'copilot',
      'https://copilot.microsoft.com',
      'persist:ai_copilot',
      '#0ea5e9',
      '^https://copilot\\.microsoft\\.com(/conversation)?/?$'
    ],
    [
      'grok',
      'https://grok.com',
      'persist:ai_grok',
      '#6366f1',
      '^https://(www\\.)?grok\\.com(/chat(/[a-zA-Z0-9-]+)?)?/?$'
    ],
    [
      'huggingchat',
      'https://huggingface.co/chat/',
      'persist:ai_huggingchat',
      '#ffd21e',
      '^https://huggingface\\.co/chat(/conversation/[a-zA-Z0-9-]+)?/?$'
    ],
    [
      'manus',
      'https://manus.im',
      'persist:ai_manus',
      '#d97706',
      '^https://(www\\.)?manus\\.im(/chat(/[a-zA-Z0-9-]+)?)?/?$'
    ],
    [
      'mistral',
      'https://chat.mistral.ai',
      'persist:ai_mistral',
      '#ff7000',
      '^https://chat\\.mistral\\.ai(/chat(/[a-zA-Z0-9-]+)?)?/?$'
    ],
    [
      'perplexity',
      'https://www.perplexity.ai',
      'persist:ai_perplexity',
      '#1fb8cd',
      '^https://(www\\.)?perplexity\\.ai(/search(/[a-zA-Z0-9-]+)?)?/?$'
    ]
  ])(
    'keeps legacy metadata, partition, url and brand color for %s',
    (id, url, partition, color, domainRegex) => {
      const platform = ADDITIONAL_AI_CHAT_PLATFORMS[id]
      expect(platform.url).toBe(url)
      expect(platform.partition).toBe(partition)
      expect(platform.color).toBe(color)
      expect(platform.meta?.domainRegex).toBe(domainRegex)
    }
  )
})
