import type { AiPlatform, CustomAiResult } from '@shared-core/types'

import crypto from 'crypto'
import { app, session as electronSession } from 'electron'
import fs from 'fs'
import path from 'path'

import { isAllowedAiOriginUrl } from '../../../shared/aiOriginPolicy.js'
import { failure, success } from '../../../shared/lib/typedIpc.js'
import { APP_CONFIG } from '../../app/constants.js'
import {
  registerCustomPlatformOrigin,
  unregisterCustomPlatformOrigin
} from '../../app/window/permissionPolicy.js'
import { setupAiSession } from '../../app/window/sessions.js'
import { hasTrustedIpcSender } from '../../core/ipcSecurity.js'
import { beginPartitionCleanup } from '../../core/livePartitionRegistry.js'
import { Logger } from '../../core/logger.js'
import { registerIpcHandler } from '../../core/typedIpcMain.js'
import {
  beginPlatformDeletion,
  destroyAiViewsForPlatform,
  endPlatformDeletion
} from '../ai-view/aiWebContentsViewManager.js'
import { getSiteSessionConfig } from '../web-session/siteSessionConfig.js'
import { AI_REGISTRY, CHROME_USER_AGENT, DEFAULT_AI_ID, INACTIVE_PLATFORMS } from './aiManager.js'
import { filterLegacySitePlatforms, getCustomPlatformStore } from './customPlatformStore.js'

type AddCustomAiInput = { name: string; url: string }
const MAX_CUSTOM_AI_NAME = 80
const MAX_CUSTOM_AI_URL = 2048

/**
 * UUID v4 regex — matches only the standard format: custom_<UUID>
 * This implicitly rejects any path traversal characters (.., /, \)
 * and any other non-conforming values.
 */
const CUSTOM_AI_ID_REGEX =
  /^custom_[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i

const UNSAFE_NAME_CHARACTERS_REGEX =
  /[\u0000-\u001F\u007F-\u009F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g

const normalizeCustomAiName = (name: unknown): string | null => {
  if (typeof name !== 'string') return null
  const normalized = name.replaceAll(UNSAFE_NAME_CHARACTERS_REGEX, '').trim()
  if (!normalized || normalized.length > MAX_CUSTOM_AI_NAME) return null
  return normalized
}

export function normalizeCustomAiUrl(url: unknown): string | null {
  if (typeof url !== 'string') return null

  let normalized = url.trim()
  if (!normalized || normalized.length > MAX_CUSTOM_AI_URL) return null
  if (!/^https?:\/\//i.test(normalized)) {
    normalized = `https://${normalized}`
  }

  try {
    const parsed = new URL(normalized)
    if (!parsed.hostname || parsed.username || parsed.password) return null
    if (!isAllowedAiOriginUrl(parsed)) return null
    return parsed.toString()
  } catch {
    return null
  }
}

let isHandlersRegistered = false

/**
 * Forgets the Chrome session state of a platform the user deleted.
 *
 * A platform that is no longer in the catalogue must not stay switched on in
 * the session-import state, or the extension would keep pushing a site the app
 * cannot show.
 *
 * A failed write throws: the caller must not delete the platform entry and
 * report success while the switch that names it is still on disk.
 */
async function forgetDeletedPlatformSession(platformId: string): Promise<void> {
  try {
    await getSiteSessionConfig().forget(platformId)
  } catch (error) {
    Logger.warn('[AI] The session state of the deleted platform could not be removed:', error)
    throw new Error('The session state of the deleted platform could not be removed.', {
      cause: error
    })
  }
}

/**
 * Clears every store of a custom platform's dedicated partition.
 *
 * The partition belongs to one custom platform only, so a partition-wide wipe
 * is safe here: unlike the shared Google partition, no other site can lose its
 * session. Cookies, origin storage, service workers and the HTTP cache go
 * through the existing Electron session API; the auth cache and both flushes
 * are needed as well, or a restart can load the removed session back from disk.
 *
 * A failed wipe returns false so the caller keeps the platform record and the
 * user can retry instead of being told the platform was removed while its
 * credentials survive.
 */
async function wipeCustomPlatformSession(partition: string): Promise<boolean> {
  const targetSession = electronSession.fromPartition(partition)
  let hasFailed = false

  try {
    await targetSession.clearCache()
  } catch (error) {
    hasFailed = true
    Logger.warn('[AI] The cache of the deleted platform could not be cleared:', error)
  }

  try {
    await targetSession.clearStorageData({
      storages: [...APP_CONFIG.CLEANUP.PARTITION_STORAGE_TYPES]
    })
  } catch (error) {
    hasFailed = true
    Logger.warn('[AI] The storage of the deleted platform could not be cleared:', error)
  }

  try {
    await targetSession.clearAuthCache()
  } catch (error) {
    hasFailed = true
    Logger.warn('[AI] The auth cache of the deleted platform could not be cleared:', error)
  }

  try {
    await targetSession.flushStorageData()
  } catch (error) {
    hasFailed = true
    Logger.warn('[AI] The storage of the deleted platform could not be flushed:', error)
  }

  try {
    await targetSession.cookies.flushStore()
  } catch (error) {
    hasFailed = true
    Logger.warn('[AI] The cookie store of the deleted platform could not be flushed:', error)
  }

  return !hasFailed
}

export function registerAiRegistryHandlers() {
  const { IPC_CHANNELS } = APP_CONFIG
  const manager = getCustomPlatformStore()

  // Guard: ipcMain will throw ERR_IPC_CHANNEL_ALREADY_REGISTERED if
  // registerGeneralHandlers() is ever called twice.
  if (isHandlersRegistered) return
  isHandlersRegistered = true

  registerIpcHandler(
    IPC_CHANNELS.ADD_CUSTOM_AI,
    async (_event, platformData: AddCustomAiInput) => {
      try {
        const name = normalizeCustomAiName(platformData?.name)
        const normalizedUrl = normalizeCustomAiUrl(platformData?.url)
        if (!name || !normalizedUrl) {
          return success({
            ok: false,
            error: { code: 'invalid_input', message: 'Invalid custom AI input' }
          } satisfies CustomAiResult)
        }

        const id = `custom_${crypto.randomUUID()}`

        let newPlatform: AiPlatform = {
          id,
          name,
          displayName: name,
          url: normalizedUrl,
          icon: 'globe',
          selectors: { input: null, button: null, waitFor: null },
          isCustom: true,
          partition: `persist:ai_custom_${id}`,
          color: undefined as string | undefined
        }

        const customHostname = new URL(normalizedUrl).hostname.toLowerCase()
        for (const p of Object.values(INACTIVE_PLATFORMS)) {
          if (!p.url) continue
          try {
            const platformHostname = new URL(p.url).hostname.toLowerCase()
            const isMatch =
              customHostname === platformHostname || customHostname.endsWith('.' + platformHostname)
            if (isMatch) {
              newPlatform.icon = p.icon
              newPlatform.color = p.color
              break
            }
          } catch {
            continue
          }
        }

        // Bind the partition to the origin the user actually chose before the
        // platform is persisted. A platform on disk without a configured
        // session/origin would be unusable until the next registry read, and a
        // failure here must not leave a half-created record behind.
        let hasConfiguredOrigin = false
        let hasSavedRecord = false
        try {
          registerCustomPlatformOrigin(newPlatform.partition!, newPlatform.url)
          hasConfiguredOrigin = true
          const isSaved = await manager.setItem(id, newPlatform)
          if (!isSaved) {
            throw new Error('The custom AI platform could not be saved.')
          }
          hasSavedRecord = true
          // The session partition is configured only after the record is on
          // disk. If saving fails, no partition entry is left in the configured
          // set even though the origin registration is rolled back below.
          if (newPlatform.partition) setupAiSession(newPlatform.partition)
        } catch (error) {
          if (hasSavedRecord) {
            try {
              await manager.deleteItem(id)
            } catch (rollbackError) {
              Logger.warn('[AI] Failed to roll back the custom AI record:', rollbackError)
            }
          }
          if (hasConfiguredOrigin && newPlatform.partition) {
            unregisterCustomPlatformOrigin(newPlatform.partition)
          }
          Logger.warn('[AI] Failed to configure custom session permissions:', error)
          throw error
        }
        return success({
          ok: true,
          data: {
            id,
            platform: newPlatform
          }
        } satisfies CustomAiResult)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        Logger.error('[IPC] Failed to add custom AI:', message)
        return success({
          ok: false,
          error: { code: 'internal_error', message }
        } satisfies CustomAiResult)
      }
    },
    hasTrustedIpcSender,
    success({
      ok: false,
      error: { code: 'unauthorized', message: 'Untrusted sender' }
    } satisfies CustomAiResult)
  )

  registerIpcHandler(
    IPC_CHANNELS.DELETE_CUSTOM_AI,
    async (_event, id: string) => {
      if (typeof id !== 'string' || !CUSTOM_AI_ID_REGEX.test(id)) {
        return success(false)
      }
      if (!beginPlatformDeletion(id)) {
        return failure('internal_error', 'The AI platform is already being deleted.')
      }
      try {
        const partition = `persist:ai_custom_${id}`

        // Close the live guest first: a page that is still running can write
        // cookies back into the partition while it is being wiped.
        await destroyAiViewsForPlatform(id)

        // Hold the cleanup lease before wiping and removing the directory so
        // no concurrent cache sweep can touch the partition mid-deletion.
        const releasePartitionCleanup = await beginPartitionCleanup(partition)
        if (!releasePartitionCleanup) {
          return failure(
            'internal_error',
            'The AI platform partition is still active and could not be cleared.'
          )
        }

        try {
          // Remove the platform record first. The session wipe and the
          // site-session switch removal cannot be undone, so a failed record
          // write must leave both of them intact for a retry.
          const isDeleted = await manager.deleteItem(id)
          if (!isDeleted) {
            return failure('internal_error', 'The AI platform could not be removed.')
          }
          // The record is gone and will not come back; stop trusting its
          // partition origin immediately even if a later cleanup step fails.
          unregisterCustomPlatformOrigin(partition)

          // Only this custom platform's dedicated partition is touched. The
          // shared Google partition and every other AI partition stay untouched.
          if (!(await wipeCustomPlatformSession(partition))) {
            return failure(
              'internal_error',
              'The session of the AI platform could not be completely cleared.'
            )
          }

          // The session-import switch is keyed by the custom site id the older
          // builds used. Forget it only after the wipe succeeded; the platform
          // record is already gone, so a failure is reported and the next
          // launch has no stale switch left to act on.
          await forgetDeletedPlatformSession(`custom:${id}`)

          // An attach that resolved before the record was deleted can still land
          // after the first destroy. Close it too, so it cannot keep writing into
          // the partition after the wipe.
          await destroyAiViewsForPlatform(id)

          // The credentials are already gone and flushed. The directory removal is
          // therefore only a best-effort disk cleanup: Windows may keep the files
          // mapped while Chromium holds the session object, and that must not turn
          // a completed deletion into a failed one.
          try {
            const partitionDir = path.join(app.getPath('userData'), 'Partitions', `ai_custom_${id}`)
            await fs.promises.rm(partitionDir, { recursive: true, force: true }).catch((error) => {
              Logger.warn('[AI] The partition directory of the deleted platform remains:', error)
            })
          } catch (error) {
            Logger.warn('[AI] The partition directory path could not be resolved:', error)
          }

          return success(true)
        } finally {
          releasePartitionCleanup()
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        Logger.error('[IPC] Failed to delete custom AI:', message)
        return failure('internal_error', message)
      } finally {
        endPlatformDeletion(id)
      }
    },
    hasTrustedIpcSender,
    success(false)
  )

  registerIpcHandler(
    IPC_CHANNELS.GET_AI_REGISTRY,
    async (_event, shouldForceRefresh: boolean = false) => {
      try {
        const customPlatforms = filterLegacySitePlatforms(await manager.read(shouldForceRefresh))

        const mergedRegistry: Record<string, AiPlatform> = { ...AI_REGISTRY, ...customPlatforms }

        for (const platform of Object.values(customPlatforms)) {
          if (!platform.partition?.startsWith('persist:ai_custom_')) continue
          try {
            // Re-bind the saved origin on every registry read. This runs after
            // a restart, so without it a custom platform would have no trusted
            // host and the permission policy would deny it.
            registerCustomPlatformOrigin(platform.partition, platform.url)
            setupAiSession(platform.partition)
          } catch (error) {
            Logger.warn('[AI] Failed to configure custom session permissions:', error)
          }
        }

        const allIds = Object.keys(mergedRegistry)

        return success({
          aiRegistry: mergedRegistry,
          defaultAiId: DEFAULT_AI_ID,
          allAiIds: allIds,
          chromeUserAgent: CHROME_USER_AGENT
        })
      } catch (error) {
        Logger.error('[IPC] GET_AI_REGISTRY failed:', error)
        return failure('not_found', 'Registry not available')
      }
    },
    hasTrustedIpcSender,
    failure('unauthorized', 'Not authorized')
  )
}
