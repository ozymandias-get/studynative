# TEST MAP

Test iliskileri kanit turlerine ayrilir. Bir import, mock veya string referansi davranisin gercekten test edildigini tek basina kanitlamaz. Tam kayit `manifest.json` (`tests`) icindedir; hedeflenmis sorgu icin `npm run agent:query -- tests <path>`.

## Kanit turleri

| Kanit                   | Adet | Anlami                                                           |
| ----------------------- | ---- | ---------------------------------------------------------------- |
| direct-import           | 662  | Statik import/export-from; relationKind type-only/mixed olabilir |
| dynamic-import          | 93   | Kod icindeki import()/require/vi.importActual                    |
| mock-reference          | 427  | vi.mock/doMock referansi; davranis testi kanitlamaz              |
| explicit-file-reference | 77   | Kaynakta dosya yoluna isaret eden string referansi               |
| filename-candidate      | 18   | Yalnizca dosya adi benzerligi; dogrulanmamis aday                |
| measured-coverage       | 0    | Gercek coverage ciktisi olmadan uretilmez                        |

## Durum

- Test dosyasi: **411**
- Statik hedefi olmayan test: **0**
- Aday eslesmesi olan test: **18**
- Iliskili testi olan kaynak dosya (direct/dynamic): **399**

## Vitest proje ve ortamlari

| Proje (ortam)    | Test |
| ---------------- | ---- |
| main (node)      | 85   |
| renderer (jsdom) | 326  |

## Test turleri

| Tur          | Adet |
| ------------ | ---- |
| architecture | 8    |
| component    | 178  |
| extension    | 22   |
| integration  | 71   |
| ipc          | 3    |
| security     | 5    |
| unit         | 124  |

## Dogrulama komutlari

| Amac          | Komut                           |
| ------------- | ------------------------------- |
| Tum testler   | `npm test`                      |
| Tek dosya     | `npx vitest run <test-dosyasi>` |
| Coverage      | `npm run test:coverage`         |
| Tip denetimi  | `npm run typecheck`             |
| Lint          | `npm run lint`                  |
| Mimari        | `npm run analyze:architecture`  |
| Agent context | `npm run agent:check`           |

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

### extension (22)

- `electron/__tests__/features/automation/extensionBehavioralLearning.test.ts`
- `electron/__tests__/features/automation/extensionMagicSelector.test.ts`
- `electron/__tests__/features/automation/extensionSelectorLifecycle.test.ts`
- `electron/__tests__/features/native-messaging/extensionInstaller.test.ts`
- `electron/__tests__/features/native-messaging/nativeMessagingBridgeHandler.test.ts`
- `electron/__tests__/features/native-messaging/nativeMessagingCredentials.test.ts`
- `electron/__tests__/features/native-messaging/nativeMessagingEnvironment.test.ts`
- `electron/__tests__/features/native-messaging/nativeMessagingHandlers.test.ts`
- `electron/__tests__/features/native-messaging/nativeMessagingManager.test.ts`
- `electron/__tests__/features/native-messaging/nativeMessagingPresence.test.ts`
- `electron/__tests__/features/native-messaging/nativeMessagingProfiles.test.ts`
- `electron/__tests__/features/native-messaging/nativeMessagingRepairChallenges.test.ts`
- `electron/__tests__/features/native-messaging/nativeMessagingTypes.test.ts`
- `electron/__tests__/features/native-messaging/selectorBridgeHandler.test.ts`
- `electron/__tests__/features/native-messaging/selectorBridgeReplay.test.ts`
- `electron/__tests__/features/web-session/extensionBridgeContract.test.ts`
- `electron/__tests__/features/web-session/extensionPopupContract.test.ts`
- `electron/__tests__/features/web-session/extensionWorker.test.ts`
- `electron/__tests__/features/web-session/siteSessionCookieDomains.test.ts`
- `src/__tests__/features/settings/ExtensionStatusCard.test.tsx`
- `src/__tests__/features/settings/siteSessions/extensionMagicSelectorUi.test.ts`
- `src/__tests__/features/settings/siteSessions/extensionPopupSync.test.ts`

## Modul bazli dogrudan test yogunlugu

| Module                              | Dosya | Direct/dynamic test |
| ----------------------------------- | ----- | ------------------- |
| `app-shell`                         | 83    | 55                  |
| `chrome-extension`                  | 25    | 0                   |
| `documentation`                     | 24    | 0                   |
| `electron-app`                      | 18    | 24                  |
| `electron-core`                     | 31    | 32                  |
| `electron-feature-ai`               | 18    | 14                  |
| `electron-feature-ai-view`          | 18    | 12                  |
| `electron-feature-automation`       | 40    | 18                  |
| `electron-feature-native-messaging` | 25    | 13                  |
| `electron-feature-pdf`              | 2     | 3                   |
| `electron-feature-screenshot`       | 2     | 1                   |
| `electron-feature-settings`         | 1     | 1                   |
| `electron-feature-shell-open`       | 3     | 5                   |
| `electron-feature-toast-overlay`    | 3     | 2                   |
| `electron-feature-web-session`      | 22    | 12                  |
| `electron-preload`                  | 3     | 1                   |
| `feature-ai`                        | 61    | 50                  |
| `feature-onboarding`                | 2     | 1                   |
| `feature-pdf`                       | 110   | 74                  |
| `feature-screenshot`                | 5     | 3                   |
| `feature-settings`                  | 75    | 37                  |
| `platform-bridge`                   | 13    | 20                  |
| `project-config`                    | 34    | 5                   |
| `renderer-shared`                   | 190   | 102                 |
| `shared-contracts`                  | 51    | 75                  |
| `tooling-scripts`                   | 14    | 3                   |

## Bir dosya icin test bulma

1. `npm run agent:query -- tests <path>` calistirin (kanit turleri ve adaylar ayrilir).
2. Dogrulanmis davranis iddiasi icin ilgili testin icerigini okuyup gercekten test ettigini teyit edin.
3. Mocks/string referanslari ayri gosterilir; `candidateTargets` yalnizca adaydir.
4. Paylasilan davranis degisince modulun tum dogrudan testlerini ve `architecture` testlerini calistirin.
