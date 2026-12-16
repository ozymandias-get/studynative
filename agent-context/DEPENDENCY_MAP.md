# DEPENDENCY MAP

Statik bagimliliklar TypeScript AST uzerinden `import`, `import type`, `export ... from` ve dinamik `import()` ifadelerinden cikarilir. Mimari kisitlar `config/dependency-cruiser.cjs` dosyasindaki kurallarla uygulanir; bu harita mevcut mimariyi degistirmez, yalnizca gorunur kilar.

## Katman ve sinir kurallari

| Kural                          | Anlami                                                                         | Kaynak                          |
| ------------------------------ | ------------------------------------------------------------------------------ | ------------------------------- |
| `no-circular`                  | First-party kodda dongusel bagimlilik yok                                      | `config/dependency-cruiser.cjs` |
| `no-unresolved-first-party`    | First-party alias importlari cozulmeli                                         | `config/dependency-cruiser.cjs` |
| `no-cross-feature-internals:*` | Feature baska feature alt klasorlerine erisemez; sadece `@features/<x>` barrel | `config/dependency-cruiser.cjs` |
| `app-no-feature-internals`     | app/shared sadece barrel veya onayli sub-entrypoint kullanabilir               | `config/dependency-cruiser.cjs` |
| `shared-no-app`                | src/shared, src/app katmanina bagimli olamaz                                   | `config/dependency-cruiser.cjs` |
| `shared-core-no-electron`      | shared/ Electron import edemez                                                 | `config/dependency-cruiser.cjs` |
| `renderer-no-electron-direct`  | Renderer dogrudan electron import edemez; @platform/electron seam              | `config/dependency-cruiser.cjs` |
| `electron-no-renderer`         | Electron main renderer katmanina bagimli olamaz (logger/formatUtils istisna)   | `config/dependency-cruiser.cjs` |
| `no-nodejs-from-browser`       | Renderer Node.js built-in import edemez (testler haric)                        | `config/dependency-cruiser.cjs` |

## Public feature entrypoints

Feature disindan erisim `@features/<feature>` barrel veya su bes onayli sub-entrypoint ile sinirlidir:

- `ai/aiViewSurface`
- `ai/viewState`
- `pdf/viewer`
- `pdf/types`
- `screenshot/tool`

## Bagimlilik turleri

| Tur            | Kenar | Aciklama                            |
| -------------- | ----- | ----------------------------------- |
| Gerçek import  | 1625  | Deger importu (runtime)             |
| Type-only      | 503   | Yalnizca tip; runtime maliyeti yok  |
| Re-export      | 123   | Barrel `export ... from` baglantisi |
| Dynamic import | 28    | Lazy `import()` chunk baglantisi    |
| Toplam         | 2279  | First-party cozumlenmis kenarlar    |

## Moduller arasi kenarlar

| Yon                                                                 | Kenar |
| ------------------------------------------------------------------- | ----- |
| `feature-settings -> renderer-shared`                               | 107   |
| `app-shell -> renderer-shared`                                      | 105   |
| `feature-ai -> renderer-shared`                                     | 83    |
| `feature-pdf -> renderer-shared`                                    | 77    |
| `electron-feature-ai -> shared-contracts`                           | 49    |
| `feature-settings -> shared-contracts`                              | 38    |
| `feature-ai -> shared-contracts`                                    | 34    |
| `feature-settings -> app-shell`                                     | 30    |
| `feature-pdf -> app-shell`                                          | 28    |
| `electron-app -> electron-core`                                     | 21    |
| `electron-feature-automation -> shared-contracts`                   | 21    |
| `feature-ai -> app-shell`                                           | 21    |
| `app-shell -> feature-ai`                                           | 19    |
| `electron-feature-web-session -> shared-contracts`                  | 19    |
| `electron-feature-native-messaging -> shared-contracts`             | 18    |
| `app-shell -> shared-contracts`                                     | 17    |
| `electron-feature-web-session -> electron-core`                     | 17    |
| `platform-bridge -> shared-contracts`                               | 16    |
| `electron-feature-ai-view -> shared-contracts`                      | 15    |
| `feature-pdf -> shared-contracts`                                   | 15    |
| `feature-settings -> platform-bridge`                               | 15    |
| `app-shell -> feature-pdf`                                          | 13    |
| `electron-core -> electron-app`                                     | 13    |
| `electron-feature-ai-view -> electron-core`                         | 13    |
| `electron-feature-native-messaging -> electron-core`                | 13    |
| `renderer-shared -> shared-contracts`                               | 13    |
| `electron-feature-ai -> electron-core`                              | 12    |
| `electron-core -> shared-contracts`                                 | 11    |
| `platform-bridge -> renderer-shared`                                | 10    |
| `electron-feature-ai -> electron-app`                               | 7     |
| `electron-feature-ai-view -> electron-app`                          | 7     |
| `electron-feature-screenshot -> electron-core`                      | 6     |
| `app-shell -> platform-bridge`                                      | 5     |
| `electron-feature-ai-view -> electron-feature-ai`                   | 5     |
| `electron-feature-pdf -> electron-core`                             | 5     |
| `electron-feature-toast-overlay -> electron-app`                    | 5     |
| `electron-feature-toast-overlay -> shared-contracts`                | 5     |
| `electron-preload -> shared-contracts`                              | 5     |
| `feature-ai -> platform-bridge`                                     | 5     |
| `feature-settings -> feature-ai`                                    | 5     |
| `electron-app -> electron-feature-ai-view`                          | 4     |
| `electron-app -> shared-contracts`                                  | 4     |
| `electron-feature-ai -> electron-feature-ai-view`                   | 4     |
| `electron-feature-native-messaging -> electron-app`                 | 4     |
| `electron-feature-native-messaging -> electron-feature-ai`          | 4     |
| `electron-feature-settings -> electron-core`                        | 4     |
| `electron-feature-web-session -> electron-app`                      | 4     |
| `feature-onboarding -> renderer-shared`                             | 4     |
| `electron-app -> electron-feature-ai`                               | 3     |
| `electron-app -> electron-feature-native-messaging`                 | 3     |
| `electron-core -> renderer-shared`                                  | 3     |
| `electron-feature-ai -> electron-feature-automation`                | 3     |
| `electron-feature-automation -> electron-core`                      | 3     |
| `electron-feature-shell-open -> electron-core`                      | 3     |
| `electron-feature-toast-overlay -> electron-core`                   | 3     |
| `electron-feature-web-session -> electron-feature-ai`               | 3     |
| `feature-onboarding -> app-shell`                                   | 3     |
| `renderer-shared -> feature-pdf`                                    | 3     |
| `app-shell -> feature-screenshot`                                   | 2     |
| `electron-app -> electron-feature-screenshot`                       | 2     |
| `electron-app -> electron-feature-shell-open`                       | 2     |
| `electron-app -> electron-feature-toast-overlay`                    | 2     |
| `electron-app -> electron-feature-web-session`                      | 2     |
| `electron-core -> electron-feature-ai`                              | 2     |
| `electron-feature-ai-view -> electron-feature-toast-overlay`        | 2     |
| `electron-feature-native-messaging -> electron-feature-web-session` | 2     |
| `electron-feature-settings -> shared-contracts`                     | 2     |
| `electron-feature-shell-open -> shared-contracts`                   | 2     |
| `feature-pdf -> feature-ai`                                         | 2     |
| `feature-pdf -> platform-bridge`                                    | 2     |
| `feature-screenshot -> renderer-shared`                             | 2     |
| `app-shell -> feature-onboarding`                                   | 1     |
| `app-shell -> feature-settings`                                     | 1     |
| `electron-app -> electron-feature-automation`                       | 1     |
| `electron-app -> electron-feature-pdf`                              | 1     |
| `electron-app -> electron-feature-settings`                         | 1     |
| `electron-feature-ai -> electron-feature-web-session`               | 1     |
| `electron-feature-automation -> electron-app`                       | 1     |
| `electron-feature-native-messaging -> electron-feature-ai-view`     | 1     |
| `electron-feature-pdf -> electron-app`                              | 1     |
| `electron-feature-pdf -> shared-contracts`                          | 1     |
| `electron-feature-screenshot -> electron-app`                       | 1     |
| `electron-feature-screenshot -> shared-contracts`                   | 1     |
| `electron-feature-settings -> electron-app`                         | 1     |
| `electron-feature-shell-open -> electron-app`                       | 1     |
| `electron-feature-toast-overlay -> electron-feature-ai-view`        | 1     |
| `electron-feature-web-session -> electron-feature-native-messaging` | 1     |
| `feature-screenshot -> app-shell`                                   | 1     |
| `feature-screenshot -> platform-bridge`                             | 1     |

## Dinamik (lazy) importlar

| From                                                       | To                                                      | Specifier                                |
| ---------------------------------------------------------- | ------------------------------------------------------- | ---------------------------------------- |
| `electron/core/cacheMonitor.ts`                            | `electron/core/cacheRegistry.ts`                        | `./cacheRegistry.js`                     |
| `electron/core/cacheMonitor.ts`                            | `electron/core/smartCachePolicy.ts`                     | `./smartCachePolicy.js`                  |
| `electron/features/native-messaging/selectorBridge.ts`     | `electron/features/ai-view/aiWebContentsViewManager.ts` | `../ai-view/aiWebContentsViewManager.js` |
| `electron/features/native-messaging/selectorBridge.ts`     | `electron/features/ai/aiConfigHandlers.ts`              | `../ai/aiConfigHandlers.js`              |
| `electron/features/native-messaging/selectorBridge.ts`     | `electron/features/ai/selectorIngest.ts`                | `../ai/selectorIngest.js`                |
| `electron/features/native-messaging/selectorBridge.ts`     | `electron/features/ai/selectorTargets.ts`               | `../ai/selectorTargets.js`               |
| `src/app/App.tsx`                                          | `src/app/ui/AiDraftLayer.tsx`                           | `@app/ui/AiDraftLayer`                   |
| `src/app/App.tsx`                                          | `src/app/ui/AiSendComposer.tsx`                         | `@app/ui/AiSendComposer`                 |
| `src/app/App.tsx`                                          | `src/app/ui/CaptureChoiceMenu.tsx`                      | `@app/ui/CaptureChoiceMenu`              |
| `src/app/App.tsx`                                          | `src/app/ui/FocusOverlay.tsx`                           | `@app/ui/FocusOverlay`                   |
| `src/app/App.tsx`                                          | `src/features/onboarding/index.ts`                      | `@features/onboarding`                   |
| `src/app/App.tsx`                                          | `src/features/screenshot/tool.ts`                       | `@features/screenshot/tool`              |
| `src/app/ui/focus/FocusPdfBody.tsx`                        | `src/features/pdf/viewer.ts`                            | `@features/pdf/viewer`                   |
| `src/app/ui/FocusOverlay.tsx`                              | `src/features/ai/aiViewSurface.ts`                      | `@features/ai/aiViewSurface`             |
| `src/app/ui/MainWorkspace.tsx`                             | `src/features/ai/aiViewSurface.ts`                      | `@features/ai/aiViewSurface`             |
| `src/app/ui/SettingsModalHost.tsx`                         | `src/features/settings/index.ts`                        | `@features/settings`                     |
| `src/features/ai/hooks/useAiSender.ts`                     | `src/features/ai/lib/send/imageSendPipeline.ts`         | `../lib/send/imageSendPipeline`          |
| `src/features/ai/hooks/useAiSender.ts`                     | `src/features/ai/lib/send/textSendPipeline.ts`          | `../lib/send/textSendPipeline`           |
| `src/features/ai/lib/aiSenderSupport.ts`                   | `shared/lib/errorClassifier.ts`                         | `@shared-core/lib/errorClassifier`       |
| `src/features/ai/ui/AiSession.tsx`                         | `src/features/ai/ui/AiErrorView.tsx`                    | `./AiErrorView`                          |
| `src/features/ai/ui/AiViewSurface.tsx`                     | `src/features/ai/ui/AiHomePage.tsx`                     | `./AiHomePage`                           |
| `src/features/pdf/capture/usePdfCaptureActions.ts`         | `src/features/pdf/lib/renderPageToImage.ts`             | `../lib/renderPageToImage`               |
| `src/features/settings/ui/modal/settingsTabComponents.tsx` | `src/features/settings/ui/AboutTab.tsx`                 | `../AboutTab`                            |
| `src/features/settings/ui/modal/settingsTabComponents.tsx` | `src/features/settings/ui/AiLifecycleTab.tsx`           | `../AiLifecycleTab`                      |
| `src/features/settings/ui/modal/settingsTabComponents.tsx` | `src/features/settings/ui/GeneralTab.tsx`               | `../GeneralTab`                          |
| `src/features/settings/ui/modal/settingsTabComponents.tsx` | `src/features/settings/ui/ModelsTab.tsx`                | `../ModelsTab`                           |
| `src/features/settings/ui/modal/settingsTabComponents.tsx` | `src/features/settings/ui/PromptsTab.tsx`               | `../PromptsTab`                          |
| `src/shared/ui/layout/LeftPanel.tsx`                       | `src/features/pdf/viewer.ts`                            | `@features/pdf/viewer`                   |

## IPC uzerinden kurulan iliskiler

`shared/constants/ipcChannels.ts` icinde **67** kanal tanimli. Asagidaki tablo her kanalin statik olarak bulunan referans dosya sayisini gosterir; tam `referencedBy` listesi `manifest.json` (`ipcChannels`) icindedir. IPC iliskisi dogrudan import degildir.

| Channel key                               | Value                                     | Referans dosya |
| ----------------------------------------- | ----------------------------------------- | -------------- |
| `ADD_CUSTOM_AI`                           | `add-custom-ai`                           | 3              |
| `AI_CONFIG_CHANGED`                       | `ai-config-changed`                       | 4              |
| `AI_SELECTOR_DISCOVER`                    | `ai-selector-discover`                    | 3              |
| `AI_VIEW_ATTACH`                          | `ai-view-attach`                          | 3              |
| `AI_VIEW_CDP_INSERT_TEXT`                 | `ai-view-cdp-insert-text`                 | 4              |
| `AI_VIEW_CDP_RELEASE_UPLOAD`              | `ai-view-cdp-release-upload`              | 3              |
| `AI_VIEW_CDP_SET_IMAGE`                   | `ai-view-cdp-set-image`                   | 4              |
| `AI_VIEW_DESTROY`                         | `ai-view-destroy`                         | 3              |
| `AI_VIEW_DETACH`                          | `ai-view-detach`                          | 3              |
| `AI_VIEW_EVENT`                           | `ai-view-event`                           | 3              |
| `AI_VIEW_EXECUTE_SCRIPT`                  | `ai-view-execute-script`                  | 3              |
| `AI_VIEW_FOCUS`                           | `ai-view-focus`                           | 3              |
| `AI_VIEW_GET_URL`                         | `ai-view-get-url`                         | 3              |
| `AI_VIEW_INSERT_TEXT`                     | `ai-view-insert-text`                     | 3              |
| `AI_VIEW_LOAD_URL`                        | `ai-view-load-url`                        | 3              |
| `AI_VIEW_NAVIGATE`                        | `ai-view-navigate`                        | 3              |
| `AI_VIEW_PASTE`                           | `ai-view-paste`                           | 3              |
| `AI_VIEW_RELOAD`                          | `ai-view-reload`                          | 3              |
| `AI_VIEW_SEND_INPUT_EVENT`                | `ai-view-send-input-event`                | 3              |
| `AI_VIEW_SYNC_HOST`                       | `ai-view-sync-host`                       | 3              |
| `CACHE_INFO`                              | `cache-info`                              | 4              |
| `CAPTURE_SCREEN`                          | `capture-screen`                          | 3              |
| `CHECK_FOR_UPDATES`                       | `check-for-updates`                       | 3              |
| `CLEAR_AI_MODEL_DATA`                     | `clear-ai-model-data`                     | 3              |
| `CLEAR_CACHE`                             | `clear-cache`                             | 3              |
| `COPY_IMAGE`                              | `copy-image-to-clipboard`                 | 4              |
| `COPY_TEXT`                               | `copy-text-to-clipboard`                  | 3              |
| `DELETE_AI_CONFIG`                        | `delete-ai-config`                        | 3              |
| `DELETE_CUSTOM_AI`                        | `delete-custom-ai`                        | 3              |
| `GET_AI_CONFIG`                           | `get-ai-config`                           | 3              |
| `GET_AI_REGISTRY`                         | `get-ai-registry`                         | 3              |
| `GET_APP_SETTINGS`                        | `get-app-settings`                        | 3              |
| `GET_APP_VERSION`                         | `get-app-version`                         | 3              |
| `GET_AUTOMATION_SCRIPTS`                  | `get-automation-scripts`                  | 3              |
| `GET_PDF_STREAM_URL`                      | `get-pdf-stream-url`                      | 3              |
| `LOGGER_LOG`                              | `logger:log`                              | 3              |
| `NATIVE_MESSAGING_EXTENSION_CONNECTED`    | `native-messaging-extension-connected`    | 3              |
| `NATIVE_MESSAGING_EXTENSION_DISCONNECTED` | `native-messaging-extension-disconnected` | 3              |
| `NATIVE_MESSAGING_EXTENSION_INSTALL`      | `native-messaging-extension-install`      | 3              |
| `NATIVE_MESSAGING_PAIRING_CODE`           | `native-messaging-pairing-code`           | 3              |
| `NATIVE_MESSAGING_REMOVE_PROFILE`         | `native-messaging-remove-profile`         | 3              |
| `NATIVE_MESSAGING_RENAME_PROFILE`         | `native-messaging-rename-profile`         | 3              |
| `NATIVE_MESSAGING_STATUS`                 | `native-messaging-status`                 | 3              |
| `OPEN_EXTERNAL`                           | `open-external`                           | 3              |
| `OPEN_PDF_FROM_SHELL`                     | `open-pdf-from-shell`                     | 3              |
| `PDF_REGISTER_PATH`                       | `pdf:register-path`                       | 3              |
| `RESTORE_CLIPBOARD`                       | `restore-clipboard`                       | 3              |
| `SAVE_AI_CONFIG`                          | `save-ai-config`                          | 3              |
| `SAVE_APP_SETTINGS`                       | `save-app-settings`                       | 3              |
| `SELECT_PDF`                              | `select-pdf`                              | 3              |
| `SHELL_INTEGRATION_INSTALL`               | `shell-integration-install`               | 3              |
| `SHELL_INTEGRATION_REMOVE`                | `shell-integration-remove`                | 3              |
| `SHELL_INTEGRATION_STATUS`                | `shell-integration-status`                | 3              |
| `SHELL_PDF_READY`                         | `shell-pdf-ready`                         | 3              |
| `SITE_SESSION_CHANGED`                    | `site-session-changed`                    | 3              |
| `SITE_SESSION_CLEAR`                      | `site-session-clear`                      | 3              |
| `SITE_SESSION_LIST`                       | `site-session-list`                       | 3              |
| `SITE_SESSION_SELECT_EXTENSION_PROFILE`   | `site-session-select-extension-profile`   | 3              |
| `SITE_SESSION_SET_ENABLED`                | `site-session-set-enabled`                | 3              |
| `TOAST_OVERLAY_INTENT`                    | `toast-overlay-intent`                    | 4              |
| `TOAST_OVERLAY_INTERACTION`               | `toast-overlay-interaction`               | 4              |
| `TOAST_OVERLAY_READY`                     | `toast-overlay-ready`                     | 4              |
| `TOAST_OVERLAY_REQUEST_STATE`             | `toast-overlay-request-state`             | 3              |
| `TOAST_OVERLAY_RESIZE`                    | `toast-overlay-resize`                    | 3              |
| `TOAST_OVERLAY_STATE`                     | `toast-overlay-state`                     | 3              |
| `TOAST_OVERLAY_SYNC`                      | `toast-overlay-sync`                      | 3              |
| `TOAST_OVERLAY_UNAVAILABLE`               | `toast-overlay-unavailable`               | 3              |

## Runtime-only iliskiler (statik import degildir)

- Renderer ↔ main: `window.electronAPI` → preload `typedInvoke` → `registerIpcHandler` → `IpcResult<T>`; olaylar `webContents.send` → `onEvent`.
- Extension ↔ main: Chrome eklentisi `127.0.0.1` loopback HTTP bridge uzerinden `electron/features/native-messaging` ile konusur; kaynak/credential/round dogrulamasi main tarafindadir.
- PDF icerigi: `local-pdf://` protokolu (`electron/features/pdf/pdfProtocol.ts`) allowlist registry uzerinden byte-range servis eder.
- Managed AI view: renderer yalnizca `AiViewSource` anahtari, host token ve dikdortgen gonderir; partition/URL/WebContents main tarafinda cozulur.
- Ayar senkronizasyonu: renderer localStorage (`src/app/lib/settingsSync.ts`) ↔ `app_settings.json` (`electron/features/settings/appSettingsHandlers.ts`) allowlist uzerinden.
- Toast overlay: ayri renderer dokumani (`src/app/toast-overlay/ToastOverlayApp.tsx`) ile main overlay view arasinda `TOAST_OVERLAY_*` kanallari.

## Degisiklik etki alani nasil bulunur

- Dogrudan tuketiciler: `manifest.json` `dependencies` dizisinde `to === degisenDosya` olan `from` kayitlari.
- Ters (transitif) etki: ayni grafikte `from`/`to` kenarlarini geriye dogru izleyin; barrel re-export kenarlari `re-export` turuyle gorunur.
- Testler: `manifest.json` `tests` icinde `verifiedTargets` degisen dosyayi iceren kayitlar; dosya kaydindaki `relatedTests` alani da dogrulanmis dogrudan testleri verir.
- IPC kanali degisimi: `manifest.json` `ipcChannels` icindeki `referencedBy` listesi + `shared/types/ipcContract.ts` ve `shared/types/electronApi.ts` sozlesmeleri.
- Ornek tek satirlik sorgu (Node.js): `node -e "const m=require('./agent-context/manifest.json'); const f='src/features/pdf/index.ts'; console.error(JSON.stringify(m.dependencies.filter(d=>d.to===f),null,2))"`.
