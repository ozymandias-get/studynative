import type { AiPlatform, AiRegistry, InactivePlatforms } from '@shared-core/types'

import {
  ADDITIONAL_AI_CHAT_PLATFORMS,
  INACTIVE_AI_CHAT_PLATFORM_IDS
} from '../../../shared/constants/aiChatCatalog.js'
import { normalizeSubmitMode } from '../../../shared/selectorConfig.js'
import { APP_CONFIG } from '../../app/constants.js'
import aistudio from './platforms/aistudio.js'
import chatgpt from './platforms/chatgpt.js'
import claude from './platforms/claude.js'
import deepseek from './platforms/deepseek.js'
import gemini from './platforms/gemini.js'
import kimi from './platforms/kimi.js'
import m365 from './platforms/m365.js'
import notebooklm from './platforms/notebooklm.js'
import qwen from './platforms/qwen.js'

/**
 * AI Modül Yöneticisi (Registry)
 */

const { CHROME_USER_AGENT } = APP_CONFIG

const enhancePlatform = (platform: AiPlatform): AiPlatform => {
  return {
    ...platform,
    displayName: platform.meta?.displayName || platform.name,
    submitMode: normalizeSubmitMode(platform.meta?.submitMode) || 'mixed',
    domainRegex: platform.meta?.domainRegex,
    imageWaitTime: platform.meta?.imageWaitTime,
    appendPromptAfterPaste: platform.meta?.appendPromptAfterPaste !== false,
    input: platform.selectors?.input,
    button: platform.selectors?.button,
    waitFor: platform.selectors?.waitFor
  }
}

const platforms: AiRegistry = {
  chatgpt: enhancePlatform(chatgpt),
  gemini: enhancePlatform(gemini),
  aistudio: enhancePlatform(aistudio),
  notebooklm: enhancePlatform(notebooklm),
  deepseek: enhancePlatform(deepseek),
  qwen: enhancePlatform(qwen),
  claude: enhancePlatform(claude),
  kimi: enhancePlatform(kimi),
  m365: enhancePlatform(m365)
} as const

/**
 * Legacy read-only view of the originally inactive providers, derived from the
 * catalogue so metadata (url, partition, icon, color, domainRegex) has a single
 * source. The bare-apex URL preserves the legacy trust entry for `www` hosts.
 */
const inactivePlatforms: InactivePlatforms = Object.fromEntries(
  INACTIVE_AI_CHAT_PLATFORM_IDS.map((id) => {
    const platform = ADDITIONAL_AI_CHAT_PLATFORMS[id]
    return [
      id,
      {
        ...platform,
        url: platform.url.replace(/^https:\/\/www\./, 'https://')
      }
    ]
  })
)

const AI_REGISTRY: AiRegistry = {
  ...platforms,
  ...Object.fromEntries(
    Object.entries(ADDITIONAL_AI_CHAT_PLATFORMS).map(([id, platform]) => [
      id,
      enhancePlatform(platform)
    ])
  )
}

const DEFAULT_AI_ID = 'chatgpt'

export { AI_REGISTRY, CHROME_USER_AGENT, DEFAULT_AI_ID, inactivePlatforms as INACTIVE_PLATFORMS }
