# ENTRY POINTS

Kaynak koddan dogrulanmis giris noktalari ve calisma akislari. Dosya yollari repo-relative'dir.

## Giris noktalari

| Ad                                      | Tur         | Dosya / sembol                                                                          | Not                                                                                                                                                                                 |
| --------------------------------------- | ----------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Renderer bootstrap                      | bootstrap   | `src/app/main.tsx`                                                                      | Normalizes platform chrome, hydrates settings/preference stores before React mount, installs settings sync/error reporting, renders AppProviders or BrowserFallback/ToastOverlayApp |
| React application root                  | root        | `src/app/App.tsx` / `App`                                                               | Composes AppEffects, MainWorkspace/FocusOverlay, AiDraftLayer, AiSendComposer and capture/settings hosts                                                                            |
| Toast overlay renderer document         | root        | `src/app/toast-overlay/ToastOverlayApp.tsx` / `ToastOverlayApp`                         | Rendered in the separate toastOverlay document loaded by the main-process overlay view                                                                                              |
| Electron main process                   | main        | `electron/app/index.ts`                                                                 | Resolves user-data profile, registers single-instance/shell handling, initializes logger/handlers/protocol/native messaging, starts cache scheduler, creates main window            |
| Window creation                         | main-window | `electron/app/windowManager.ts` / `createWindow`                                        | Loads persisted bounds, hardens webContents, sets reveal timing, loads renderer and persists state on close                                                                         |
| IPC handler aggregator                  | ipc         | `electron/app/ipcHandlers.ts` / `registerGeneralHandlers`                               | Registers all domain handlers once; only typedIpcMain calls ipcMain.handle                                                                                                          |
| Preload bridge                          | preload     | `electron/preload/index.ts`                                                             | Exposes typed ElectronApi on window.electronAPI; one explicit method per channel                                                                                                    |
| Display media picker preload            | preload     | `electron/preload/displayMediaPickerPreload.ts`                                         | Per-window preload for the screen-source picker with per-instance channel names                                                                                                     |
| PDF loading (protocol)                  | pdf         | `electron/features/pdf/pdfProtocol.ts` / `registerPdfProtocol`                          | local-pdf:// allowlist/registry protocol with byte-range serving                                                                                                                    |
| PDF viewer controller                   | pdf         | `src/features/pdf/native/useNativePdfController.ts` / `useNativePdfController`          | Orders engine → document → capture → render → text/annotation/search hooks                                                                                                          |
| AI view lifecycle (main)                | ai-view     | `electron/features/ai-view/aiWebContentsViewManager.ts`                                 | Creates, bounds, tracks and destroys every managed WebContentsView                                                                                                                  |
| AI view lifecycle (renderer controller) | ai-view     | `src/shared/hooks/aiContent/createAiContentController.ts` / `createAiContentController` | Renderer-side typed controller caching URL/loading state and issuing AI_VIEW_* IPC calls                                                                                            |
| Automation script generation            | automation  | `electron/features/automation/automationHandlers.ts` / `registerAutomationHandlers`     | Handles GET_AUTOMATION_SCRIPTS and generated script variants for managed views                                                                                                      |
| Extension integration (main bridge)     | extension   | `electron/features/native-messaging/nativeMessagingManager.ts`                          | Starts loopback bridge, serves signed extension requests and browser install/pairing state                                                                                          |
| Settings persistence (renderer mirror)  | settings    | `src/app/lib/settingsSync.ts` / `installSettingsSync`                                   | Mirrors allowlisted localStorage keys to main and hydrates before mount                                                                                                             |
| Settings persistence (main store)       | settings    | `electron/features/settings/appSettingsHandlers.ts` / `registerAppSettingsHandlers`     | ConfigManager-backed app_settings.json IPC handlers with allowlist and trusted sender check                                                                                         |

## Komutlar (package.json)

| Komut                             | Gorev                                              |
| --------------------------------- | -------------------------------------------------- |
| `npm run dev`                     | Vite dev server + Electron gelistirme akisi        |
| `npm run build`                   | TypeScript projeleri + Electron renderer + backend |
| `npm run build:renderer:electron` | Electron icin Vite renderer build                  |
| `npm run build:backend`           | Electron main/preload TypeScript + preload bundle  |
| `npm run build:web`               | Web renderer build                                 |
| `npm test`                        | Vitest tum projeler                                |
| `npm run test:coverage`           | Vitest + coverage esikleri                         |
| `npm run typecheck`               | tsc -b (app/node/node.test)                        |
| `npm run lint`                    | ESLint --max-warnings=0                            |
| `npm run format:check`            | Prettier kontrolu                                  |
| `npm run analyze:architecture`    | dependency-cruiser mimari sinir denetimi           |
| `npm run ci:check-hygiene`        | Repo hijyen denetimi                               |
| `npm run agent:generate`          | Agent context indekslerini uretir                  |
| `npm run agent:check`             | Agent context indekslerini dogrular                |

## Calisma akislari

Asagidaki akislar gercek kaynak koddaki cagri zincirlerinden ozetlenmistir; her adim ilgili dosya/sembolle eslesir.

### Ayarları başlangıçta yükleme / değiştirme

```text
Renderer bootstrap (src/app/main.tsx)
  -> settingsSync hydrate/mirror (src/app/lib/settingsSync.ts)
  -> Platform API/queries (src/platform/electron/api/useSettingsSystemApi.ts)
  -> Preload typedInvoke (electron/preload/index.ts)
  -> IPC handler (trusted sender) (electron/features/settings/appSettingsHandlers.ts)
  -> ConfigManager JSON store (electron/core/configManager.ts)
```

### PDF açma ve görüntüleme

```text
PDF open actions (src/features/pdf/hooks/usePdfOpenActions.ts)
  -> Platform PDF API (src/platform/electron/api/usePdfApi.ts)
  -> Main PDF protocol (electron/features/pdf/pdfProtocol.ts)
  -> Renderer viewer controller (src/features/pdf/native/useNativePdfController.ts)
  -> PDF engine document manager (src/features/pdf/engine/documentManager.ts)
  -> PDF.js worker/dist (src/features/pdf/engine/pdfWorker.ts)
```

### Seçili metni AI composer/draft akışına aktarma

```text
Selection hook (src/features/pdf/hooks/usePdfSelection.ts)
  -> Text pipeline/serialization (src/features/pdf/text/pdfTextPipeline.ts)
  -> Draft queue (app) (src/app/providers/app-tool/useAiDraftQueue.ts)
  -> Bulk send planning (src/app/providers/ai/bulkSendPlan.ts)
  -> Draft send orchestration (src/app/providers/app-tool/useDraftSendOrchestration.ts)
  -> AI sender pipeline (src/features/ai/lib/send/textSendPipeline.ts)
  -> AI view CDP/script via IPC (electron/features/ai-view/aiViewHandlers.ts)
  -> Managed WebContentsView (electron/features/ai-view/aiWebContentsViewManager.ts)
```

### AI sekmesi oluşturma / uyutma / kapatma

```text
AI tab state (src/app/providers/ai/useAiTabs.ts)
  -> Content controller (src/shared/hooks/aiContent/createAiContentController.ts)
  -> Managed view lifecycle reconciliation (src/shared/hooks/aiContent/managedViewLifecycle.ts)
  -> AI view handlers/targets (electron/features/ai-view/aiViewHandlers.ts)
  -> WebContentsView manager (electron/features/ai-view/aiWebContentsViewManager.ts)
  -> Pending close/destroy (electron/features/ai-view/aiViewPendingClose.ts)
```

### Chrome eklentisinden site oturumu içe aktarma

```text
Extension service worker + cookie sync (extensions/studynative-session-extension/lib/cookieSync.js)
  -> Main loopback bridge handler (electron/features/native-messaging/nativeMessagingBridgeCookieHandler.ts)
  -> Web-session bridge/cookie router (electron/features/web-session/siteSessionBridge.ts)
  -> Site session importer (partition cookies) (electron/features/web-session/siteSessionImporter.ts)
  -> Settings siteSessions UI (src/features/settings/ui/siteSessions/useSiteSessionsState.ts)
```

### Screenshot alma ve clipboard akışı

```text
Screenshot hook (src/features/screenshot/hooks/useScreenshot.ts)
  -> Screenshot pipeline (app) (src/app/providers/app-tool/useScreenshotPipeline.ts)
  -> Platform API (src/platform/electron/api/useSystemApi.ts)
  -> Main screenshot handlers (electron/features/screenshot/screenshotHandlers.ts)
  -> Clipboard ledger (electron/features/screenshot/screenshotClipboardLedger.ts)
```

### PDF sayfa görüntüsü (capture) üretimi

```text
Active document registry (src/features/pdf/lib/activePdfDocumentRegistry.ts)
  -> Capture hooks (src/features/pdf/capture/usePdfCaptureActions.ts)
  -> Render page fallback (src/features/pdf/lib/renderPageToImage.ts)
  -> Engine capture adapter (src/features/pdf/engine/captureDocument.ts)
```
