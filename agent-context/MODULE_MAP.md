# MODULE MAP

StudyNative gercek mimarisine gore moduller. Modul iliskileri statik import grafiginden hesaplanir; mimari kurallar `config/dependency-cruiser.cjs`, `docs/ARCHITECTURE.md` ve `docs/CODING_STANDARD.md` kaynaklarindadir.

| Module                              | Layer             | Feature    | Dosya | Sembol | Sorumluluk                                                                                                                                                                                     |
| ----------------------------------- | ----------------- | ---------- | ----- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app-shell`                         | renderer-app      | —          | 85    | 191    | Composition root: bootstrap, providers, app-level effects, MainWorkspace/FocusOverlay, floating send composer, toast overlay and settings host                                                 |
| `chrome-extension`                  | extension         | —          | 23    | 0      | MV3 extension: service worker bridge client, side panel, cookie sync, Magic Selector picker and behavioral learning content scripts                                                            |
| `documentation`                     | docs              | —          | 23    | 0      | Authoritative architecture, coding standard, design system, terminology and user documentation                                                                                                 |
| `electron-app`                      | electron-main     | —          | 18    | 56     | Main entry, startup/cleanup, window creation and reveal, session partitions, CSP/renderer loading, permissions, remote content security, IPC aggregator and display media picker               |
| `electron-core`                     | electron-main     | —          | 29    | 116    | Config store, logging, CSP builder, IPC plumbing/security, cache accounting and cleanup, partition helpers, updater and system handlers (clipboard, cache, external links)                     |
| `electron-feature-ai`               | electron-main     | ai         | 25    | 100    | AI platform registry, built-in platform definitions, custom platforms, per-hostname selector/automation config persistence, sanitization and selector discovery/pick ingest                    |
| `electron-feature-ai-view`          | electron-main     | ai         | 17    | 119    | Owns every embedded remote WebContentsView: targets, attach/lifecycle, bounds sync, event bridge, contract validation, pending close, CDP text/image transfer, keyboard guard and context menu |
| `electron-feature-automation`       | electron-main     | ai         | 42    | 123    | Generates and injects DOM automation scripts for focusing, inserting text, clicking send, validating selectors, picking elements and runtime selector repair                                   |
| `electron-feature-native-messaging` | electron-main     | —          | 25    | 90     | Loopback HTTP bridge for the Chrome extension: pairing/credentials, signed requests, profiles, presence, cookie/selector intake, broadcasts and extension bundle install/repair                |
| `electron-feature-pdf`              | electron-main     | pdf        | 2     | 10     | Custom local-pdf:// protocol serving allowlisted registered PDF files with byte-range support and cleanup                                                                                      |
| `electron-feature-screenshot`       | electron-main     | screenshot | 2     | 12     | Screen capture IPC handlers and clipboard snapshot ledger                                                                                                                                      |
| `electron-feature-settings`         | electron-main     | settings   | 1     | 1      | Main-process ConfigManager mirror for allowlisted renderer preference keys                                                                                                                     |
| `electron-feature-shell-open`       | electron-main     | —          | 3     | 19     | OS shell integration install/status and shell-opened PDF path parsing/delivery                                                                                                                 |
| `electron-feature-toast-overlay`    | electron-main     | —          | 3     | 15     | Main-owned transparent toast overlay WebContentsView above managed remote views                                                                                                                |
| `electron-feature-web-session`      | electron-main     | —          | 22    | 93     | Per-site Chrome session import: target derivation, switch config, cookie routing/import/wipe, locks, partitions, quarantine, list cache and IPC handlers                                       |
| `electron-preload`                  | electron-preload  | —          | 3     | 4      | contextBridge exposure of one typed method per allowed IPC channel, payload caps and result unwrapping; separate display-media picker preload                                                  |
| `electron-tests`                    | test              | —          | 126   | 0      | Vitest Node-environment suites for Electron app, core, features and preload                                                                                                                    |
| `feature-ai`                        | renderer-feature  | ai         | 62    | 192    | AI panel chrome, home page, tab strip, AI sender/pipelines and selector-repair staging on the renderer side                                                                                    |
| `feature-onboarding`                | renderer-feature  | onboarding | 2     | 3      | First-run language selection dialog                                                                                                                                                            |
| `feature-pdf`                       | renderer-feature  | pdf        | 110   | 294    | PDF workspace: React-free PDF.js engine, native viewer controller/layers, selection and text extraction, capture, tabs, navigation and zoom                                                    |
| `feature-screenshot`                | renderer-feature  | screenshot | 4     | 4      | Screenshot capture hook and lazy screenshot overlay tool                                                                                                                                       |
| `feature-settings`                  | renderer-feature  | settings   | 73    | 108    | Settings modal tabs: general, appearance, models/platforms, prompts, selectors, session/extension pairing, storage/cache, updates and about                                                    |
| `platform-bridge`                   | renderer-platform | —          | 13    | 49     | The only renderer code that calls window.electronAPI: TanStack Query wrappers, domain API hooks and browser stub for dev:web                                                                   |
| `project-config`                    | config            | —          | 34    | 0      | Build, lint, TypeScript, test, CI, packaging, editor and security configuration                                                                                                                |
| `renderer-shared`                   | renderer-shared   | —          | 199   | 289    | Shared UI primitives/icons, hooks (including aiContent controller), i18n, styles/theme tokens, Zustand stores, constants, logger and utilities                                                 |
| `renderer-tests`                    | test              | —          | 315   | 0      | Vitest suites for renderer features, shared code, platform adapters and architecture/security gates                                                                                            |
| `shared-contracts`                  | shared-core       | —          | 43    | 293    | Platform-agnostic IPC channel names, invoke/event contract types, domain types, selector config/discovery/repair policy and limits                                                             |
| `tooling-scripts`                   | tooling           | —          | 15    | 0      | Development, build and quality/security gate scripts invoked by npm scripts and CI                                                                                                             |

## Renderer application shell (`app-shell`)

- **Katman:** renderer-app
- **Sorumluluk:** Composition root: bootstrap, providers, app-level effects, MainWorkspace/FocusOverlay, floating send composer, toast overlay and settings host
- **Kapsam:** 85 dosya, 191 sembol
- **Giris noktalari:** `src/app/main.tsx`, `src/app/App.tsx`, `src/app/providers/AppProviders.tsx`, `src/app/ui/MainWorkspace.tsx`, `src/app/ui/FocusOverlay.tsx`
- **Public API / barrel:** `src/app/App.tsx`, `src/app/providers/index.ts`, `src/app/providers/ai-context/index.ts`, `src/app/lib/settingsSync.ts`, `src/app/providers/app-tool/useAiDraftQueue.ts`
- **Bagimli oldugu moduller (statik import):** `feature-ai` (6 runtime, 11 type-only, 2 dynamic), `feature-onboarding` (1 dynamic), `feature-pdf` (9 runtime, 3 type-only, 1 dynamic), `feature-screenshot` (1 runtime, 1 dynamic), `feature-settings` (1 dynamic), `platform-bridge` (5 runtime), `renderer-shared` (102 runtime, 3 type-only), `shared-contracts` (2 runtime, 15 type-only)
- **Bu modulu kullananlar (statik import):** `feature-ai` (15 runtime, 6 type-only), `feature-onboarding` (3 runtime), `feature-pdf` (25 runtime, 3 type-only), `feature-screenshot` (1 runtime), `feature-settings` (28 runtime, 2 type-only)
- **Dosyalar:** `src/app/` altinda 85 dosya (tam liste manifest.json files icinde)

## Chrome extension (`chrome-extension`)

- **Katman:** extension
- **Sorumluluk:** MV3 extension: service worker bridge client, side panel, cookie sync, Magic Selector picker and behavioral learning content scripts
- **Kapsam:** 23 dosya, 0 sembol
- **Giris noktalari:** `extensions/studynative-session-extension/manifest.json`, `extensions/studynative-session-extension/background.js`, `extensions/studynative-session-extension/sidepanel.js`, `extensions/studynative-session-extension/content/picker.js`
- **Public API / barrel:** `extensions/studynative-session-extension/manifest.json`
- **Bagimli oldugu moduller (statik import):** —
- **Bu modulu kullananlar (statik import):** —
- **Dosyalar:** `extensions/studynative-session-extension/background.js`, `extensions/studynative-session-extension/content/learning.js`, `extensions/studynative-session-extension/content/picker.js`, `extensions/studynative-session-extension/content/pickerDom.js`, `extensions/studynative-session-extension/content/selector-engine.js`, `extensions/studynative-session-extension/icons/icon128.png`, `extensions/studynative-session-extension/icons/icon16.png`, `extensions/studynative-session-extension/icons/icon48.png`, `extensions/studynative-session-extension/lib/bridgeLifecycle.js`, `extensions/studynative-session-extension/lib/bridgeRequests.js`, `extensions/studynative-session-extension/lib/cookieSync.js`, `extensions/studynative-session-extension/lib/hostPatterns.js`, `extensions/studynative-session-extension/lib/magicSelector.js`, `extensions/studynative-session-extension/lib/panelControls.js`, `extensions/studynative-session-extension/lib/profileName.js`, `extensions/studynative-session-extension/lib/selectorControls.js`, `extensions/studynative-session-extension/lib/targetReading.js`, `extensions/studynative-session-extension/manifest.json`, `extensions/studynative-session-extension/README.md`, `extensions/studynative-session-extension/sidepanel.css`, `extensions/studynative-session-extension/sidepanel.html`, `extensions/studynative-session-extension/sidepanel.js`, `extensions/studynative-session-extension/THIRD_PARTY_NOTICES.md`

## Documentation (`documentation`)

- **Katman:** docs
- **Sorumluluk:** Authoritative architecture, coding standard, design system, terminology and user documentation
- **Kapsam:** 23 dosya, 0 sembol
- **Giris noktalari:** `docs/ARCHITECTURE.md`, `docs/CODING_STANDARD.md`, `DESIGN.md`, `README.md`
- **Public API / barrel:** —
- **Bagimli oldugu moduller (statik import):** —
- **Bu modulu kullananlar (statik import):** —
- **Dosyalar:** `DESIGN.md`, `docs/ARCHITECTURE.md`, `docs/CODING_STANDARD.md`, `docs/ROADMAP.md`, `docs/screenshots/ai-draft.png`, `docs/screenshots/ai-home.png`, `docs/screenshots/focus-mode.png`, `docs/screenshots/page-actions.png`, `docs/screenshots/pdf-tools.png`, `docs/screenshots/selection-actions.png`, `docs/screenshots/settings-about.png`, `docs/screenshots/settings-general.png`, `docs/screenshots/settings-lifecycle.png`, `docs/screenshots/settings-platforms.png`, `docs/screenshots/settings-prompts.png`, `docs/screenshots/settings-selectors.png`, `docs/screenshots/settings-session.png`, `docs/screenshots/workspace.png`, `docs/TERMINOLOGY.md`, `docs/windows-installer.md`, `LICENSE`, `README_TR.md`, `README.md`

## Electron main process shell (`electron-app`)

- **Katman:** electron-main
- **Sorumluluk:** Main entry, startup/cleanup, window creation and reveal, session partitions, CSP/renderer loading, permissions, remote content security, IPC aggregator and display media picker
- **Kapsam:** 18 dosya, 56 sembol
- **Giris noktalari:** `electron/app/index.ts`, `electron/app/windowManager.ts`, `electron/app/ipcHandlers.ts`, `electron/app/window/security.ts`, `electron/app/window/sessions.ts`, `electron/app/window/remoteContentSecurity.ts`, `electron/app/window/permissionPolicy.ts`
- **Public API / barrel:** `electron/app/index.ts`, `electron/app/windowManager.ts`, `electron/app/ipcHandlers.ts`
- **Bagimli oldugu moduller (statik import):** `electron-core` (21 runtime), `electron-feature-ai` (3 runtime), `electron-feature-ai-view` (4 runtime), `electron-feature-automation` (1 runtime), `electron-feature-native-messaging` (3 runtime), `electron-feature-pdf` (1 runtime), `electron-feature-screenshot` (2 runtime), `electron-feature-settings` (1 runtime), `electron-feature-shell-open` (2 runtime), `electron-feature-toast-overlay` (2 runtime), `electron-feature-web-session` (2 runtime), `shared-contracts` (4 runtime)
- **Bu modulu kullananlar (statik import):** `electron-core` (13 runtime), `electron-feature-ai` (7 runtime), `electron-feature-ai-view` (7 runtime), `electron-feature-automation` (1 runtime), `electron-feature-native-messaging` (4 runtime), `electron-feature-pdf` (1 runtime), `electron-feature-screenshot` (1 runtime), `electron-feature-settings` (1 runtime), `electron-feature-shell-open` (1 runtime), `electron-feature-toast-overlay` (5 runtime), `electron-feature-web-session` (4 runtime)
- **Dosyalar:** `electron/app/constants.ts`, `electron/app/displayMediaPicker.ts`, `electron/app/index.ts`, `electron/app/ipcHandlers.ts`, `electron/app/reloadShortcut.ts`, `electron/app/userDataProfile.ts`, `electron/app/window/environment.ts`, `electron/app/window/permissionConsent.ts`, `electron/app/window/permissionPolicy.ts`, `electron/app/window/remoteContentSecurity.ts`, `electron/app/window/rendererLoader.ts`, `electron/app/window/security.ts`, `electron/app/window/sessions.ts`, `electron/app/window/state.ts`, `electron/app/window/webPreferences.ts`, `electron/app/window/windows.ts`, `electron/app/windowManager.ts`, `electron/app/windowReveal.ts`

## Electron core infrastructure (`electron-core`)

- **Katman:** electron-main
- **Sorumluluk:** Config store, logging, CSP builder, IPC plumbing/security, cache accounting and cleanup, partition helpers, updater and system handlers (clipboard, cache, external links)
- **Kapsam:** 29 dosya, 116 sembol
- **Giris noktalari:** `electron/core/typedIpcMain.ts`, `electron/core/ipcSecurity.ts`, `electron/core/configManager.ts`, `electron/core/logger.ts`, `electron/core/cacheRegistry.ts`, `electron/core/cacheCleanup/index.ts`, `electron/core/systemHandlers/systemHandlers.ts`
- **Public API / barrel:** `electron/core/typedIpcMain.ts`, `electron/core/ipcSecurity.ts`, `electron/core/configManager.ts`, `electron/core/logger.ts`
- **Bagimli oldugu moduller (statik import):** `electron-app` (13 runtime), `electron-feature-ai` (2 runtime), `renderer-shared` (3 runtime), `shared-contracts` (8 runtime, 3 type-only)
- **Bu modulu kullananlar (statik import):** `electron-app` (21 runtime), `electron-feature-ai` (11 runtime, 1 type-only), `electron-feature-ai-view` (13 runtime), `electron-feature-automation` (3 runtime), `electron-feature-native-messaging` (13 runtime), `electron-feature-pdf` (5 runtime), `electron-feature-screenshot` (6 runtime), `electron-feature-settings` (4 runtime), `electron-feature-shell-open` (3 runtime), `electron-feature-toast-overlay` (3 runtime), `electron-feature-web-session` (17 runtime)
- **Dosyalar:** `electron/core/appCleanup.ts`, `electron/core/cacheCleanup/cacheCleanupHelpers.ts`, `electron/core/cacheCleanup/idle.ts`, `electron/core/cacheCleanup/index.ts`, `electron/core/cacheCleanup/operations.ts`, `electron/core/cacheCleanup/types.ts`, `electron/core/cacheMonitor.ts`, `electron/core/cacheRegistry.ts`, `electron/core/cacheScheduler.ts`, `electron/core/configManager.ts`, `electron/core/coreHelpers.ts`, `electron/core/csp.ts`, `electron/core/dialogDirectory.ts`, `electron/core/diskLogger.ts`, `electron/core/ipcSecurity.ts`, `electron/core/livePartitionRegistry.ts`, `electron/core/logger.ts`, `electron/core/partitionPaths.ts`, `electron/core/serialTaskQueue.ts`, `electron/core/smartCachePolicy.ts`, `electron/core/systemHandlers/cache.ts`, `electron/core/systemHandlers/cacheHandlers.ts`, `electron/core/systemHandlers/clipboard.ts`, `electron/core/systemHandlers/clipboardApi.ts`, `electron/core/systemHandlers/clipboardHandlers.ts`, `electron/core/systemHandlers/externalLinkPolicy.ts`, `electron/core/systemHandlers/systemHandlers.ts`, `electron/core/typedIpcMain.ts`, `electron/core/updater.ts`

## Electron AI config and registry (`electron-feature-ai`)

- **Katman:** electron-main / feature: ai
- **Sorumluluk:** AI platform registry, built-in platform definitions, custom platforms, per-hostname selector/automation config persistence, sanitization and selector discovery/pick ingest
- **Kapsam:** 25 dosya, 100 sembol
- **Giris noktalari:** `electron/features/ai/aiConfigHandlers.ts`, `electron/features/ai/aiRegistryHandlers.ts`, `electron/features/ai/aiManager.ts`, `electron/features/ai/platforms/gemini.ts`
- **Public API / barrel:** `electron/features/ai/aiConfigHandlers.ts`, `electron/features/ai/aiRegistryHandlers.ts`, `electron/features/ai/aiManager.ts`
- **Bagimli oldugu moduller (statik import):** `electron-app` (7 runtime), `electron-core` (11 runtime, 1 type-only), `electron-feature-ai-view` (4 runtime), `electron-feature-automation` (3 runtime), `electron-feature-web-session` (1 runtime), `shared-contracts` (21 runtime, 28 type-only)
- **Bu modulu kullananlar (statik import):** `electron-app` (3 runtime), `electron-core` (2 runtime), `electron-feature-ai-view` (5 runtime), `electron-feature-native-messaging` (1 type-only, 3 dynamic), `electron-feature-web-session` (3 runtime)
- **Dosyalar:** `electron/features/ai/aiConfigConstants.ts`, `electron/features/ai/aiConfigDomain.ts`, `electron/features/ai/aiConfigFingerprint.ts`, `electron/features/ai/aiConfigHandlers.ts`, `electron/features/ai/aiConfigRepairRecord.ts`, `electron/features/ai/aiConfigSanitize.ts`, `electron/features/ai/aiConfigScalars.ts`, `electron/features/ai/aiManager.ts`, `electron/features/ai/aiRegistryHandlers.ts`, `electron/features/ai/customPlatformStore.ts`, `electron/features/ai/platforms/aistudio.ts`, `electron/features/ai/platforms/chatgpt.ts`, `electron/features/ai/platforms/claude.ts`, `electron/features/ai/platforms/deepseek.ts`, `electron/features/ai/platforms/gemini.ts`, `electron/features/ai/platforms/kimi.ts`, `electron/features/ai/platforms/m365.ts`, `electron/features/ai/platforms/qwen.ts`, `electron/features/ai/selectorAutoDiscovery.ts`, `electron/features/ai/selectorDescriptorIdentity.ts`, `electron/features/ai/selectorDiscoveryLocators.ts`, `electron/features/ai/selectorIngest.ts`, `electron/features/ai/selectorIngestTransfer.ts`, `electron/features/ai/selectorPickEvidence.ts`, `electron/features/ai/selectorTargets.ts`

## Managed WebContentsView surface (`electron-feature-ai-view`)

- **Katman:** electron-main / feature: ai
- **Sorumluluk:** Owns every embedded remote WebContentsView: targets, attach/lifecycle, bounds sync, event bridge, contract validation, pending close, CDP text/image transfer, keyboard guard and context menu
- **Kapsam:** 17 dosya, 119 sembol
- **Giris noktalari:** `electron/features/ai-view/aiWebContentsViewManager.ts`, `electron/features/ai-view/aiViewHandlers.ts`, `electron/features/ai-view/aiViewTargets.ts`, `electron/features/ai-view/aiViewContract.ts`, `electron/features/ai-view/aiViewEventBridge.ts`
- **Public API / barrel:** `electron/features/ai-view/aiViewHandlers.ts`, `electron/features/ai-view/aiWebContentsViewManager.ts`, `electron/features/ai-view/aiViewTargets.ts`
- **Bagimli oldugu moduller (statik import):** `electron-app` (7 runtime), `electron-core` (13 runtime), `electron-feature-ai` (5 runtime), `electron-feature-toast-overlay` (2 runtime), `shared-contracts` (4 runtime, 11 type-only)
- **Bu modulu kullananlar (statik import):** `electron-app` (4 runtime), `electron-feature-ai` (4 runtime), `electron-feature-native-messaging` (1 dynamic), `electron-feature-toast-overlay` (1 runtime)
- **Dosyalar:** `electron/features/ai-view/aiViewAttachLifecycle.ts`, `electron/features/ai-view/aiViewCdpImage.ts`, `electron/features/ai-view/aiViewCdpImageScripts.ts`, `electron/features/ai-view/aiViewCdpSession.ts`, `electron/features/ai-view/aiViewCdpText.ts`, `electron/features/ai-view/aiViewCdpTextScripts.ts`, `electron/features/ai-view/aiViewCdpUploads.ts`, `electron/features/ai-view/aiViewContextMenu.ts`, `electron/features/ai-view/aiViewContract.ts`, `electron/features/ai-view/aiViewEventBridge.ts`, `electron/features/ai-view/aiViewHandlers.ts`, `electron/features/ai-view/aiViewHostSync.ts`, `electron/features/ai-view/aiViewKeyboardGuard.ts`, `electron/features/ai-view/aiViewPendingClose.ts`, `electron/features/ai-view/aiViewState.ts`, `electron/features/ai-view/aiViewTargets.ts`, `electron/features/ai-view/aiWebContentsViewManager.ts`

## Automation runtime and selector engine (`electron-feature-automation`)

- **Katman:** electron-main / feature: ai
- **Sorumluluk:** Generates and injects DOM automation scripts for focusing, inserting text, clicking send, validating selectors, picking elements and runtime selector repair
- **Kapsam:** 42 dosya, 123 sembol
- **Giris noktalari:** `electron/features/automation/automationHandlers.ts`, `electron/features/automation/automationScripts.ts`, `electron/features/automation/selectorEngine/buildSelectorEngine.ts`, `electron/features/automation/lib/dom/pickerDomRuntime.ts`
- **Public API / barrel:** `electron/features/automation/automationHandlers.ts`, `electron/features/automation/automationScripts.ts`
- **Bagimli oldugu moduller (statik import):** `electron-app` (1 runtime), `electron-core` (3 runtime), `shared-contracts` (9 runtime, 12 type-only)
- **Bu modulu kullananlar (statik import):** `electron-app` (1 runtime), `electron-feature-ai` (3 runtime)
- **Dosyalar:** `electron/features/automation/` altinda 42 dosya (tam liste manifest.json files icinde)

## Loopback extension bridge (`electron-feature-native-messaging`)

- **Katman:** electron-main
- **Sorumluluk:** Loopback HTTP bridge for the Chrome extension: pairing/credentials, signed requests, profiles, presence, cookie/selector intake, broadcasts and extension bundle install/repair
- **Kapsam:** 25 dosya, 90 sembol
- **Giris noktalari:** `electron/features/native-messaging/nativeMessagingManager.ts`, `electron/features/native-messaging/nativeMessagingHandlers.ts`, `electron/features/native-messaging/nativeMessagingBridgeHandler.ts`, `electron/features/native-messaging/extensionInstaller.ts`
- **Public API / barrel:** `electron/features/native-messaging/nativeMessagingManager.ts`, `electron/features/native-messaging/nativeMessagingHandlers.ts`
- **Bagimli oldugu moduller (statik import):** `electron-app` (4 runtime), `electron-core` (13 runtime), `electron-feature-ai` (1 type-only, 3 dynamic), `electron-feature-ai-view` (1 dynamic), `electron-feature-web-session` (2 runtime), `shared-contracts` (8 runtime, 10 type-only)
- **Bu modulu kullananlar (statik import):** `electron-app` (3 runtime), `electron-feature-web-session` (1 runtime)
- **Dosyalar:** `electron/features/native-messaging/extensionBundleInspector.ts`, `electron/features/native-messaging/extensionInstaller.ts`, `electron/features/native-messaging/extensionInstallError.ts`, `electron/features/native-messaging/extensionVariant.ts`, `electron/features/native-messaging/nativeMessagingBridgeCookieHandler.ts`, `electron/features/native-messaging/nativeMessagingBridgeHandler.ts`, `electron/features/native-messaging/nativeMessagingBridgeIo.ts`, `electron/features/native-messaging/nativeMessagingBridgeRequestContext.ts`, `electron/features/native-messaging/nativeMessagingBroadcast.ts`, `electron/features/native-messaging/nativeMessagingCredentials.ts`, `electron/features/native-messaging/nativeMessagingEnvironment.ts`, `electron/features/native-messaging/nativeMessagingExtensionInfo.ts`, `electron/features/native-messaging/nativeMessagingHandlers.ts`, `electron/features/native-messaging/nativeMessagingManager.ts`, `electron/features/native-messaging/nativeMessagingOrigin.ts`, `electron/features/native-messaging/nativeMessagingPresence.ts`, `electron/features/native-messaging/nativeMessagingProfiles.ts`, `electron/features/native-messaging/nativeMessagingProfileSnapshots.ts`, `electron/features/native-messaging/nativeMessagingProfileSnapshotWriter.ts`, `electron/features/native-messaging/nativeMessagingRepairChallenges.ts`, `electron/features/native-messaging/nativeMessagingSelectionWriter.ts`, `electron/features/native-messaging/nativeMessagingServerLifecycle.ts`, `electron/features/native-messaging/nativeMessagingTypes.ts`, `electron/features/native-messaging/selectorBridge.ts`, `electron/features/native-messaging/selectorBridgeReplay.ts`

## PDF protocol service (`electron-feature-pdf`)

- **Katman:** electron-main / feature: pdf
- **Sorumluluk:** Custom local-pdf:// protocol serving allowlisted registered PDF files with byte-range support and cleanup
- **Kapsam:** 2 dosya, 10 sembol
- **Giris noktalari:** `electron/features/pdf/pdfProtocol.ts`, `electron/features/pdf/pdfStreamUtils.ts`
- **Public API / barrel:** `electron/features/pdf/pdfProtocol.ts`
- **Bagimli oldugu moduller (statik import):** `electron-app` (1 runtime), `electron-core` (5 runtime), `shared-contracts` (1 runtime)
- **Bu modulu kullananlar (statik import):** `electron-app` (1 runtime)
- **Dosyalar:** `electron/features/pdf/pdfProtocol.ts`, `electron/features/pdf/pdfStreamUtils.ts`

## Screenshot handlers (`electron-feature-screenshot`)

- **Katman:** electron-main / feature: screenshot
- **Sorumluluk:** Screen capture IPC handlers and clipboard snapshot ledger
- **Kapsam:** 2 dosya, 12 sembol
- **Giris noktalari:** `electron/features/screenshot/screenshotHandlers.ts`, `electron/features/screenshot/screenshotClipboardLedger.ts`
- **Public API / barrel:** `electron/features/screenshot/screenshotHandlers.ts`
- **Bagimli oldugu moduller (statik import):** `electron-app` (1 runtime), `electron-core` (6 runtime), `shared-contracts` (1 runtime)
- **Bu modulu kullananlar (statik import):** `electron-app` (2 runtime)
- **Dosyalar:** `electron/features/screenshot/screenshotClipboardLedger.ts`, `electron/features/screenshot/screenshotHandlers.ts`

## App settings mirror (`electron-feature-settings`)

- **Katman:** electron-main / feature: settings
- **Sorumluluk:** Main-process ConfigManager mirror for allowlisted renderer preference keys
- **Kapsam:** 1 dosya, 1 sembol
- **Giris noktalari:** `electron/features/settings/appSettingsHandlers.ts`
- **Public API / barrel:** `electron/features/settings/appSettingsHandlers.ts`
- **Bagimli oldugu moduller (statik import):** `electron-app` (1 runtime), `electron-core` (4 runtime), `shared-contracts` (2 runtime)
- **Bu modulu kullananlar (statik import):** `electron-app` (1 runtime)
- **Dosyalar:** `electron/features/settings/appSettingsHandlers.ts`

## Shell integration and open-with (`electron-feature-shell-open`)

- **Katman:** electron-main
- **Sorumluluk:** OS shell integration install/status and shell-opened PDF path parsing/delivery
- **Kapsam:** 3 dosya, 19 sembol
- **Giris noktalari:** `electron/features/shell-open/shellOpenHandlers.ts`, `electron/features/shell-open/shellIntegrationManager.ts`, `electron/features/shell-open/parseShellPdfPaths.ts`
- **Public API / barrel:** `electron/features/shell-open/shellOpenHandlers.ts`
- **Bagimli oldugu moduller (statik import):** `electron-app` (1 runtime), `electron-core` (3 runtime), `shared-contracts` (1 runtime, 1 type-only)
- **Bu modulu kullananlar (statik import):** `electron-app` (2 runtime)
- **Dosyalar:** `electron/features/shell-open/parseShellPdfPaths.ts`, `electron/features/shell-open/shellIntegrationManager.ts`, `electron/features/shell-open/shellOpenHandlers.ts`

## Native toast overlay (`electron-feature-toast-overlay`)

- **Katman:** electron-main
- **Sorumluluk:** Main-owned transparent toast overlay WebContentsView above managed remote views
- **Kapsam:** 3 dosya, 15 sembol
- **Giris noktalari:** `electron/features/toast-overlay/toastOverlayHandlers.ts`, `electron/features/toast-overlay/toastOverlayView.ts`, `electron/features/toast-overlay/toastOverlayContract.ts`
- **Public API / barrel:** `electron/features/toast-overlay/toastOverlayHandlers.ts`
- **Bagimli oldugu moduller (statik import):** `electron-app` (5 runtime), `electron-core` (3 runtime), `electron-feature-ai-view` (1 runtime), `shared-contracts` (3 runtime, 2 type-only)
- **Bu modulu kullananlar (statik import):** `electron-app` (2 runtime), `electron-feature-ai-view` (2 runtime)
- **Dosyalar:** `electron/features/toast-overlay/toastOverlayContract.ts`, `electron/features/toast-overlay/toastOverlayHandlers.ts`, `electron/features/toast-overlay/toastOverlayView.ts`

## Site session import service (`electron-feature-web-session`)

- **Katman:** electron-main
- **Sorumluluk:** Per-site Chrome session import: target derivation, switch config, cookie routing/import/wipe, locks, partitions, quarantine, list cache and IPC handlers
- **Kapsam:** 22 dosya, 93 sembol
- **Giris noktalari:** `electron/features/web-session/siteSessionHandlers.ts`, `electron/features/web-session/siteSessionService.ts`, `electron/features/web-session/siteSessionBridge.ts`, `electron/features/web-session/siteSessionImporter.ts`
- **Public API / barrel:** `electron/features/web-session/siteSessionHandlers.ts`, `electron/features/web-session/siteSessionService.ts`
- **Bagimli oldugu moduller (statik import):** `electron-app` (4 runtime), `electron-core` (17 runtime), `electron-feature-ai` (3 runtime), `electron-feature-native-messaging` (1 runtime), `shared-contracts` (9 runtime, 10 type-only)
- **Bu modulu kullananlar (statik import):** `electron-app` (2 runtime), `electron-feature-ai` (1 runtime), `electron-feature-native-messaging` (2 runtime)
- **Dosyalar:** `electron/features/web-session/siteSessionBridge.ts`, `electron/features/web-session/siteSessionBroadcast.ts`, `electron/features/web-session/siteSessionConfig.ts`, `electron/features/web-session/siteSessionCookieIdentity.ts`, `electron/features/web-session/siteSessionCookieRouter.ts`, `electron/features/web-session/siteSessionCookies.ts`, `electron/features/web-session/siteSessionCookieStore.ts`, `electron/features/web-session/siteSessionHandlers.ts`, `electron/features/web-session/siteSessionImporter.ts`, `electron/features/web-session/siteSessionListCache.ts`, `electron/features/web-session/siteSessionLock.ts`, `electron/features/web-session/siteSessionPacket.ts`, `electron/features/web-session/siteSessionPartitions.ts`, `electron/features/web-session/siteSessionQuarantine.ts`, `electron/features/web-session/siteSessionQuarantineGate.ts`, `electron/features/web-session/siteSessionRoundGuard.ts`, `electron/features/web-session/siteSessionService.ts`, `electron/features/web-session/siteSessionStatus.ts`, `electron/features/web-session/siteSessionStorage.ts`, `electron/features/web-session/siteSessionTargets.ts`, `electron/features/web-session/siteSessionViews.ts`, `electron/features/web-session/siteSessionWipe.ts`

## Electron preload bridge (`electron-preload`)

- **Katman:** electron-preload
- **Sorumluluk:** contextBridge exposure of one typed method per allowed IPC channel, payload caps and result unwrapping; separate display-media picker preload
- **Kapsam:** 3 dosya, 4 sembol
- **Giris noktalari:** `electron/preload/index.ts`, `electron/preload/typedIpcPreload.ts`, `electron/preload/displayMediaPickerPreload.ts`
- **Public API / barrel:** `electron/preload/index.ts`
- **Bagimli oldugu moduller (statik import):** `shared-contracts` (3 runtime, 2 type-only)
- **Bu modulu kullananlar (statik import):** —
- **Dosyalar:** `electron/preload/displayMediaPickerPreload.ts`, `electron/preload/index.ts`, `electron/preload/typedIpcPreload.ts`

## Electron main process tests (`electron-tests`)

- **Katman:** test
- **Sorumluluk:** Vitest Node-environment suites for Electron app, core, features and preload
- **Kapsam:** 126 dosya, 0 sembol
- **Giris noktalari:** `electron/__tests__/extensionVmHarness.ts`
- **Public API / barrel:** —
- **Bagimli oldugu moduller (statik import):** —
- **Bu modulu kullananlar (statik import):** —
- **Dosyalar:** `electron/__tests__/` altinda 126 dosya (tam liste manifest.json files icinde)

## AI feature (`feature-ai`)

- **Katman:** renderer-feature / feature: ai
- **Sorumluluk:** AI panel chrome, home page, tab strip, AI sender/pipelines and selector-repair staging on the renderer side
- **Kapsam:** 62 dosya, 192 sembol
- **Giris noktalari:** `src/features/ai/index.ts`, `src/features/ai/aiViewSurface.ts`, `src/features/ai/viewState.ts`, `src/features/ai/ui/AiViewSurface.tsx`, `src/features/ai/hooks/useAiSender.ts`
- **Public API / barrel:** `src/features/ai/index.ts`, `src/features/ai/aiViewSurface.ts`, `src/features/ai/viewState.ts`
- **Bagimli oldugu moduller (statik import):** `app-shell` (15 runtime, 6 type-only), `platform-bridge` (5 runtime), `renderer-shared` (80 runtime, 3 type-only), `shared-contracts` (4 runtime, 29 type-only, 1 dynamic)
- **Bu modulu kullananlar (statik import):** `app-shell` (6 runtime, 11 type-only, 2 dynamic), `feature-pdf` (1 runtime, 1 type-only), `feature-settings` (4 runtime, 1 type-only)
- **Dosyalar:** `src/features/ai/` altinda 62 dosya (tam liste manifest.json files icinde)

## Onboarding feature (`feature-onboarding`)

- **Katman:** renderer-feature / feature: onboarding
- **Sorumluluk:** First-run language selection dialog
- **Kapsam:** 2 dosya, 3 sembol
- **Giris noktalari:** `src/features/onboarding/index.ts`, `src/features/onboarding/ui/LanguageSelectionDialog.tsx`
- **Public API / barrel:** `src/features/onboarding/index.ts`
- **Bagimli oldugu moduller (statik import):** `app-shell` (3 runtime), `renderer-shared` (4 runtime)
- **Bu modulu kullananlar (statik import):** `app-shell` (1 dynamic)
- **Dosyalar:** `src/features/onboarding/index.ts`, `src/features/onboarding/ui/LanguageSelectionDialog.tsx`

## PDF feature (`feature-pdf`)

- **Katman:** renderer-feature / feature: pdf
- **Sorumluluk:** PDF workspace: React-free PDF.js engine, native viewer controller/layers, selection and text extraction, capture, tabs, navigation and zoom
- **Kapsam:** 110 dosya, 294 sembol
- **Giris noktalari:** `src/features/pdf/index.ts`, `src/features/pdf/viewer.ts`, `src/features/pdf/types.ts`, `src/features/pdf/engine/index.ts`, `src/features/pdf/native/useNativePdfController.ts`
- **Public API / barrel:** `src/features/pdf/index.ts`, `src/features/pdf/viewer.ts`, `src/features/pdf/types.ts`
- **Bagimli oldugu moduller (statik import):** `app-shell` (25 runtime, 3 type-only), `feature-ai` (1 runtime, 1 type-only), `platform-bridge` (2 runtime), `renderer-shared` (77 runtime), `shared-contracts` (2 runtime, 13 type-only)
- **Bu modulu kullananlar (statik import):** `app-shell` (9 runtime, 3 type-only, 1 dynamic), `renderer-shared` (1 runtime, 1 type-only, 1 dynamic)
- **Dosyalar:** `src/features/pdf/` altinda 110 dosya (tam liste manifest.json files icinde)

## Screenshot feature (`feature-screenshot`)

- **Katman:** renderer-feature / feature: screenshot
- **Sorumluluk:** Screenshot capture hook and lazy screenshot overlay tool
- **Kapsam:** 4 dosya, 4 sembol
- **Giris noktalari:** `src/features/screenshot/index.ts`, `src/features/screenshot/tool.ts`, `src/features/screenshot/ui/ScreenshotTool.tsx`
- **Public API / barrel:** `src/features/screenshot/index.ts`, `src/features/screenshot/tool.ts`
- **Bagimli oldugu moduller (statik import):** `app-shell` (1 runtime), `platform-bridge` (1 runtime), `renderer-shared` (2 runtime)
- **Bu modulu kullananlar (statik import):** `app-shell` (1 runtime, 1 dynamic)
- **Dosyalar:** `src/features/screenshot/hooks/useScreenshot.ts`, `src/features/screenshot/index.ts`, `src/features/screenshot/tool.ts`, `src/features/screenshot/ui/ScreenshotTool.tsx`

## Settings feature (`feature-settings`)

- **Katman:** renderer-feature / feature: settings
- **Sorumluluk:** Settings modal tabs: general, appearance, models/platforms, prompts, selectors, session/extension pairing, storage/cache, updates and about
- **Kapsam:** 73 dosya, 108 sembol
- **Giris noktalari:** `src/features/settings/index.ts`, `src/features/settings/ui/SettingsModal.tsx`, `src/features/settings/hooks/useSettings.ts`
- **Public API / barrel:** `src/features/settings/index.ts`
- **Bagimli oldugu moduller (statik import):** `app-shell` (28 runtime, 2 type-only), `feature-ai` (4 runtime, 1 type-only), `platform-bridge` (15 runtime), `renderer-shared` (105 runtime, 2 type-only), `shared-contracts` (10 runtime, 28 type-only)
- **Bu modulu kullananlar (statik import):** `app-shell` (1 dynamic)
- **Dosyalar:** `src/features/settings/` altinda 73 dosya (tam liste manifest.json files icinde)

## Renderer platform adapters (`platform-bridge`)

- **Katman:** renderer-platform
- **Sorumluluk:** The only renderer code that calls window.electronAPI: TanStack Query wrappers, domain API hooks and browser stub for dev:web
- **Kapsam:** 13 dosya, 49 sembol
- **Giris noktalari:** `src/platform/electron/useElectron.ts`, `src/platform/electron/createBrowserElectronApi.ts`, `src/platform/electron/webAiRegistry.ts`
- **Public API / barrel:** `src/platform/electron/useElectron.ts`, `src/platform/electron/createBrowserElectronApi.ts`, `src/platform/electron/webAiRegistry.ts`
- **Bagimli oldugu moduller (statik import):** `renderer-shared` (10 runtime), `shared-contracts` (2 runtime, 14 type-only)
- **Bu modulu kullananlar (statik import):** `app-shell` (5 runtime), `feature-ai` (5 runtime), `feature-pdf` (2 runtime), `feature-screenshot` (1 runtime), `feature-settings` (15 runtime)
- **Dosyalar:** `src/platform/electron/api/useAiApi.ts`, `src/platform/electron/api/useAutomationApi.ts`, `src/platform/electron/api/useNativeMessagingApi.ts`, `src/platform/electron/api/usePdfApi.ts`, `src/platform/electron/api/useSettingsAiApi.ts`, `src/platform/electron/api/useSettingsSystemApi.ts`, `src/platform/electron/api/useShellIntegrationApi.ts`, `src/platform/electron/api/useSiteSessionApi.ts`, `src/platform/electron/api/useSystemApi.ts`, `src/platform/electron/browserApiUtils.ts`, `src/platform/electron/createBrowserElectronApi.ts`, `src/platform/electron/useElectron.ts`, `src/platform/electron/webAiRegistry.ts`

## Project configuration (`project-config`)

- **Katman:** config
- **Sorumluluk:** Build, lint, TypeScript, test, CI, packaging, editor and security configuration
- **Kapsam:** 34 dosya, 0 sembol
- **Giris noktalari:** `package.json`, `config/dependency-cruiser.cjs`, `vite.config.mts`, `vitest.config.mts`
- **Public API / barrel:** —
- **Bagimli oldugu moduller (statik import):** —
- **Bu modulu kullananlar (statik import):** —
- **Dosyalar:** `config/`, `.github/`, `.husky/`, `.vscode/`, `installer/`, `patches/`, `security/`, `.editorconfig`, `.env.example`, `.gitattributes`, `.gitignore`, `.npmrc`, `.prettierignore`, `DESIGN.md`, `LICENSE`, `package.json`, `package-lock.json`, `tsconfig.json`, `eslint.config.mjs`, `vite.config.mts`, `vitest.config.mts` altinda 34 dosya (tam liste manifest.json files icinde)

## Renderer shared layer (`renderer-shared`)

- **Katman:** renderer-shared
- **Sorumluluk:** Shared UI primitives/icons, hooks (including aiContent controller), i18n, styles/theme tokens, Zustand stores, constants, logger and utilities
- **Kapsam:** 199 dosya, 289 sembol
- **Giris noktalari:** `src/shared/hooks/aiContent/createAiContentController.ts`, `src/shared/styles/index.css`, `src/shared/styles/modules/_theme.css`, `src/shared/i18n/i18next.ts`, `src/shared/stores/hydratePreferenceStores.ts`
- **Public API / barrel:** `src/shared/ui/components/primitives/index.ts`, `src/shared/hooks/index.ts`, `src/shared/i18n/i18next.ts`, `src/shared/stores/hydratePreferenceStores.ts`
- **Bagimli oldugu moduller (statik import):** `feature-pdf` (1 runtime, 1 type-only, 1 dynamic), `shared-contracts` (2 runtime, 11 type-only)
- **Bu modulu kullananlar (statik import):** `app-shell` (102 runtime, 3 type-only), `electron-core` (3 runtime), `feature-ai` (80 runtime, 3 type-only), `feature-onboarding` (4 runtime), `feature-pdf` (77 runtime), `feature-screenshot` (2 runtime), `feature-settings` (105 runtime, 2 type-only), `platform-bridge` (10 runtime)
- **Dosyalar:** `src/shared/` altinda 199 dosya (tam liste manifest.json files icinde)

## Renderer and architecture tests (`renderer-tests`)

- **Katman:** test
- **Sorumluluk:** Vitest suites for renderer features, shared code, platform adapters and architecture/security gates
- **Kapsam:** 315 dosya, 0 sembol
- **Giris noktalari:** `src/__tests__/setup.ts`
- **Public API / barrel:** —
- **Bagimli oldugu moduller (statik import):** —
- **Bu modulu kullananlar (statik import):** —
- **Dosyalar:** `src/__tests__/` altinda 315 dosya (tam liste manifest.json files icinde)

## Cross-process shared contracts and policies (`shared-contracts`)

- **Katman:** shared-core
- **Sorumluluk:** Platform-agnostic IPC channel names, invoke/event contract types, domain types, selector config/discovery/repair policy and limits
- **Kapsam:** 43 dosya, 293 sembol
- **Giris noktalari:** `shared/constants/ipcChannels.ts`, `shared/types/ipcContract.ts`, `shared/types/electronApi.ts`, `shared/lib/typedIpc.ts`, `shared/selectorConfig.ts`, `shared/selectorRepair/index.ts`, `shared/selectorDiscovery/index.ts`
- **Public API / barrel:** `shared/types/index.ts`, `shared/selectorRepair/index.ts`, `shared/selectorDiscovery/index.ts`, `shared/selectorConfig.ts`
- **Bagimli oldugu moduller (statik import):** —
- **Bu modulu kullananlar (statik import):** `app-shell` (2 runtime, 15 type-only), `electron-app` (4 runtime), `electron-core` (8 runtime, 3 type-only), `electron-feature-ai` (21 runtime, 28 type-only), `electron-feature-ai-view` (4 runtime, 11 type-only), `electron-feature-automation` (9 runtime, 12 type-only), `electron-feature-native-messaging` (8 runtime, 10 type-only), `electron-feature-pdf` (1 runtime), `electron-feature-screenshot` (1 runtime), `electron-feature-settings` (2 runtime), `electron-feature-shell-open` (1 runtime, 1 type-only), `electron-feature-toast-overlay` (3 runtime, 2 type-only), `electron-feature-web-session` (9 runtime, 10 type-only), `electron-preload` (3 runtime, 2 type-only), `feature-ai` (4 runtime, 29 type-only, 1 dynamic), `feature-pdf` (2 runtime, 13 type-only), `feature-settings` (10 runtime, 28 type-only), `platform-bridge` (2 runtime, 14 type-only), `renderer-shared` (2 runtime, 11 type-only)
- **Dosyalar:** `shared/` altinda 43 dosya (tam liste manifest.json files icinde)

## Repository tooling scripts (`tooling-scripts`)

- **Katman:** tooling
- **Sorumluluk:** Development, build and quality/security gate scripts invoked by npm scripts and CI
- **Kapsam:** 15 dosya, 0 sembol
- **Giris noktalari:** `scripts/dev.mjs`, `scripts/build-electron.mjs`, `scripts/check-repo-hygiene.mjs`
- **Public API / barrel:** —
- **Bagimli oldugu moduller (statik import):** —
- **Bu modulu kullananlar (statik import):** —
- **Dosyalar:** `scripts/build-electron.mjs`, `scripts/check-audit.d.mts`, `scripts/check-audit.mjs`, `scripts/check-declaration-consistency.d.mts`, `scripts/check-declaration-consistency.mjs`, `scripts/check-electron-security.d.mts`, `scripts/check-electron-security.mjs`, `scripts/check-file-sizes.mjs`, `scripts/check-repo-hygiene.mjs`, `scripts/check-semgrep.mjs`, `scripts/check-type-coverage.mjs`, `scripts/check-version-consistency.mjs`, `scripts/dev.mjs`, `scripts/ensure-electron-runtime.mjs`, `scripts/generate-extension-selector-engine.mjs`
