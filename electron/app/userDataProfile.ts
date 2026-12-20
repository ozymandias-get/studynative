import { app } from 'electron'
import path from 'path'

import { Logger } from '../core/logger.js'

const DEFAULT_STABLE_NAME = 'StudyNative'
const DEFAULT_DEV_NAME = 'StudyNative Dev'
const SAFE_PROFILE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 _-]{0,63}$/
const RESERVED_WINDOWS_NAME = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i

/** Accepts one plain directory-name segment; rejects traversal and invalid characters. */
function sanitizeProfileName(raw: string | undefined): string | undefined {
  if (!raw) return undefined
  if (!SAFE_PROFILE_PATTERN.test(raw)) return undefined
  if (RESERVED_WINDOWS_NAME.test(raw)) return undefined
  if (raw.endsWith(' ') || raw.endsWith('.')) return undefined
  return raw
}

let profileName: string | null = null

export function resolveUserDataProfile(): void {
  if (profileName !== null) return

  const rawEnvProfile = process.env.STUDYNATIVE_PROFILE?.trim()
  const envProfile = sanitizeProfileName(rawEnvProfile)
  if (rawEnvProfile && !envProfile) {
    Logger.warn('[UserDataProfile] Ignoring invalid STUDYNATIVE_PROFILE value.')
  }
  const envUserDataDir = process.env.STUDYNATIVE_USER_DATA_DIR?.trim()

  if (envUserDataDir) {
    const resolved = path.resolve(envUserDataDir)
    app.setPath('userData', resolved)
    profileName = envProfile || 'custom'
    return
  }

  const isDev = !app.isPackaged

  if (envProfile) {
    profileName = envProfile
  } else {
    profileName = isDev ? 'dev' : 'stable'
  }

  const appData = app.getPath('appData')

  if (profileName === 'stable') {
    app.setPath('userData', path.join(appData, DEFAULT_STABLE_NAME))
  } else if (profileName === 'dev') {
    app.setPath('userData', path.join(appData, DEFAULT_DEV_NAME))
  } else {
    app.setPath('userData', path.join(appData, `StudyNative ${profileName}`))
  }
}

export function getProfileName(): string {
  if (!profileName) {
    throw new Error('userDataProfile not resolved yet. Call resolveUserDataProfile() first.')
  }
  return profileName
}
