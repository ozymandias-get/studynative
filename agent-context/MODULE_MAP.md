# MODULE MAP

Modul sorumluluklari definitions/modules.mjs icindeki elle tutulan rehberden, iliskiler ise statik import grafiginden gelir. Modul dosyalarini listelemek icin `npm run agent:query -- module <id>`.

| Module                              | Layer             | Feature    | Sembol | Sorumluluk                                                                                                                                                                                     |
| ----------------------------------- | ----------------- | ---------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app-shell`                         | renderer-app      | —          | 0      | Composition root: bootstrap, providers, app-level effects, MainWorkspace/FocusOverlay, floating send composer, toast overlay and settings host                                                 |
| `chrome-extension`                  | extension         | —          | 0      | MV3 extension: service worker bridge client, side panel, cookie sync, Magic Selector picker and behavioral learning content scripts                                                            |
| `documentation`                     | docs              | —          | 0      | Authoritative architecture, coding standard, design system, terminology and user documentation                                                                                                 |
| `electron-app`                      | electron-main     | —          | 0      | Main entry, startup/cleanup, window creation and reveal, session partitions, CSP/renderer loading, permissions, remote content security, IPC aggregator and display media picker               |
| `electron-core`                     | electron-main     | —          | 0      | Config store, logging, CSP builder, IPC plumbing/security, cache accounting and cleanup, partition helpers, updater and system handlers (clipboard, cache, external links)                     |
| `electron-feature-ai`               | electron-main     | ai         | 0      | AI platform registry, built-in platform definitions, custom platforms, per-hostname selector/automation config persistence, sanitization and selector discovery/pick ingest                    |
| `electron-feature-ai-view`          | electron-main     | ai         | 0      | Owns every embedded remote WebContentsView: targets, attach/lifecycle, bounds sync, event bridge, contract validation, pending close, CDP text/image transfer, keyboard guard and context menu |
| `electron-feature-automation`       | electron-main     | ai         | 0      | Generates and injects DOM automation scripts for focusing, inserting text, clicking send, validating selectors, picking elements and runtime selector repair                                   |
| `electron-feature-native-messaging` | electron-main     | —          | 0      | Loopback HTTP bridge for the Chrome extension: pairing/credentials, signed requests, profiles, presence, cookie/selector intake, broadcasts and extension bundle install/repair                |
| `electron-feature-pdf`              | electron-main     | pdf        | 0      | Custom local-pdf:// protocol serving allowlisted registered PDF files with byte-range support and cleanup                                                                                      |
| `electron-feature-screenshot`       | electron-main     | screenshot | 0      | Screen capture IPC handlers and clipboard snapshot ledger                                                                                                                                      |
| `electron-feature-settings`         | electron-main     | settings   | 0      | Main-process ConfigManager mirror for allowlisted renderer preference keys                                                                                                                     |
| `electron-feature-shell-open`       | electron-main     | —          | 0      | OS shell integration install/status and shell-opened PDF path parsing/delivery                                                                                                                 |
| `electron-feature-toast-overlay`    | electron-main     | —          | 0      | Main-owned transparent toast overlay WebContentsView above managed remote views                                                                                                                |
| `electron-feature-web-session`      | electron-main     | —          | 0      | Per-site Chrome session import: target derivation, switch config, cookie routing/import/wipe, locks, partitions, quarantine, list cache and IPC handlers                                       |
| `electron-preload`                  | electron-preload  | —          | 0      | contextBridge exposure of one typed method per allowed IPC channel, payload caps and result unwrapping; separate display-media picker preload                                                  |
| `electron-tests`                    | test              | —          | 0      | Vitest Node-environment suites for Electron app, core, features and preload                                                                                                                    |
| `feature-ai`                        | renderer-feature  | ai         | 0      | AI panel chrome, home page, tab strip, AI sender/pipelines and selector-repair staging on the renderer side                                                                                    |
| `feature-onboarding`                | renderer-feature  | onboarding | 0      | First-run language selection dialog                                                                                                                                                            |
| `feature-pdf`                       | renderer-feature  | pdf        | 0      | PDF workspace: React-free PDF.js engine, native viewer controller/layers, selection and text extraction, capture, tabs, navigation and zoom                                                    |
| `feature-screenshot`                | renderer-feature  | screenshot | 0      | Screenshot capture hook and lazy screenshot overlay tool                                                                                                                                       |
| `feature-settings`                  | renderer-feature  | settings   | 0      | Settings modal tabs: general, appearance, models/platforms, prompts, selectors, session/extension pairing, storage/cache, updates and about                                                    |
| `platform-bridge`                   | renderer-platform | —          | 0      | The only renderer code that calls window.electronAPI: TanStack Query wrappers, domain API hooks and browser stub for dev:web                                                                   |
| `project-config`                    | config            | —          | 0      | Build, lint, TypeScript, test, CI, packaging, editor and security configuration                                                                                                                |
| `renderer-shared`                   | renderer-shared   | —          | 0      | Shared UI primitives/icons, hooks (including aiContent controller), i18n, styles/theme tokens, Zustand stores, constants, logger and utilities                                                 |
| `renderer-tests`                    | test              | —          | 0      | Vitest suites for renderer features, shared code, platform adapters and architecture/security gates                                                                                            |
| `shared-contracts`                  | shared-core       | —          | 0      | Platform-agnostic IPC channel names, invoke/event contract types, domain types, selector config/discovery/repair policy and limits                                                             |
| `tooling-scripts`                   | tooling           | —          | 0      | Development, build and quality/security gate scripts invoked by npm scripts and CI                                                                                                             |

## Renderer application shell (`app-shell`)

- **Sorumluluk:** Composition root: bootstrap, providers, app-level effects, MainWorkspace/FocusOverlay, floating send composer, toast overlay and settings host
- **Giris noktalari:** `src/app/main.tsx`, `src/app/App.tsx`, `src/app/providers/AppProviders.tsx`, `src/app/ui/MainWorkspace.tsx`, `src/app/ui/FocusOverlay.tsx`
- **Public API:** `src/app/App.tsx`, `src/app/providers/index.ts`, `src/app/providers/ai-context/index.ts`, `src/app/lib/settingsSync.ts`, `src/app/providers/app-tool/useAiDraftQueue.ts`
- **Bagimli oldugu moduller:** `feature-ai` (6 runtime, 11 type-only, 2 dynamic), `feature-onboarding` (1 dynamic), `feature-pdf` (11 runtime, 3 type-only, 2 dynamic), `feature-screenshot` (1 runtime, 1 dynamic), `feature-settings` (1 dynamic), `platform-bridge` (5 runtime), `renderer-shared` (111 runtime, 3 type-only), `shared-contracts` (2 runtime, 15 type-only)
- **Kullanan moduller:** `feature-ai` (16 runtime, 6 type-only), `feature-onboarding` (3 runtime), `feature-pdf` (31 runtime, 3 type-only), `feature-screenshot` (1 runtime), `feature-settings` (30 runtime, 2 type-only)

## Chrome extension (`chrome-extension`)

- **Sorumluluk:** MV3 extension: service worker bridge client, side panel, cookie sync, Magic Selector picker and behavioral learning content scripts
- **Giris noktalari:** `extensions/studynative-session-extension/manifest.json`, `extensions/studynative-session-extension/background.js`, `extensions/studynative-session-extension/sidepanel.js`, `extensions/studynative-session-extension/content/picker.js`
- **Public API:** `extensions/studynative-session-extension/manifest.json`
- **Bagimli oldugu moduller:** —
- **Kullanan moduller:** —

## Documentation (`documentation`)

- **Sorumluluk:** Authoritative architecture, coding standard, design system, terminology and user documentation
- **Giris noktalari:** `docs/ARCHITECTURE.md`, `docs/CODING_STANDARD.md`, `DESIGN.md`, `README.md`
- **Public API:** —
- **Bagimli oldugu moduller:** —
- **Kullanan moduller:** —

## Electron main process shell (`electron-app`)

- **Sorumluluk:** Main entry, startup/cleanup, window creation and reveal, session partitions, CSP/renderer loading, permissions, remote content security, IPC aggregator and display media picker
- **Giris noktalari:** `electron/app/index.ts`, `electron/app/windowManager.ts`, `electron/app/ipcHandlers.ts`, `electron/app/window/security.ts`, `electron/app/window/sessions.ts`, `electron/app/window/remoteContentSecurity.ts`, `electron/app/window/permissionPolicy.ts`
- **Public API:** `electron/app/index.ts`, `electron/app/windowManager.ts`, `electron/app/ipcHandlers.ts`
- **Bagimli oldugu moduller:** `electron-core` (24 runtime), `electron-feature-ai` (3 runtime), `electron-feature-ai-view` (4 runtime), `electron-feature-automation` (1 runtime), `electron-feature-native-messaging` (3 runtime), `electron-feature-pdf` (1 runtime), `electron-feature-screenshot` (2 runtime), `electron-feature-settings` (1 runtime), `electron-feature-shell-open` (2 runtime), `electron-feature-toast-overlay` (2 runtime), `electron-feature-web-session` (2 runtime), `shared-contracts` (4 runtime)
- **Kullanan moduller:** `electron-core` (14 runtime), `electron-feature-ai` (7 runtime), `electron-feature-ai-view` (7 runtime), `electron-feature-automation` (1 runtime), `electron-feature-native-messaging` (4 runtime), `electron-feature-pdf` (2 runtime), `electron-feature-screenshot` (1 runtime), `electron-feature-settings` (1 runtime), `electron-feature-shell-open` (1 runtime), `electron-feature-toast-overlay` (5 runtime), `electron-feature-web-session` (5 runtime)

## Electron core infrastructure (`electron-core`)

- **Sorumluluk:** Config store, logging, CSP builder, IPC plumbing/security, cache accounting and cleanup, partition helpers, updater and system handlers (clipboard, cache, external links)
- **Giris noktalari:** `electron/core/typedIpcMain.ts`, `electron/core/ipcSecurity.ts`, `electron/core/configManager.ts`, `electron/core/logger.ts`, `electron/core/cacheRegistry.ts`, `electron/core/cacheCleanup/index.ts`, `electron/core/systemHandlers/systemHandlers.ts`
- **Public API:** `electron/core/typedIpcMain.ts`, `electron/core/ipcSecurity.ts`, `electron/core/configManager.ts`, `electron/core/logger.ts`
- **Bagimli oldugu moduller:** `electron-app` (14 runtime), `electron-feature-ai` (2 runtime), `renderer-shared` (3 runtime), `shared-contracts` (8 runtime, 3 type-only)
- **Kullanan moduller:** `electron-app` (24 runtime), `electron-feature-ai` (11 runtime, 1 type-only), `electron-feature-ai-view` (17 runtime), `electron-feature-automation` (4 runtime), `electron-feature-native-messaging` (15 runtime), `electron-feature-pdf` (6 runtime), `electron-feature-screenshot` (6 runtime), `electron-feature-settings` (4 runtime), `electron-feature-shell-open` (3 runtime), `electron-feature-toast-overlay` (4 runtime), `electron-feature-web-session` (17 runtime)

## Electron AI config and registry (`electron-feature-ai`)

- **Sorumluluk:** AI platform registry, built-in platform definitions, custom platforms, per-hostname selector/automation config persistence, sanitization and selector discovery/pick ingest
- **Giris noktalari:** `electron/features/ai/aiConfigHandlers.ts`, `electron/features/ai/aiRegistryHandlers.ts`, `electron/features/ai/aiManager.ts`, `electron/features/ai/platforms/gemini.ts`
- **Public API:** `electron/features/ai/aiConfigHandlers.ts`, `electron/features/ai/aiRegistryHandlers.ts`, `electron/features/ai/aiManager.ts`
- **Bagimli oldugu moduller:** `electron-app` (7 runtime), `electron-core` (11 runtime, 1 type-only), `electron-feature-ai-view` (4 runtime), `electron-feature-automation` (3 runtime), `electron-feature-web-session` (1 runtime), `shared-contracts` (23 runtime, 29 type-only)
- **Kullanan moduller:** `electron-app` (3 runtime), `electron-core` (2 runtime), `electron-feature-ai-view` (6 runtime), `electron-feature-native-messaging` (1 type-only, 5 dynamic), `electron-feature-web-session` (3 runtime)

## Managed WebContentsView surface (`electron-feature-ai-view`)

- **Sorumluluk:** Owns every embedded remote WebContentsView: targets, attach/lifecycle, bounds sync, event bridge, contract validation, pending close, CDP text/image transfer, keyboard guard and context menu
- **Giris noktalari:** `electron/features/ai-view/aiWebContentsViewManager.ts`, `electron/features/ai-view/aiViewHandlers.ts`, `electron/features/ai-view/aiViewTargets.ts`, `electron/features/ai-view/aiViewContract.ts`, `electron/features/ai-view/aiViewEventBridge.ts`
- **Public API:** `electron/features/ai-view/aiViewHandlers.ts`, `electron/features/ai-view/aiWebContentsViewManager.ts`, `electron/features/ai-view/aiViewTargets.ts`
- **Bagimli oldugu moduller:** `electron-app` (7 runtime), `electron-core` (17 runtime), `electron-feature-ai` (6 runtime), `electron-feature-toast-overlay` (2 runtime), `shared-contracts` (7 runtime, 10 type-only)
- **Kullanan moduller:** `electron-app` (4 runtime), `electron-feature-ai` (4 runtime), `electron-feature-automation` (7 runtime), `electron-feature-native-messaging` (1 dynamic), `electron-feature-toast-overlay` (1 runtime)

## Automation runtime and selector engine (`electron-feature-automation`)

- **Sorumluluk:** Generates and injects DOM automation scripts for focusing, inserting text, clicking send, validating selectors, picking elements and runtime selector repair
- **Giris noktalari:** `electron/features/automation/automationHandlers.ts`, `electron/features/automation/automationScripts.ts`, `electron/features/automation/selectorEngine/buildSelectorEngine.ts`, `electron/features/automation/lib/dom/pickerDomRuntime.ts`
- **Public API:** `electron/features/automation/automationHandlers.ts`, `electron/features/automation/automationScripts.ts`
- **Bagimli oldugu moduller:** `electron-app` (1 runtime), `electron-core` (4 runtime), `electron-feature-ai-view` (7 runtime), `shared-contracts` (9 runtime, 12 type-only)
- **Kullanan moduller:** `electron-app` (1 runtime), `electron-feature-ai` (3 runtime)

## Loopback extension bridge (`electron-feature-native-messaging`)

- **Sorumluluk:** Loopback HTTP bridge for the Chrome extension: pairing/credentials, signed requests, profiles, presence, cookie/selector intake, broadcasts and extension bundle install/repair
- **Giris noktalari:** `electron/features/native-messaging/nativeMessagingManager.ts`, `electron/features/native-messaging/nativeMessagingHandlers.ts`, `electron/features/native-messaging/nativeMessagingBridgeHandler.ts`, `electron/features/native-messaging/extensionInstaller.ts`
- **Public API:** `electron/features/native-messaging/nativeMessagingManager.ts`, `electron/features/native-messaging/nativeMessagingHandlers.ts`
- **Bagimli oldugu moduller:** `electron-app` (4 runtime), `electron-core` (15 runtime), `electron-feature-ai` (1 type-only, 5 dynamic), `electron-feature-ai-view` (1 dynamic), `electron-feature-web-session` (3 runtime), `shared-contracts` (8 runtime, 10 type-only)
- **Kullanan moduller:** `electron-app` (3 runtime), `electron-feature-web-session` (1 runtime)

## PDF protocol service (`electron-feature-pdf`)

- **Sorumluluk:** Custom local-pdf:// protocol serving allowlisted registered PDF files with byte-range support and cleanup
- **Giris noktalari:** `electron/features/pdf/pdfProtocol.ts`, `electron/features/pdf/pdfStreamUtils.ts`
- **Public API:** `electron/features/pdf/pdfProtocol.ts`
- **Bagimli oldugu moduller:** `electron-app` (2 runtime), `electron-core` (6 runtime), `electron-feature-shell-open` (1 runtime), `shared-contracts` (1 runtime)
- **Kullanan moduller:** `electron-app` (1 runtime)

## Screenshot handlers (`electron-feature-screenshot`)

- **Sorumluluk:** Screen capture IPC handlers and clipboard snapshot ledger
- **Giris noktalari:** `electron/features/screenshot/screenshotHandlers.ts`, `electron/features/screenshot/screenshotClipboardLedger.ts`
- **Public API:** `electron/features/screenshot/screenshotHandlers.ts`
- **Bagimli oldugu moduller:** `electron-app` (1 runtime), `electron-core` (6 runtime), `shared-contracts` (1 runtime)
- **Kullanan moduller:** `electron-app` (2 runtime)

## App settings mirror (`electron-feature-settings`)

- **Sorumluluk:** Main-process ConfigManager mirror for allowlisted renderer preference keys
- **Giris noktalari:** `electron/features/settings/appSettingsHandlers.ts`
- **Public API:** `electron/features/settings/appSettingsHandlers.ts`
- **Bagimli oldugu moduller:** `electron-app` (1 runtime), `electron-core` (4 runtime), `shared-contracts` (2 runtime)
- **Kullanan moduller:** `electron-app` (1 runtime)

## Shell integration and open-with (`electron-feature-shell-open`)

- **Sorumluluk:** OS shell integration install/status and shell-opened PDF path parsing/delivery
- **Giris noktalari:** `electron/features/shell-open/shellOpenHandlers.ts`, `electron/features/shell-open/shellIntegrationManager.ts`, `electron/features/shell-open/parseShellPdfPaths.ts`
- **Public API:** `electron/features/shell-open/shellOpenHandlers.ts`
- **Bagimli oldugu moduller:** `electron-app` (1 runtime), `electron-core` (3 runtime), `shared-contracts` (1 runtime, 1 type-only)
- **Kullanan moduller:** `electron-app` (2 runtime), `electron-feature-pdf` (1 runtime)

## Native toast overlay (`electron-feature-toast-overlay`)

- **Sorumluluk:** Main-owned transparent toast overlay WebContentsView above managed remote views
- **Giris noktalari:** `electron/features/toast-overlay/toastOverlayHandlers.ts`, `electron/features/toast-overlay/toastOverlayView.ts`, `electron/features/toast-overlay/toastOverlayContract.ts`
- **Public API:** `electron/features/toast-overlay/toastOverlayHandlers.ts`
- **Bagimli oldugu moduller:** `electron-app` (5 runtime), `electron-core` (4 runtime), `electron-feature-ai-view` (1 runtime), `shared-contracts` (3 runtime, 2 type-only)
- **Kullanan moduller:** `electron-app` (2 runtime), `electron-feature-ai-view` (2 runtime)

## Site session import service (`electron-feature-web-session`)

- **Sorumluluk:** Per-site Chrome session import: target derivation, switch config, cookie routing/import/wipe, locks, partitions, quarantine, list cache and IPC handlers
- **Giris noktalari:** `electron/features/web-session/siteSessionHandlers.ts`, `electron/features/web-session/siteSessionService.ts`, `electron/features/web-session/siteSessionBridge.ts`, `electron/features/web-session/siteSessionImporter.ts`
- **Public API:** `electron/features/web-session/siteSessionHandlers.ts`, `electron/features/web-session/siteSessionService.ts`
- **Bagimli oldugu moduller:** `electron-app` (5 runtime), `electron-core` (17 runtime), `electron-feature-ai` (3 runtime), `electron-feature-native-messaging` (1 runtime), `shared-contracts` (9 runtime, 10 type-only)
- **Kullanan moduller:** `electron-app` (2 runtime), `electron-feature-ai` (1 runtime), `electron-feature-native-messaging` (3 runtime)

## Electron preload bridge (`electron-preload`)

- **Sorumluluk:** contextBridge exposure of one typed method per allowed IPC channel, payload caps and result unwrapping; separate display-media picker preload
- **Giris noktalari:** `electron/preload/index.ts`, `electron/preload/typedIpcPreload.ts`, `electron/preload/displayMediaPickerPreload.ts`
- **Public API:** `electron/preload/index.ts`
- **Bagimli oldugu moduller:** `shared-contracts` (3 runtime, 2 type-only)
- **Kullanan moduller:** —

## Electron main process tests (`electron-tests`)

- **Sorumluluk:** Vitest Node-environment suites for Electron app, core, features and preload
- **Giris noktalari:** `electron/__tests__/extensionVmHarness.ts`
- **Public API:** —
- **Bagimli oldugu moduller:** —
- **Kullanan moduller:** —

## AI feature (`feature-ai`)

- **Sorumluluk:** AI panel chrome, home page, tab strip, AI sender/pipelines and selector-repair staging on the renderer side
- **Giris noktalari:** `src/features/ai/index.ts`, `src/features/ai/aiViewSurface.ts`, `src/features/ai/viewState.ts`, `src/features/ai/ui/AiViewSurface.tsx`, `src/features/ai/hooks/useAiSender.ts`
- **Public API:** `src/features/ai/index.ts`, `src/features/ai/aiViewSurface.ts`, `src/features/ai/viewState.ts`
- **Bagimli oldugu moduller:** `app-shell` (16 runtime, 6 type-only), `platform-bridge` (5 runtime), `renderer-shared` (89 runtime, 3 type-only), `shared-contracts` (6 runtime, 29 type-only, 1 dynamic)
- **Kullanan moduller:** `app-shell` (6 runtime, 11 type-only, 2 dynamic), `feature-pdf` (1 runtime, 1 type-only), `feature-settings` (4 runtime, 1 type-only)

## Onboarding feature (`feature-onboarding`)

- **Sorumluluk:** First-run language selection dialog
- **Giris noktalari:** `src/features/onboarding/index.ts`, `src/features/onboarding/ui/LanguageSelectionDialog.tsx`
- **Public API:** `src/features/onboarding/index.ts`
- **Bagimli oldugu moduller:** `app-shell` (3 runtime), `renderer-shared` (7 runtime)
- **Kullanan moduller:** `app-shell` (1 dynamic)

## PDF feature (`feature-pdf`)

- **Sorumluluk:** PDF workspace: React-free PDF.js engine, native viewer controller/layers, selection and text extraction, capture, tabs, navigation and zoom
- **Giris noktalari:** `src/features/pdf/index.ts`, `src/features/pdf/viewer.ts`, `src/features/pdf/types.ts`, `src/features/pdf/engine/index.ts`, `src/features/pdf/native/useNativePdfController.ts`
- **Public API:** `src/features/pdf/index.ts`, `src/features/pdf/viewer.ts`, `src/features/pdf/types.ts`
- **Bagimli oldugu moduller:** `app-shell` (31 runtime, 3 type-only), `feature-ai` (1 runtime, 1 type-only), `platform-bridge` (2 runtime), `renderer-shared` (86 runtime), `shared-contracts` (2 runtime, 13 type-only)
- **Kullanan moduller:** `app-shell` (11 runtime, 3 type-only, 2 dynamic), `renderer-shared` (1 runtime, 1 type-only, 2 dynamic)

## Screenshot feature (`feature-screenshot`)

- **Sorumluluk:** Screenshot capture hook and lazy screenshot overlay tool
- **Giris noktalari:** `src/features/screenshot/index.ts`, `src/features/screenshot/tool.ts`, `src/features/screenshot/ui/ScreenshotTool.tsx`
- **Public API:** `src/features/screenshot/index.ts`, `src/features/screenshot/tool.ts`
- **Bagimli oldugu moduller:** `app-shell` (1 runtime), `platform-bridge` (1 runtime), `renderer-shared` (3 runtime)
- **Kullanan moduller:** `app-shell` (1 runtime, 1 dynamic)

## Settings feature (`feature-settings`)

- **Sorumluluk:** Settings modal tabs: general, appearance, models/platforms, prompts, selectors, session/extension pairing, storage/cache, updates and about
- **Giris noktalari:** `src/features/settings/index.ts`, `src/features/settings/ui/SettingsModal.tsx`, `src/features/settings/hooks/useSettings.ts`
- **Public API:** `src/features/settings/index.ts`
- **Bagimli oldugu moduller:** `app-shell` (30 runtime, 2 type-only), `feature-ai` (4 runtime, 1 type-only), `platform-bridge` (15 runtime), `renderer-shared` (117 runtime, 2 type-only), `shared-contracts` (10 runtime, 28 type-only)
- **Kullanan moduller:** `app-shell` (1 dynamic)

## Renderer platform adapters (`platform-bridge`)

- **Sorumluluk:** The only renderer code that calls window.electronAPI: TanStack Query wrappers, domain API hooks and browser stub for dev:web
- **Giris noktalari:** `src/platform/electron/useElectron.ts`, `src/platform/electron/createBrowserElectronApi.ts`, `src/platform/electron/webAiRegistry.ts`
- **Public API:** `src/platform/electron/useElectron.ts`, `src/platform/electron/createBrowserElectronApi.ts`, `src/platform/electron/webAiRegistry.ts`
- **Bagimli oldugu moduller:** `renderer-shared` (11 runtime), `shared-contracts` (2 runtime, 14 type-only)
- **Kullanan moduller:** `app-shell` (5 runtime), `feature-ai` (5 runtime), `feature-pdf` (2 runtime), `feature-screenshot` (1 runtime), `feature-settings` (15 runtime)

## Project configuration (`project-config`)

- **Sorumluluk:** Build, lint, TypeScript, test, CI, packaging, editor and security configuration
- **Giris noktalari:** `package.json`, `config/dependency-cruiser.cjs`, `vite.config.mts`, `vitest.config.mts`
- **Public API:** —
- **Bagimli oldugu moduller:** —
- **Kullanan moduller:** —

## Renderer shared layer (`renderer-shared`)

- **Sorumluluk:** Shared UI primitives/icons, hooks (including aiContent controller), i18n, styles/theme tokens, Zustand stores, constants, logger and utilities
- **Giris noktalari:** `src/shared/hooks/aiContent/createAiContentController.ts`, `src/shared/styles/index.css`, `src/shared/styles/modules/_theme.css`, `src/shared/i18n/i18next.ts`, `src/shared/stores/hydratePreferenceStores.ts`
- **Public API:** `src/shared/ui/components/primitives/index.ts`, `src/shared/hooks/index.ts`, `src/shared/i18n/i18next.ts`, `src/shared/stores/hydratePreferenceStores.ts`
- **Bagimli oldugu moduller:** `feature-pdf` (1 runtime, 1 type-only, 2 dynamic), `shared-contracts` (2 runtime, 12 type-only)
- **Kullanan moduller:** `app-shell` (111 runtime, 3 type-only), `electron-core` (3 runtime), `feature-ai` (89 runtime, 3 type-only), `feature-onboarding` (7 runtime), `feature-pdf` (86 runtime), `feature-screenshot` (3 runtime), `feature-settings` (117 runtime, 2 type-only), `platform-bridge` (11 runtime)

## Renderer and architecture tests (`renderer-tests`)

- **Sorumluluk:** Vitest suites for renderer features, shared code, platform adapters and architecture/security gates
- **Giris noktalari:** `src/__tests__/setup.ts`
- **Public API:** —
- **Bagimli oldugu moduller:** —
- **Kullanan moduller:** —

## Cross-process shared contracts and policies (`shared-contracts`)

- **Sorumluluk:** Platform-agnostic IPC channel names, invoke/event contract types, domain types, selector config/discovery/repair policy and limits
- **Giris noktalari:** `shared/constants/ipcChannels.ts`, `shared/types/ipcContract.ts`, `shared/types/electronApi.ts`, `shared/lib/typedIpc.ts`, `shared/selectorConfig.ts`, `shared/selectorRepair/index.ts`, `shared/selectorDiscovery/index.ts`
- **Public API:** `shared/types/index.ts`, `shared/selectorRepair/index.ts`, `shared/selectorDiscovery/index.ts`, `shared/selectorConfig.ts`
- **Bagimli oldugu moduller:** —
- **Kullanan moduller:** `app-shell` (2 runtime, 15 type-only), `electron-app` (4 runtime), `electron-core` (8 runtime, 3 type-only), `electron-feature-ai` (23 runtime, 29 type-only), `electron-feature-ai-view` (7 runtime, 10 type-only), `electron-feature-automation` (9 runtime, 12 type-only), `electron-feature-native-messaging` (8 runtime, 10 type-only), `electron-feature-pdf` (1 runtime), `electron-feature-screenshot` (1 runtime), `electron-feature-settings` (2 runtime), `electron-feature-shell-open` (1 runtime, 1 type-only), `electron-feature-toast-overlay` (3 runtime, 2 type-only), `electron-feature-web-session` (9 runtime, 10 type-only), `electron-preload` (3 runtime, 2 type-only), `feature-ai` (6 runtime, 29 type-only, 1 dynamic), `feature-pdf` (2 runtime, 13 type-only), `feature-settings` (10 runtime, 28 type-only), `platform-bridge` (2 runtime, 14 type-only), `renderer-shared` (2 runtime, 12 type-only)

## Repository tooling scripts (`tooling-scripts`)

- **Sorumluluk:** Development, build and quality/security gate scripts invoked by npm scripts and CI
- **Giris noktalari:** `scripts/dev.mjs`, `scripts/build-electron.mjs`, `scripts/check-repo-hygiene.mjs`
- **Public API:** —
- **Bagimli oldugu moduller:** —
- **Kullanan moduller:** —
