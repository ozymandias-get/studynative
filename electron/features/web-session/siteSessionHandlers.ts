/**
 * The IPC surface of the per-site session import.
 *
 * Four channels reach the settings page: the list of the sites, the switch of
 * one site, the "forget this session" action and the choice of the Chrome
 * profile the sessions come from. Every one of them comes from the trusted
 * main window and validates its payload before it reaches the service.
 *
 * A payload that is not what the action needs is refused with a code of its
 * own — `invalid_site_id`, `invalid_enabled` — and changes nothing: a switch
 * that was turned off by accident wipes the session of a site.
 *
 * After a switch is turned or a session is cleared the fresh list is sent to
 * the renderer, so the row shows the new state without waiting for a poll.
 */
import { success } from '../../../shared/lib/typedIpc.js'
import { APP_CONFIG } from '../../app/constants.js'
import { getMainWindow } from '../../app/windowManager.js'
import { hasTrustedIpcSender } from '../../core/ipcSecurity.js'
import { registerIpcHandler } from '../../core/typedIpcMain.js'
import {
  broadcastSiteSessionsChanged,
  setSiteSessionListReader,
  setSiteSessionMainWindowReader
} from './siteSessionBroadcast.js'
import { siteSessionService } from './siteSessionService.js'

const { IPC_CHANNELS } = APP_CONFIG

function normalizeNonEmptyId(value: unknown): string | null {
  const normalized = typeof value === 'string' ? value.trim() : ''
  return normalized || null
}

export function registerSiteSessionHandlers(): void {
  // The broadcast module sends the fresh list to the renderer, and it does not
  // know how the list is built: the service owns the state of the sites, so
  // the service is the one that reads it.
  setSiteSessionListReader(() => siteSessionService.list())
  setSiteSessionMainWindowReader(getMainWindow)

  registerIpcHandler(
    IPC_CHANNELS.SITE_SESSION_LIST,
    async () => success(await siteSessionService.list()),
    hasTrustedIpcSender
  )

  registerIpcHandler(
    IPC_CHANNELS.SITE_SESSION_SET_ENABLED,
    async (_event, siteId: unknown, enabled: unknown) => {
      const normalizedSiteId = normalizeNonEmptyId(siteId)
      if (!normalizedSiteId) {
        return success({ success: false, error: 'invalid_site_id' })
      }
      // Only a real boolean may turn a site on or off. A malformed payload
      // must not reach the service: switching a site off wipes its session,
      // and a payload that lost its flag on the way must not destroy it.
      if (typeof enabled !== 'boolean') {
        return success({ success: false, error: 'invalid_enabled' })
      }

      const result = await siteSessionService.setEnabled(normalizedSiteId, enabled)
      // The list is sent even when the action failed: the switch may have been
      // written before the session could be cleared, and the row has to show
      // what the app really holds.
      await broadcastSiteSessionsChanged()
      return success(result)
    },
    hasTrustedIpcSender,
    success({ success: false, error: 'Unauthorized' })
  )

  registerIpcHandler(
    IPC_CHANNELS.SITE_SESSION_CLEAR,
    async (_event, siteId: unknown) => {
      const normalizedSiteId = normalizeNonEmptyId(siteId)
      if (!normalizedSiteId) {
        return success({ success: false, error: 'invalid_site_id' })
      }

      const result = await siteSessionService.clear(normalizedSiteId)
      await broadcastSiteSessionsChanged()
      return success(result)
    },
    hasTrustedIpcSender,
    success({ success: false, error: 'Unauthorized' })
  )

  registerIpcHandler(
    IPC_CHANNELS.SITE_SESSION_SELECT_EXTENSION_PROFILE,
    async (_event, profileId: unknown) => {
      const normalizedProfileId = normalizeNonEmptyId(profileId)
      if (!normalizedProfileId) {
        return success({ success: false, error: 'unknown_profile' })
      }

      const result = await siteSessionService.selectExtensionProfile(normalizedProfileId)
      await broadcastSiteSessionsChanged()
      return success(result)
    },
    hasTrustedIpcSender,
    success({ success: false, error: 'Unauthorized' })
  )

  registerIpcHandler(
    IPC_CHANNELS.NATIVE_MESSAGING_REMOVE_PROFILE,
    async (_event, profileId: unknown) => {
      const normalizedProfileId = normalizeNonEmptyId(profileId)
      if (!normalizedProfileId) {
        return success({ success: false, error: 'unknown_profile' })
      }

      const result = await siteSessionService.removeExtensionProfile(normalizedProfileId)
      // Removing the selected source clears its sessions, so the rows change.
      // A failed removal that already cleared some sites is partial (`partial`
      // is set when anything changed), so its rows have to be refreshed too.
      if (result.success || result.partial === true) await broadcastSiteSessionsChanged()
      return success(result)
    },
    hasTrustedIpcSender
  )

  registerIpcHandler(
    IPC_CHANNELS.NATIVE_MESSAGING_RENAME_PROFILE,
    async (_event, profileId: unknown, name: unknown) => {
      const normalizedProfileId = normalizeNonEmptyId(profileId)
      if (!normalizedProfileId) {
        return success({ success: false, error: 'unknown_profile' })
      }
      if (typeof name !== 'string') {
        return success({ success: false, error: 'unknown_profile' })
      }

      // The name may be empty: that clears the custom name and lets the
      // profile fall back to its automatic number.
      const result = await siteSessionService.renameExtensionProfile(normalizedProfileId, name)
      if (result.success) await broadcastSiteSessionsChanged()
      return success(result)
    },
    hasTrustedIpcSender
  )
}
