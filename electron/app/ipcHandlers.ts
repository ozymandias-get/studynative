import { Logger } from '../core/logger.js'
import { registerSystemHandlers } from '../core/systemHandlers/systemHandlers.js'
import { registerAiConfigHandlers } from '../features/ai/aiConfigHandlers.js'
import { registerAiRegistryHandlers } from '../features/ai/aiRegistryHandlers.js'
import { registerAiViewHandlers } from '../features/ai-view/aiViewHandlers.js'
import { reloadManagedViewsInPartition } from '../features/ai-view/aiWebContentsViewManager.js'
import { registerAutomationHandlers } from '../features/automation/automationHandlers.js'
import { getBundledExtensionInstaller } from '../features/native-messaging/extensionInstaller.js'
import { registerNativeMessagingHandlers } from '../features/native-messaging/nativeMessagingHandlers.js'
import { nativeMessagingManager } from '../features/native-messaging/nativeMessagingManager.js'
import { registerScreenshotHandlers } from '../features/screenshot/screenshotHandlers.js'
import { registerAppSettingsHandlers } from '../features/settings/appSettingsHandlers.js'
import { registerShellOpenHandlers } from '../features/shell-open/shellOpenHandlers.js'
import { registerToastOverlayHandlers } from '../features/toast-overlay/toastOverlayHandlers.js'
import { registerSiteSessionHandlers } from '../features/web-session/siteSessionHandlers.js'
import { setSiteSessionViewRefresher } from '../features/web-session/siteSessionViews.js'

export function registerGeneralHandlers() {
  // Every registration below is idempotent through `registerIpcHandler` /
  // `registerIpcListener`; the setters are plain idempotent wiring.
  registerScreenshotHandlers()
  registerSystemHandlers()
  registerShellOpenHandlers()
  registerAiConfigHandlers()
  registerAiRegistryHandlers()
  registerAutomationHandlers()
  registerSiteSessionHandlers()
  // An import writes into a partition, not into the page already loaded there.
  // The bridge asks this refresher to reload the open views of the site once,
  // and only when the imported cookies changed the identities of its session.
  setSiteSessionViewRefresher(reloadManagedViewsInPartition)
  registerAppSettingsHandlers()
  registerNativeMessagingHandlers()
  registerAiViewHandlers()
  registerToastOverlayHandlers()
}

export async function initializeNativeMessaging(): Promise<void> {
  await nativeMessagingManager.initialize()

  // The development build keeps the shared folder Chrome loads in sync with the
  // source checkout, so a code change reaches the loaded extension with the next
  // `npm run dev`. Both environments prepare that same folder, so Chrome never
  // has to be pointed at a second copy. Preparing files is not installing:
  // Chrome still loads the folder once by hand and still needs its own Reload
  // after a file changed.
  if (nativeMessagingManager.environment === 'dev' && nativeMessagingManager.environmentReady) {
    try {
      await getBundledExtensionInstaller('dev').install()
    } catch (error) {
      Logger.warn('[NativeMessaging] The development extension could not be prepared:', error)
    }
  }
}

export function shutdownNativeMessaging(): void {
  nativeMessagingManager.dispose()
}
