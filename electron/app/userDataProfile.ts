import { app } from 'electron'
import path from 'path'

// The folder names are permanent technical identities. Renaming them would
// move every existing user data directory (settings, PDF history, reading
// progress, AI sessions and the Chrome extension copy), so the StudyNative
// build keeps reading and writing the folders the QuizLab builds created.
const DEFAULT_STABLE_NAME = 'Quizlab Reader'
const DEFAULT_DEV_NAME = 'Quizlab Reader Dev'

let profileName: string | null = null

export function resolveUserDataProfile(): void {
  if (profileName !== null) return

  // The STUDYNATIVE_* names are the current ones; the QUIZLAB_* names stay as
  // accepted aliases so existing scripts and shells keep working unchanged.
  const envProfile = process.env.STUDYNATIVE_PROFILE?.trim() || process.env.QUIZLAB_PROFILE?.trim()
  const envUserDataDir =
    process.env.STUDYNATIVE_USER_DATA_DIR?.trim() || process.env.QUIZLAB_USER_DATA_DIR?.trim()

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
    app.setPath('userData', path.join(appData, `Quizlab Reader ${profileName}`))
  }
}

export function getProfileName(): string {
  if (!profileName) {
    throw new Error('userDataProfile not resolved yet. Call resolveUserDataProfile() first.')
  }
  return profileName
}
