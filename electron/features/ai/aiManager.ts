import type { AiPlatform, AiRegistry } from '@shared-core/types'

import {
  ADDITIONAL_AI_CHAT_PLATFORMS,
  BUILTIN_AI_PLATFORMS
} from '../../../shared/constants/aiChatCatalog.js'
import { normalizeSubmitMode } from '../../../shared/selectorConfig.js'
import { APP_CONFIG } from '../../app/constants.js'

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

const platforms: AiRegistry = Object.fromEntries(
  Object.entries(BUILTIN_AI_PLATFORMS).map(([id, platform]) => [id, enhancePlatform(platform)])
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

export { AI_REGISTRY, CHROME_USER_AGENT, DEFAULT_AI_ID }
