import {
  extensionIdForEnvironment,
  extensionNameForEnvironment,
  type StudyNativeEnvironment
} from '../../../shared/constants/extensionRelease.js'

/**
 * Descriptor for the unified Chrome extension bundle prepared by the installer.
 *
 * Both the release app (`prod`) and the development app (`dev`) prepare the
 * same extension folder with the same manifest and pinned Chrome extension id.
 * The two apps keep separate user data directories, separate port ranges, and
 * separate pairing codes, so the single extension installed in Chrome can talk
 * to either app without a second extension install.
 */
export interface ExtensionVariant {
  environment: StudyNativeEnvironment
  /** The id Chrome derives from the pinned manifest key. */
  extensionId: string
  /** The name Chrome shows for the extension. */
  extensionName: string
  /** The folder Chrome loads, inside the shared extension directory. */
  folderName: string
  /** Always null: the unified extension uses the source manifest unchanged. */
  manifestRewrite: null
  /** The install marker next to the target folder. */
  markerFileName: string
  /** The staging and backup folders next to the target folder. */
  stagingFolderName: string
  backupFolderName: string
}

const EXTENSION_FOLDER = 'studynative-session-extension'

export function resolveExtensionVariant(environment: StudyNativeEnvironment): ExtensionVariant {
  return {
    environment,
    extensionId: extensionIdForEnvironment(environment),
    extensionName: extensionNameForEnvironment(environment),
    folderName: EXTENSION_FOLDER,
    manifestRewrite: null,
    // The marker, staging and backup names stay fixed so an update of an
    // existing install keeps finding its own files.
    markerFileName: '.install.json',
    stagingFolderName: '.install-staging',
    backupFolderName: '.install-backup'
  }
}
