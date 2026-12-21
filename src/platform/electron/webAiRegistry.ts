import {
  ADDITIONAL_AI_CHAT_PLATFORMS,
  BUILTIN_AI_PLATFORMS
} from '@shared-core/constants/aiChatCatalog'
import type { AiPlatform } from '@shared-core/types'

function toWebPlatform(platform: AiPlatform): AiPlatform {
  return {
    id: platform.id,
    name: platform.name,
    displayName: platform.meta?.displayName ?? platform.name,
    url: platform.url,
    ...(platform.icon ? { icon: platform.icon } : {}),
    color: platform.color,
    submitMode: platform.meta?.submitMode ?? 'mixed'
  }
}

const BUILTIN_WEB_AI_PLATFORMS: Record<string, AiPlatform> = Object.fromEntries(
  Object.entries(BUILTIN_AI_PLATFORMS).map(([id, platform]) => [id, toWebPlatform(platform)])
)

export const WEB_AI_REGISTRY: Record<string, AiPlatform> = {
  ...BUILTIN_WEB_AI_PLATFORMS,
  ...ADDITIONAL_AI_CHAT_PLATFORMS
}
