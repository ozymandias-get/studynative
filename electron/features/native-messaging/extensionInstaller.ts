import { app } from 'electron'
import { promises as fs } from 'fs'
import path from 'path'

import {
  SHARED_EXTENSION_INSTALL_FOLDER,
  type StudyNativeEnvironment
} from '../../../shared/constants/extensionRelease.js'
import type { NativeMessagingExtensionInstallResult } from '../../../shared/types/nativeMessaging.js'
import { getErrnoCode, getErrorMessage } from '../../core/coreHelpers.js'
import { Logger } from '../../core/logger.js'
import { type InspectedBundle, inspectExtensionBundle } from './extensionBundleInspector.js'
import { ExtensionInstallError } from './extensionInstallError.js'
import { acquireInstallLock } from './extensionInstallLock.js'
import { type ExtensionVariant, resolveExtensionVariant } from './extensionVariant.js'

/**
 * The folder name of the extension source inside the repository and the app.
 *
 * Both environments prepare the same unified extension from this folder with
 * its source manifest unchanged (one key, id, name and install folder).
 */
const EXTENSION_FOLDER = 'studynative-session-extension'

/** How often a rename that Windows reports as locked is retried. */
const RENAME_ATTEMPTS = 3
const RENAME_RETRY_DELAY_MS = 75

/** The lock directory next to the installed extension and the shared folder. */
const INSTALL_LOCK_NAME = '.install.lock'
/**
 * How long an install waits for another process's install lock. Longer than
 * the stale age so a lock left by a crashed install can always be recovered
 * within one wait.
 */
const INSTALL_LOCK_TIMEOUT_MS = 75_000
/** A lock whose freshest timestamp is older than this is treated as abandoned. */
const INSTALL_LOCK_STALE_AGE_MS = 60_000
const INSTALL_LOCK_RETRY_DELAY_MS = 50

export interface ExtensionInstallerOptions {
  /** The folder that ships with the app (the repository in development). */
  sourceDirectory: string
  /** The stable, writable folder the user loads in Chrome. */
  targetDirectory: string
  /** The app version whose bundle is being installed. */
  appVersion: string
  /** The build that is prepared from the source folder. */
  environment: StudyNativeEnvironment
  /** How long an install waits for the cross-process install lock. */
  lockTimeoutMs?: number
  /** How old a lock has to be before it is treated as abandoned. */
  staleLockAgeMs?: number
  /** Poll interval while another process holds the install lock. */
  lockRetryDelayMs?: number
  /** How often the lock holder refreshes its lock while installing. */
  lockHeartbeatMs?: number
}

/** The marker written after a successful swap. */
interface InstallMarker {
  appVersion?: unknown
  extensionVersion?: unknown
  fingerprint?: unknown
}

/**
 * Where the extension ships inside the running app.
 *
 * A packaged build copies `extensions/studynative-session-extension` to
 * `resources/extension` (see the electron-builder `extraResources` entry).
 * `npm run dev:electron` reads the repository folder instead.
 */
function bundledExtensionSourceDirectory(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'extension')
    : path.join(app.getAppPath(), 'extensions', EXTENSION_FOLDER)
}

/**
 * Where the user loads the extension from.
 *
 * The folder lives in the shared application data directory, not in the
 * environment-specific `userData` directory: it is writable, its path does not
 * change on an app update, and both the release app and `npm run dev` prepare
 * the same unified extension copy. Chrome can load only one folder for the
 * pinned extension id, so an environment-specific copy would leave Chrome
 * reading the other app's folder and force a reload and re-pair whenever the
 * user switches apps. The two app processes serialize access to this folder
 * through the on-disk install lock.
 */
function installedExtensionDirectory(environment: StudyNativeEnvironment): string {
  return path.join(
    app.getPath('appData'),
    SHARED_EXTENSION_INSTALL_FOLDER,
    'extension',
    resolveExtensionVariant(environment).folderName
  )
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Copies the bundled Chrome extension to a folder the user can load.
 *
 * Chrome only loads an unpacked extension when the user picks its folder in
 * `chrome://extensions`; the app cannot do that step for them. It can make sure
 * the folder exists at a stable path and tell the user where it is.
 *
 * An update never deletes the working copy before the new one is complete:
 * the bundle is inspected, copied to a staging folder, inspected again, and
 * only then swapped in. The previous copy is kept as a backup until the swap
 * succeeded, and an interrupted swap is repaired by the next call.
 */
export class BundledExtensionInstaller {
  private readonly sourceDirectory: string
  private readonly targetDirectory: string
  private readonly appVersion: string
  private readonly variant: ExtensionVariant
  private readonly lockTimeoutMs: number
  private readonly staleLockAgeMs: number
  private readonly lockRetryDelayMs: number
  private readonly lockHeartbeatMs: number | undefined
  /**
   * The install that is running.
   *
   * Two settings buttons or two windows can ask for the same install at once;
   * they share one operation, so neither can remove the staging or backup
   * folder of the other.
   */
  private installInFlight: Promise<NativeMessagingExtensionInstallResult> | null = null

  constructor(options: Partial<ExtensionInstallerOptions> = {}) {
    this.variant = resolveExtensionVariant(options.environment ?? 'prod')
    this.sourceDirectory = options.sourceDirectory ?? bundledExtensionSourceDirectory()
    this.targetDirectory =
      options.targetDirectory ?? installedExtensionDirectory(this.variant.environment)
    this.appVersion = options.appVersion ?? app.getVersion()
    this.lockTimeoutMs = options.lockTimeoutMs ?? INSTALL_LOCK_TIMEOUT_MS
    this.staleLockAgeMs = options.staleLockAgeMs ?? INSTALL_LOCK_STALE_AGE_MS
    this.lockRetryDelayMs = options.lockRetryDelayMs ?? INSTALL_LOCK_RETRY_DELAY_MS
    this.lockHeartbeatMs = options.lockHeartbeatMs
  }

  /** The build this installer prepares. */
  get environment(): StudyNativeEnvironment {
    return this.variant.environment
  }

  install(): Promise<NativeMessagingExtensionInstallResult> {
    if (this.installInFlight) return this.installInFlight
    const run = this.performInstall().finally(() => {
      if (this.installInFlight === run) this.installInFlight = null
    })
    this.installInFlight = run
    return run
  }

  private async performInstall(): Promise<NativeMessagingExtensionInstallResult> {
    const source = await inspectExtensionBundle(
      this.sourceDirectory,
      'not_found',
      this.variant.extensionId
    )
    const targetParent = path.dirname(this.targetDirectory)
    const markerPath = path.join(targetParent, this.variant.markerFileName)
    const stagingPath = path.join(targetParent, this.variant.stagingFolderName)
    const backupPath = path.join(targetParent, this.variant.backupFolderName)
    const lockPath = path.join(targetParent, INSTALL_LOCK_NAME)

    await fs.mkdir(targetParent, { recursive: true })
    const lock = await acquireInstallLock(lockPath, {
      timeoutMs: this.lockTimeoutMs,
      staleAgeMs: this.staleLockAgeMs,
      retryDelayMs: this.lockRetryDelayMs,
      ...(this.lockHeartbeatMs !== undefined ? { heartbeatMs: this.lockHeartbeatMs } : {})
    })
    try {
      await this.recoverInterruptedInstall(stagingPath, backupPath)

      const marker = await this.readMarker(markerPath)
      const installed = await this.inspectInstalledCopy()
      // The content fingerprint is authoritative: an app update that does not
      // change the extension must not copy anything again, and a changed file
      // must refresh even when both version numbers stayed the same.
      if (
        marker.fingerprint === source.fingerprint &&
        installed?.fingerprint === source.fingerprint
      ) {
        if (marker.appVersion !== this.appVersion || marker.extensionVersion !== source.version) {
          // Keep the marker descriptive without touching the loaded folder.
          await this.writeMarker(markerPath, source)
        }
        await this.removeTree(backupPath)
        return { path: this.targetDirectory, version: source.version, refreshed: false }
      }

      await this.removeTree(stagingPath)
      try {
        await fs.cp(this.sourceDirectory, stagingPath, {
          recursive: true,
          dereference: false,
          verbatimSymlinks: true
        })
      } catch (error) {
        await this.removeTree(stagingPath)
        throw new ExtensionInstallError(
          'copy_failed',
          `The bundled extension could not be staged: ${getErrorMessage(error)}`
        )
      }

      // The staging copy is validated as a whole before the working folder is
      // touched: a copy that lost a file or changed content never replaces it.
      let staged: InspectedBundle
      try {
        staged = await inspectExtensionBundle(stagingPath, 'copy_failed', this.variant.extensionId)
      } catch (error) {
        await this.removeTree(stagingPath)
        throw error
      }
      if (staged.fingerprint !== source.fingerprint) {
        await this.removeTree(stagingPath)
        throw new ExtensionInstallError(
          'copy_failed',
          'The staged extension does not match the bundled one'
        )
      }

      await this.commit(stagingPath, backupPath, markerPath, source)
      return { path: this.targetDirectory, version: source.version, refreshed: true }
    } finally {
      await lock.release()
    }
  }

  // The install lock (owner token, stale takeover and heartbeat) lives in
  // extensionInstallLock.ts; both app processes share the same lock path.

  /**
   * Moves the old copy aside and the new one in, and puts the old one back if
   * the new one cannot be moved.
   */
  private async commit(
    stagingPath: string,
    backupPath: string,
    markerPath: string,
    source: InspectedBundle
  ): Promise<void> {
    const hasExistingTarget = await this.pathExists(this.targetDirectory)
    if (hasExistingTarget) {
      // A stale backup from an earlier successful update is not a fallback for
      // this one; the current target is.
      await this.removeTree(backupPath)
      try {
        await this.renameWithRetry(this.targetDirectory, backupPath)
      } catch (error) {
        await this.removeTree(stagingPath)
        throw new ExtensionInstallError(
          'copy_failed',
          `The current extension could not be moved aside: ${getErrorMessage(error)}`
        )
      }
    }

    try {
      await this.renameWithRetry(stagingPath, this.targetDirectory)
    } catch (error) {
      // Put the working copy back. If even that fails, the backup stays where
      // it is and the next install restores it; the old files are not lost.
      const restoreError = hasExistingTarget
        ? await this.restoreBackup(backupPath).catch((restoreFailure: unknown) => restoreFailure)
        : null
      await this.removeTree(stagingPath)
      throw new ExtensionInstallError(
        'copy_failed',
        restoreError
          ? `The new extension could not be moved in and the previous one could not be restored: ` +
              `${getErrorMessage(error)} / ${getErrorMessage(restoreError)}`
          : `The new extension could not be moved in: ${getErrorMessage(error)}`
      )
    }

    await this.writeMarker(markerPath, source)
    await this.removeTree(backupPath)
  }

  /** Writes the marker; a missing marker only means the next install refreshes. */
  private async writeMarker(markerPath: string, source: InspectedBundle): Promise<void> {
    try {
      await fs.writeFile(
        markerPath,
        JSON.stringify(
          {
            appVersion: this.appVersion,
            extensionVersion: source.version,
            fingerprint: source.fingerprint
          },
          null,
          2
        ),
        'utf-8'
      )
    } catch (error) {
      // The files are in place; a missing marker only means the next install
      // inspects and copies again. Losing the working extension for this would
      // be worse.
      Logger.warn('[ExtensionInstaller] The install marker could not be written:', error)
    }
  }

  /** Puts a backup back after a failed swap. */
  private async restoreBackup(backupPath: string): Promise<void> {
    if (!(await this.pathExists(backupPath))) return
    if (await this.pathExists(this.targetDirectory)) {
      await this.removeTree(this.targetDirectory)
    }
    await this.renameWithRetry(backupPath, this.targetDirectory)
  }

  /**
   * Repairs the state a crash can leave behind.
   *
   * A crash between `target -> backup` and `staging -> target` leaves no
   * target but a complete backup. The next call restores it before it does
   * anything else, so the extension Chrome loads never disappears.
   */
  private async recoverInterruptedInstall(stagingPath: string, backupPath: string): Promise<void> {
    await this.removeTree(stagingPath)
    if (!(await this.pathExists(this.targetDirectory)) && (await this.pathExists(backupPath))) {
      try {
        await this.renameWithRetry(backupPath, this.targetDirectory)
      } catch (error) {
        throw new ExtensionInstallError(
          'copy_failed',
          `The previous extension could not be restored from ${backupPath}: ${getErrorMessage(error)}`
        )
      }
    }
  }

  /** Renames a file/folder, retrying the locks Windows puts on directories. */
  private async renameWithRetry(from: string, to: string): Promise<void> {
    for (let attempt = 1; attempt <= RENAME_ATTEMPTS; attempt += 1) {
      try {
        await fs.rename(from, to)
        return
      } catch (error) {
        const code = getErrnoCode(error)
        const isRetryable = code === 'EPERM' || code === 'EACCES' || code === 'EBUSY'
        if (!isRetryable || attempt === RENAME_ATTEMPTS) throw error
        await delay(RENAME_RETRY_DELAY_MS)
      }
    }
  }

  private async pathExists(target: string): Promise<boolean> {
    try {
      await fs.lstat(target)
      return true
    } catch {
      return false
    }
  }

  /** Removes a tree without following a symbolic link out of the parent. */
  private async removeTree(target: string): Promise<void> {
    try {
      const stat = await fs.lstat(target)
      if (!stat.isDirectory() || stat.isSymbolicLink()) {
        await fs.unlink(target)
        return
      }
    } catch {
      return
    }
    await fs.rm(target, { recursive: true, force: true }).catch(() => undefined)
  }

  /** The installed copy, or null when it is missing or not trustworthy. */
  private async inspectInstalledCopy(): Promise<InspectedBundle | null> {
    try {
      return await inspectExtensionBundle(
        this.targetDirectory,
        'copy_failed',
        this.variant.extensionId
      )
    } catch {
      return null
    }
  }

  private async readMarker(markerPath: string): Promise<InstallMarker> {
    try {
      const raw = await fs.readFile(markerPath, 'utf-8')
      const parsed = JSON.parse(raw) as InstallMarker
      return parsed && typeof parsed === 'object' ? parsed : {}
    } catch {
      return {}
    }
  }
}

/**
 * One installer per environment for in-flight deduplication inside this
 * process. Both environments prepare the same shared folder, so separate app
 * processes are serialized by the on-disk install lock instead.
 */
const sharedInstallers = new Map<StudyNativeEnvironment, BundledExtensionInstaller>()

/** The installer the app uses for one environment. */
export function getBundledExtensionInstaller(
  environment: StudyNativeEnvironment = 'prod'
): BundledExtensionInstaller {
  let installer = sharedInstallers.get(environment)
  if (!installer) {
    installer = new BundledExtensionInstaller({ environment })
    sharedInstallers.set(environment, installer)
  }
  return installer
}

/**
 * The install failure type and error the IPC layer reports.
 *
 * They are re-exported here so the public surface of this module is unchanged
 * after the bundle inspection moved to `extensionBundleInspector.ts`.
 */
export { ExtensionInstallError }
