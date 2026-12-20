# DEPENDENCY MAP

Statik bagimliliklar TypeScript AST uzerinden cikarilir; alias bilgisi tsconfig.json ve config/vite.aliases.mts dosyalarindan okunur. Kurallar config/dependency-cruiser.cjs ve docs/ARCHITECTURE.md icindedir. Bu harita mimariyi degistirmez.

## Katman sinirlari

| Kural                          | Anlami                                                                                               |
| ------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `no-circular`                  | First-party kodda dongusel bagimlilik yok (query transitive gezinme donguye dayaniklidir)            |
| `no-unresolved-first-party`    | First-party alias importlari cozulmeli; unresolved importlar manifest.json unresolvedImports altinda |
| `no-cross-feature-internals:*` | Feature baska feature alt klasorlerine erisemez; yalnizca @features/<x> barrel                       |
| `app-no-feature-internals`     | app/shared yalnizca barrel veya onayli sub-entrypoint kullanabilir                                   |
| `shared-no-app`                | src/shared, src/app katmanina bagimli olamaz                                                         |
| `shared-core-no-electron`      | shared/ Electron import edemez                                                                       |
| `renderer-no-electron-direct`  | Renderer dogrudan electron import edemez; @platform/electron seam                                    |
| `electron-no-renderer`         | Electron main renderer katmanina bagimli olamaz (logger/formatUtils istisna)                         |
| `no-nodejs-from-browser`       | Renderer Node.js built-in import edemez (testler haric)                                              |

## Public feature entrypoints

- `ai/aiViewSurface`
- `ai/viewState`
- `pdf/viewer`
- `pdf/types`
- `screenshot/tool`

## Bagimlilik iliski turleri

| Iliski turu        | Adet |
| ------------------ | ---- |
| dynamic            | 34   |
| import             | 1661 |
| mixed              | 103  |
| mixed-reexport     | 5    |
| re-export          | 100  |
| type-only          | 507  |
| type-only-reexport | 19   |

- Ayni dosya ciftindeki birden fazla import iliskisi tek kenarda `relations` dizisinde korunur.
- External paket kenari: **625**; unresolved internal import: **5**; calisma zamaninda uretilen dinamik import: **1**.

## Moduller arasi kenarlar

| Yon                                                                 | Iliski |
| ------------------------------------------------------------------- | ------ |
| `feature-settings -> renderer-shared`                               | 119    |
| `app-shell -> renderer-shared`                                      | 114    |
| `feature-ai -> renderer-shared`                                     | 91     |
| `feature-pdf -> renderer-shared`                                    | 86     |
| `electron-feature-ai -> shared-contracts`                           | 56     |
| `feature-settings -> shared-contracts`                              | 41     |
| `feature-ai -> shared-contracts`                                    | 36     |
| `feature-pdf -> app-shell`                                          | 34     |
| `feature-settings -> app-shell`                                     | 31     |
| `electron-app -> electron-core`                                     | 24     |
| `feature-ai -> app-shell`                                           | 22     |
| `electron-feature-automation -> shared-contracts`                   | 21     |
| `electron-feature-ai-view -> shared-contracts`                      | 20     |
| `app-shell -> feature-ai`                                           | 19     |
| `electron-feature-web-session -> shared-contracts`                  | 19     |
| `electron-feature-native-messaging -> shared-contracts`             | 18     |
| `app-shell -> shared-contracts`                                     | 17     |
| `electron-feature-ai-view -> electron-core`                         | 17     |
| `electron-feature-web-session -> electron-core`                     | 17     |
| `app-shell -> feature-pdf`                                          | 16     |
| `electron-feature-native-messaging -> electron-core`                | 16     |
| `feature-pdf -> shared-contracts`                                   | 15     |
| `feature-settings -> platform-bridge`                               | 15     |
| `platform-bridge -> shared-contracts`                               | 15     |
| `renderer-shared -> shared-contracts`                               | 15     |
| `electron-core -> electron-app`                                     | 14     |
| `electron-feature-ai -> electron-core`                              | 12     |
| `electron-core -> shared-contracts`                                 | 11     |
| `platform-bridge -> renderer-shared`                                | 11     |
| `electron-feature-ai -> electron-app`                               | 7      |
| `electron-feature-ai-view -> electron-app`                          | 7      |
| `electron-feature-automation -> electron-feature-ai-view`           | 7      |
| `feature-onboarding -> renderer-shared`                             | 7      |
| `electron-feature-ai-view -> electron-feature-ai`                   | 6      |
| `electron-feature-native-messaging -> electron-feature-ai`          | 6      |
| `electron-feature-pdf -> electron-core`                             | 6      |
| `electron-feature-screenshot -> electron-core`                      | 6      |
| `app-shell -> platform-bridge`                                      | 5      |
| `electron-feature-toast-overlay -> electron-app`                    | 5      |
| `electron-feature-toast-overlay -> shared-contracts`                | 5      |
| `electron-feature-web-session -> electron-app`                      | 5      |
| `electron-preload -> shared-contracts`                              | 5      |
| `feature-ai -> platform-bridge`                                     | 5      |
| `feature-settings -> feature-ai`                                    | 5      |
| `electron-app -> electron-feature-ai-view`                          | 4      |
| `electron-app -> shared-contracts`                                  | 4      |
| `electron-feature-ai -> electron-feature-ai-view`                   | 4      |
| `electron-feature-automation -> electron-core`                      | 4      |
| `electron-feature-native-messaging -> electron-app`                 | 4      |
| `electron-feature-settings -> electron-core`                        | 4      |
| `electron-feature-toast-overlay -> electron-core`                   | 4      |
| `renderer-shared -> feature-pdf`                                    | 4      |
| `electron-app -> electron-feature-ai`                               | 3      |
| `electron-app -> electron-feature-native-messaging`                 | 3      |
| `electron-core -> renderer-shared`                                  | 3      |
| `electron-feature-ai -> electron-feature-automation`                | 3      |
| `electron-feature-native-messaging -> electron-feature-web-session` | 3      |
| `electron-feature-shell-open -> electron-core`                      | 3      |
| `electron-feature-web-session -> electron-feature-ai`               | 3      |
| `feature-onboarding -> app-shell`                                   | 3      |
| `feature-screenshot -> renderer-shared`                             | 3      |
| `app-shell -> feature-screenshot`                                   | 2      |
| `electron-app -> electron-feature-screenshot`                       | 2      |
| `electron-app -> electron-feature-shell-open`                       | 2      |
| `electron-app -> electron-feature-toast-overlay`                    | 2      |
| `electron-app -> electron-feature-web-session`                      | 2      |
| `electron-core -> electron-feature-ai`                              | 2      |
| `electron-feature-ai-view -> electron-feature-toast-overlay`        | 2      |
| `electron-feature-pdf -> electron-app`                              | 2      |
| `electron-feature-settings -> shared-contracts`                     | 2      |
| `electron-feature-shell-open -> shared-contracts`                   | 2      |
| `feature-pdf -> feature-ai`                                         | 2      |
| `feature-pdf -> platform-bridge`                                    | 2      |
| `app-shell -> feature-onboarding`                                   | 1      |
| `app-shell -> feature-settings`                                     | 1      |
| `electron-app -> electron-feature-automation`                       | 1      |
| `electron-app -> electron-feature-pdf`                              | 1      |
| `electron-app -> electron-feature-settings`                         | 1      |
| `electron-feature-ai -> electron-feature-web-session`               | 1      |
| `electron-feature-automation -> electron-app`                       | 1      |
| `electron-feature-native-messaging -> electron-feature-ai-view`     | 1      |
| `electron-feature-pdf -> electron-feature-shell-open`               | 1      |
| `electron-feature-pdf -> shared-contracts`                          | 1      |
| `electron-feature-screenshot -> electron-app`                       | 1      |
| `electron-feature-screenshot -> shared-contracts`                   | 1      |
| `electron-feature-settings -> electron-app`                         | 1      |
| `electron-feature-shell-open -> electron-app`                       | 1      |
| `electron-feature-toast-overlay -> electron-feature-ai-view`        | 1      |
| `electron-feature-web-session -> electron-feature-native-messaging` | 1      |
| `feature-screenshot -> app-shell`                                   | 1      |
| `feature-screenshot -> platform-bridge`                             | 1      |

## Dinamik importlar

| From                                                       | To                                                      |
| ---------------------------------------------------------- | ------------------------------------------------------- |
| `electron/core/cacheMonitor.ts`                            | `electron/core/cacheRegistry.ts`                        |
| `electron/core/cacheMonitor.ts`                            | `electron/core/smartCachePolicy.ts`                     |
| `electron/features/native-messaging/selectorBridge.ts`     | `electron/features/ai-view/aiWebContentsViewManager.ts` |
| `electron/features/native-messaging/selectorBridge.ts`     | `electron/features/ai/aiConfigHandlers.ts`              |
| `electron/features/native-messaging/selectorBridge.ts`     | `electron/features/ai/aiConfigHandlers.ts`              |
| `electron/features/native-messaging/selectorBridge.ts`     | `electron/features/ai/selectorIngest.ts`                |
| `electron/features/native-messaging/selectorBridge.ts`     | `electron/features/ai/selectorTargets.ts`               |
| `electron/features/native-messaging/selectorBridge.ts`     | `electron/features/ai/selectorTargets.ts`               |
| `src/app/App.tsx`                                          | `src/app/ui/AiDraftLayer.tsx`                           |
| `src/app/App.tsx`                                          | `src/app/ui/AiSendComposer.tsx`                         |
| `src/app/App.tsx`                                          | `src/app/ui/CaptureChoiceMenu.tsx`                      |
| `src/app/App.tsx`                                          | `src/app/ui/FocusOverlay.tsx`                           |
| `src/app/App.tsx`                                          | `src/features/onboarding/index.ts`                      |
| `src/app/App.tsx`                                          | `src/features/screenshot/tool.ts`                       |
| `src/app/ui/FocusOverlay.tsx`                              | `src/features/ai/aiViewSurface.ts`                      |
| `src/app/ui/MainWorkspace.tsx`                             | `src/features/ai/aiViewSurface.ts`                      |
| `src/app/ui/SettingsModalHost.tsx`                         | `src/features/settings/index.ts`                        |
| `src/app/ui/focus/FocusPdfBody.tsx`                        | `src/features/pdf/viewer.ts`                            |
| `src/app/ui/focus/FocusPdfBody.tsx`                        | `src/features/pdf/viewer.ts`                            |
| `src/features/ai/hooks/useAiSender.ts`                     | `src/features/ai/lib/send/imageSendPipeline.ts`         |
| `src/features/ai/hooks/useAiSender.ts`                     | `src/features/ai/lib/send/textSendPipeline.ts`          |
| `src/features/ai/lib/aiSenderSupport.ts`                   | `shared/lib/errorClassifier.ts`                         |
| `src/features/ai/ui/AiSession.tsx`                         | `src/features/ai/ui/AiErrorView.tsx`                    |
| `src/features/ai/ui/AiViewSurface.tsx`                     | `src/features/ai/ui/AiHomePage.tsx`                     |
| `src/features/pdf/capture/usePdfCaptureActions.ts`         | `src/features/pdf/lib/renderPageToImage.ts`             |
| `src/features/pdf/capture/usePdfCaptureActions.ts`         | `src/features/pdf/lib/renderPageToImage.ts`             |
| `src/features/settings/ui/modal/settingsTabComponents.tsx` | `src/features/settings/ui/AboutTab.tsx`                 |
| `src/features/settings/ui/modal/settingsTabComponents.tsx` | `src/features/settings/ui/AiLifecycleTab.tsx`           |
| `src/features/settings/ui/modal/settingsTabComponents.tsx` | `src/features/settings/ui/GeneralTab.tsx`               |
| `src/features/settings/ui/modal/settingsTabComponents.tsx` | `src/features/settings/ui/ModelsTab.tsx`                |
| `src/features/settings/ui/modal/settingsTabComponents.tsx` | `src/features/settings/ui/PromptsTab.tsx`               |
| `src/shared/i18n/i18next.ts`                               | `src/shared/i18n/trResources.ts`                        |
| `src/shared/ui/layout/LeftPanel.tsx`                       | `src/features/pdf/viewer.ts`                            |
| `src/shared/ui/layout/LeftPanel.tsx`                       | `src/features/pdf/viewer.ts`                            |

## Calisma zamaninda uretilen dinamik importlar

| From                                             | Line | Neden                                                   |
| ------------------------------------------------ | ---- | ------------------------------------------------------- |
| `scripts/generate-extension-selector-engine.mjs` | 59   | non-static dynamic import cannot be resolved statically |

## Unresolved internal importlar

| From                                                | Line | Specifier                                 | Neden                       |
| --------------------------------------------------- | ---- | ----------------------------------------- | --------------------------- |
| `electron/features/ai-view/aiViewCdpSession.ts`     | 4    | `../../../shared/lib/keyedSerialQueue.js` | no matching repository file |
| `electron/features/ai-view/aiViewState.ts`          | 3    | `../../../shared/lib/keyedSerialQueue.js` | no matching repository file |
| `electron/features/web-session/siteSessionLock.ts`  | 15   | `../../../shared/lib/keyedSerialQueue.js` | no matching repository file |
| `src/features/ai/hooks/usePrompts.ts`               | 3    | `@shared/types/prompt`                    | no matching repository file |
| `src/features/ai/lib/selectorRepair/repairQueue.ts` | 17   | `@shared-core/lib/keyedSerialQueue`       | no matching repository file |

## External paketler (ilk 20)

| Paket                              | Dosya |
| ---------------------------------- | ----- |
| `react`                            | 258   |
| `react-i18next`                    | 89    |
| `@hugeicons/core-free-icons`       | 82    |
| `electron`                         | 60    |
| `@heroui/react`                    | 43    |
| `i18next`                          | 18    |
| `@tanstack/react-query`            | 15    |
| `zustand`                          | 14    |
| `react-dom`                        | 12    |
| `pdfjs-dist`                       | 10    |
| `@vitejs/plugin-react`             | 2     |
| `@hugeicons/react`                 | 1     |
| `@react-aria/utils`                | 1     |
| `@tailwindcss/vite`                | 1     |
| `@typescript-eslint/eslint-plugin` | 1     |
| `@typescript-eslint/parser`        | 1     |
| `clsx`                             | 1     |
| `esbuild`                          | 1     |
| `eslint-config-prettier`           | 1     |
| `eslint-plugin-electron`           | 1     |

## IPC uzerinden kurulan iliskiler

`shared/constants/ipcChannels.ts` icinde **67** kanal var. Bu iliskiler statik import degildir; tanim, contract, preload, renderer adapter, main handler ve test baglantilari manifest.json `ipcChannels` altinda AST ile tutulur.

| Kanal turu | Adet |
| ---------- | ---- |
| event      | 17   |
| invoke     | 50   |

Belirli kanal icin: `npm run agent:query -- ipc <channel-key-veya-degeri>`.

## Runtime-only iliskiler (statik import degildir)

- Renderer ↔ main: `window.electronAPI` → preload `typedInvoke` → `registerIpcHandler` → `IpcResult<T>`; olaylar `webContents.send` → `onEvent`.
- Extension ↔ main: Chrome eklentisi `127.0.0.1` loopback HTTP bridge uzerinden `electron/features/native-messaging` ile konusur.
- PDF icerigi: `local-pdf://` protocolu (`electron/features/pdf/pdfProtocol.ts`) allowlist registry uzerinden byte-range servis eder.
- Managed AI view: renderer yalnizca `AiViewSource` anahtari, host token ve dikdortgen gonderir; partition/URL/WebContents main tarafinda cozulur.
- Ayar senkronizasyonu: renderer localStorage ↔ `app_settings.json` allowlist uzerinden.

## Etki alani sorgulari

- Dogrudan bagimliliklar: `npm run agent:query -- imports <path>`
- Dogrudan/dolayli tuketiciler: `npm run agent:query -- dependents <path> --transitive`
- Testler (kanit turleriyle): `npm run agent:query -- tests <path>`
- Birlesik etki analizi: `npm run agent:query -- impact <path>`
- Machine-readable: her komuta `--json` ekleyin.
