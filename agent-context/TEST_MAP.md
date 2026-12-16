# TEST MAP

Test iliskileri iki seviyede tutulur: **verifiedTargets** test dosyasinin gercek `import`/`vi.mock`/dinamik import ifadelerinden cozumlenir; **candidateTargets** yalnizca dosya adi benzerliginden cikarilir ve dogrulanmis sayilmaz. Ayni bilgi `manifest.json` (`tests`) icinde tam olarak bulunur.

## Dogrulama komutlari

| Amaç          | Komut                           | Not                                             |
| ------------- | ------------------------------- | ----------------------------------------------- |
| Tum testler   | `npm test`                      | Vitest renderer (jsdom) + main (node) projeleri |
| Tek dosya     | `npx vitest run <test-dosyasi>` | Dar kapsamli calistirma icin                    |
| Coverage      | `npm run test:coverage`         | Esikler `vitest.config.mts` icinde              |
| Tip denetimi  | `npm run typecheck`             | tsc -b                                          |
| Lint          | `npm run lint`                  | ESLint --max-warnings=0                         |
| Format        | `npm run format:check`          | Prettier                                        |
| Mimari        | `npm run analyze:architecture`  | dependency-cruiser                              |
| Repo hijyeni  | `npm run ci:check-hygiene`      | Generated artifact/non-portable path kontrolu   |
| Agent context | `npm run agent:check`           | Bu indeksin guncellik ve tutarlilik denetimi    |

## Kapsam ozeti

- Test dosyasi: **408**
- Dogrulanmis test→kaynak iliskisi: **1115** (414 kaynak dosyada en az bir dogrulanmis test)
- Dogrulanmamis dosya adi adayi: **19**

### Test turleri

| Tur          | Adet |
| ------------ | ---- |
| architecture | 8    |
| component    | 178  |
| extension    | 19   |
| integration  | 74   |
| ipc          | 3    |
| security     | 5    |
| unit         | 121  |

### Vitest ortami

| Ortam    | Adet |
| -------- | ---- |
| main     | 82   |
| renderer | 326  |

## Mimari, guvenlik, IPC ve eklenti testleri

### architecture (8)

- `src/__tests__/architecture/declaration-consistency-gate.test.ts`
- `src/__tests__/architecture/electron-no-renderer-gate.test.ts`
- `src/__tests__/architecture/electron-security-gate.test.ts`
- `src/__tests__/architecture/feature-privacy-gate.test.ts`
- `src/__tests__/architecture/knip-dead-code-gate.test.ts`
- `src/__tests__/architecture/layer-boundaries.test.ts`
- `src/__tests__/architecture/pdfjs-single-runtime.test.ts`
- `src/__tests__/architecture/security-gate-wiring.test.ts`

### security (5)

- `electron/__tests__/app/window/permissionConsent.test.ts`
- `electron/__tests__/app/window/permissionPolicy.test.ts`
- `electron/__tests__/app/window/security.test.ts`
- `electron/__tests__/core/ipcSecurity.test.ts`
- `electron/__tests__/core/systemHandlers/externalLinkPolicy.test.ts`

### ipc (3)

- `electron/__tests__/core/ipcContract.test.ts`
- `electron/__tests__/core/typedIpcMain.test.ts`
- `electron/__tests__/preload/preload.test.ts`

### extension (19)

- `electron/__tests__/features/automation/extensionBehavioralLearning.test.ts`
- `electron/__tests__/features/automation/extensionMagicSelector.test.ts`
- `electron/__tests__/features/automation/extensionSelectorLifecycle.test.ts`
- `electron/__tests__/features/native-messaging/extensionInstaller.test.ts`
- `electron/__tests__/features/native-messaging/nativeMessagingBridgeHandler.test.ts`
- `electron/__tests__/features/native-messaging/nativeMessagingCredentials.test.ts`
- `electron/__tests__/features/native-messaging/nativeMessagingEnvironment.test.ts`
- `electron/__tests__/features/native-messaging/nativeMessagingHandlers.test.ts`
- `electron/__tests__/features/native-messaging/nativeMessagingManager.test.ts`
- `electron/__tests__/features/native-messaging/nativeMessagingProfiles.test.ts`
- `electron/__tests__/features/native-messaging/nativeMessagingTypes.test.ts`
- `electron/__tests__/features/native-messaging/selectorBridgeHandler.test.ts`
- `electron/__tests__/features/web-session/extensionBridgeContract.test.ts`
- `electron/__tests__/features/web-session/extensionPopupContract.test.ts`
- `electron/__tests__/features/web-session/extensionWorker.test.ts`
- `electron/__tests__/features/web-session/siteSessionCookieDomains.test.ts`
- `src/__tests__/features/settings/ExtensionStatusCard.test.tsx`
- `src/__tests__/features/settings/siteSessions/extensionMagicSelectorUi.test.ts`
- `src/__tests__/features/settings/siteSessions/extensionPopupSync.test.ts`

## Modul bazli test yogunlugu

| Module                              | Kaynak dosya | Dogrudan test | Ornek testler                                                                                                                                                                                                                                                                                                                             |
| ----------------------------------- | ------------ | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app-shell`                         | 85           | 81            | `src/__tests__/app/App.onboarding.test.tsx`, `src/__tests__/app/components/Toast/ToastContainer.overlay.test.tsx`, `src/__tests__/app/components/Toast/ToastContainer.test.tsx`, `src/__tests__/app/components/ui/confirm-dialog.test.tsx` (+77)                                                                                          |
| `chrome-extension`                  | 23           | 0             |                                                                                                                                                                                                                                                                                                                                           |
| `documentation`                     | 23           | 0             |                                                                                                                                                                                                                                                                                                                                           |
| `electron-app`                      | 18           | 40            | `electron/__tests__/app/displayMediaPicker.test.ts`, `electron/__tests__/app/reloadShortcut.test.ts`, `electron/__tests__/app/window/permissionConsent.test.ts`, `electron/__tests__/app/window/permissionPolicy.test.ts` (+36)                                                                                                           |
| `electron-core`                     | 29           | 51            | `electron/__tests__/app/displayMediaPicker.test.ts`, `electron/__tests__/app/window/permissionConsent.test.ts`, `electron/__tests__/app/window/state.test.ts`, `electron/__tests__/app/windowManager.lifecycle.test.ts` (+47)                                                                                                             |
| `electron-feature-ai`               | 25           | 29            | `electron/__tests__/core/cacheRegistry.test.ts`, `electron/__tests__/core/systemHandlers.test.ts`, `electron/__tests__/core/systemHandlers/cache.test.ts`, `electron/__tests__/core/systemHandlers/cacheHandlers.test.ts` (+25)                                                                                                           |
| `electron-feature-ai-view`          | 17           | 15            | `electron/__tests__/features/ai-view/aiViewCdpImageScope.test.ts`, `electron/__tests__/features/ai-view/aiViewCdpTextDom.test.ts`, `electron/__tests__/features/ai-view/aiViewCdpTransfer.test.ts`, `electron/__tests__/features/ai-view/aiViewContextMenu.test.ts` (+11)                                                                 |
| `electron-feature-automation`       | 42           | 19            | `electron/__tests__/features/automation/aiAutosendReliability.test.ts`, `electron/__tests__/features/automation/automationHandlers.test.ts`, `electron/__tests__/features/automation/automationScripts.test.ts`, `electron/__tests__/features/automation/clickSendComposerContinuity.test.ts` (+15)                                       |
| `electron-feature-native-messaging` | 25           | 11            | `electron/__tests__/features/native-messaging/extensionInstaller.test.ts`, `electron/__tests__/features/native-messaging/nativeMessagingBridgeHandler.test.ts`, `electron/__tests__/features/native-messaging/nativeMessagingCredentials.test.ts`, `electron/__tests__/features/native-messaging/nativeMessagingEnvironment.test.ts` (+7) |
| `electron-feature-pdf`              | 2            | 3             | `electron/__tests__/features/pdf/pdfProtocol.test.ts`, `electron/__tests__/features/pdf/pdfProtocolHandler.test.ts`, `electron/__tests__/features/pdf/pdfStreamUtils.test.ts`                                                                                                                                                             |
| `electron-feature-screenshot`       | 2            | 1             | `electron/__tests__/features/screenshot/screenshotHandlers.test.ts`                                                                                                                                                                                                                                                                       |
| `electron-feature-settings`         | 1            | 1             | `electron/__tests__/features/settings/appSettingsHandlers.test.ts`                                                                                                                                                                                                                                                                        |
| `electron-feature-shell-open`       | 3            | 4             | `electron/__tests__/features/shell-open/parseShellPdfPaths.test.ts`, `electron/__tests__/features/shell-open/shellIntegrationManager.test.ts`, `electron/__tests__/features/shell-open/shellIntegrationRegistry.test.ts`, `electron/__tests__/features/shell-open/shellOpenHandlers.test.ts`                                              |
| `electron-feature-toast-overlay`    | 3            | 2             | `electron/__tests__/features/toast-overlay/toastOverlayContract.test.ts`, `electron/__tests__/features/toast-overlay/toastOverlayView.test.ts`                                                                                                                                                                                            |
| `electron-feature-web-session`      | 22           | 13            | `electron/__tests__/features/ai/aiRegistryHandlersDeleteSession.test.ts`, `electron/__tests__/features/native-messaging/nativeMessagingBridgeHandler.test.ts`, `electron/__tests__/features/web-session/catalogueSessionRouting.test.ts`, `electron/__tests__/features/web-session/siteSessionBridge.test.ts` (+9)                        |
| `electron-preload`                  | 3            | 1             | `electron/__tests__/preload/preload.test.ts`                                                                                                                                                                                                                                                                                              |
| `feature-ai`                        | 62           | 56            | `src/__tests__/app/providers/ai/useAiMessaging.test.tsx`, `src/__tests__/app/providers/AiContext.test.tsx`, `src/__tests__/app/ui/AiSendComposer.test.tsx`, `src/__tests__/app/ui/composeDraftInstruction.test.ts` (+52)                                                                                                                  |
| `feature-onboarding`                | 2            | 1             | `src/__tests__/features/onboarding/LanguageSelectionDialog.test.tsx`                                                                                                                                                                                                                                                                      |
| `feature-pdf`                       | 110          | 84            | `src/__tests__/app/hooks/usePdfWorkspaceState.test.tsx`, `src/__tests__/app/ui/AiDraftLayer.test.tsx`, `src/__tests__/app/ui/AiSendComposer.test.tsx`, `src/__tests__/app/ui/CaptureChoiceMenu.test.tsx` (+80)                                                                                                                            |
| `feature-screenshot`                | 4            | 8             | `src/__tests__/app/App.onboarding.test.tsx`, `src/__tests__/app/providers/app-tool/fullPageCaptureDecision.test.ts`, `src/__tests__/app/providers/AppToolContext/queue-behavior.test.tsx`, `src/__tests__/app/providers/useScreenshotPipeline.test.tsx` (+4)                                                                              |
| `feature-settings`                  | 73           | 38            | `src/__tests__/app/ui/SettingsModalHost.test.tsx`, `src/__tests__/features/settings/AboutTab.test.tsx`, `src/__tests__/features/settings/AddAiModelForm.test.tsx`, `src/__tests__/features/settings/AiModelList.test.tsx` (+34)                                                                                                           |
| `platform-bridge`                   | 13           | 36            | `src/__tests__/app/providers/ai/useAiModelPreferences.test.tsx`, `src/__tests__/app/providers/UpdateContext.test.tsx`, `src/__tests__/components/ui/ScreenshotTool.test.tsx`, `src/__tests__/features/ai/AiHomeFavoriteFocus.test.tsx` (+32)                                                                                              |
| `project-config`                    | 34           | 0             |                                                                                                                                                                                                                                                                                                                                           |
| `renderer-shared`                   | 199          | 147           | `electron/__tests__/core/diskLogger.flush.test.ts`, `src/__tests__/app/App.onboarding.test.tsx`, `src/__tests__/app/components/Toast/ToastContainer.overlay.test.tsx`, `src/__tests__/app/components/Toast/ToastContainer.test.tsx` (+143)                                                                                                |
| `shared-contracts`                  | 43           | 73            | `electron/__tests__/core/ipcContract.test.ts`, `electron/__tests__/core/systemHandlers/cache.test.ts`, `electron/__tests__/features/ai/aiConfigHandlers.test.ts`, `electron/__tests__/features/ai/aiConfigSanitize.repair.test.ts` (+69)                                                                                                  |
| `tooling-scripts`                   | 15           | 0             |                                                                                                                                                                                                                                                                                                                                           |

## Bir dosya icin test bulma

1. `manifest.json` icinde dosyanin `relatedTests` alanina bakin (dogrulanmis dogrudan testler).
2. `manifest.json` `tests` dizisinde `verifiedTargets` icinde dosya yolunu arayin (test tarafindan import edilen kaynak).
3. `candidateTargets` yalnizca adaydir; dosya adi benzerligine guvenmeden test icerigini okuyup dogrulayin.
4. Ortak/soyut davranis degistiyse ilgili modulun tum dogrudan testlerini ve `architecture` testlerini calistirin.
5. Ornek: `node -e "const m=require('./agent-context/manifest.json'); const f='src/features/pdf/index.ts'; console.error(m.tests.filter(t=>t.verifiedTargets.includes(f)).map(t=>t.path).join('\n'))"`.

## Belirsiz / dogrulanamayan eslesmeler

19 test dosyasinda yalnizca dosya adi benzerligine dayanan aday eslesme var. Bu eslesmeler manifest.json icinde `candidateTargets` alanindadir ve dogrulanmis test iliskisi olarak sayilmaz.

| Test                                                                     | Aday hedefler (unverified)                                               |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| `electron/__tests__/core/logger.test.ts`                                 | `src/shared/lib/logger.ts`                                               |
| `electron/__tests__/core/systemHandlers/clipboard.test.ts`               | `src/shared/lib/clipboard.ts`                                            |
| `electron/__tests__/features/automation/fallbackPipeline.test.ts`        | `electron/features/automation/automationScripts/lib/fallbackPipeline.ts` |
| `electron/__tests__/features/automation/runtimeHelpers.test.ts`          | `electron/features/automation/automationScripts/runtimeHelpers.ts`       |
| `electron/__tests__/features/automation/selectorEngine.test.ts`          | `electron/features/automation/automationScripts/lib/selectorEngine.ts`   |
| `electron/__tests__/features/web-session/siteSessionStorage.test.ts`     | `shared/constants/siteSessionStorage.ts`                                 |
| `src/__tests__/features/ai/AiHomePinnedProjects.test.tsx`                | `src/features/ai/ui/home/AiHomePinnedProjects.tsx`                       |
| `src/__tests__/features/ai/lib/send/sendResultSemantics.test.ts`         | `src/features/ai/lib/send/sendResultSemantics.ts`                        |
| `src/__tests__/features/pdf/native/NativePdfViewer.test.tsx`             | `src/features/pdf/ui/components/NativePdfViewer.tsx`                     |
| `src/__tests__/features/pdf/native/useNativePdfAnnotationLayer.test.tsx` | `src/features/pdf/native/useNativePdfAnnotationLayer.ts`                 |
| `src/__tests__/features/pdf/native/useNativePdfSearch.test.tsx`          | `src/features/pdf/native/useNativePdfSearch.ts`                          |
| `src/__tests__/features/pdf/native/useNativePdfTextLayer.test.tsx`       | `src/features/pdf/native/useNativePdfTextLayer.ts`                       |
| `src/__tests__/features/pdf/text/pdfTextLayout.test.ts`                  | `src/features/pdf/text/pdfTextLayout.ts`                                 |
| `src/__tests__/hooks/aiContent/createAiContentController.test.ts`        | `src/shared/hooks/aiContent/createAiContentController.ts`                |
| `src/__tests__/shared/electronApi.test.ts`                               | `shared/types/electronApi.ts`                                            |
| `src/__tests__/shared/hooks/useDebouncedValue.test.ts`                   | `src/shared/hooks/useDebouncedValue.ts`                                  |
| `src/__tests__/shared/hooks/useTabStripReorder.test.tsx`                 | `src/shared/hooks/useTabStripReorder.ts`                                 |
| `src/__tests__/shared/ui/components/primitives/button.test.tsx`          | `src/shared/ui/components/primitives/button.tsx`                         |
| `src/__tests__/shared/ui/components/primitives/tooltip.test.tsx`         | `src/shared/ui/components/primitives/tooltip.tsx`                        |
