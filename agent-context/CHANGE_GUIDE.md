# CHANGE GUIDE

Bu dosya agentlarin StudyNative uzerinde guvenli ve minimal degisiklik yapmasi icin pratik kurallari verir.
Standartlarin kopyasi degil, ilgili kaynaklara yonlendirmedir. Celiski durumunda
`docs/ARCHITECTURE.md`, `docs/CODING_STANDARD.md` ve UI islerinde `DESIGN.md` baglayicidir.

## 1. Degisiklik oncesi

1. `AGENTS.md` ve `agent-context/README.md` uzerinden goreve uygun sorguyu secin.
2. `npm run agent:query -- feature <ad>`, `file <path>`, `imports <path>`, `dependents <path>`,
   `tests <path>` ve `impact <path>` sorgularini kullanin; manifest.json'u tamamen okumayin.
3. Degisecek dosyanin modulunu `MODULE_MAP.md`, etkisini `DEPENDENCY_MAP.md` uzerinden dogrulayin.
4. Gercek davranisi kaynak koddan dogrulayin; `unverified` aciklamalar ve `candidateTargets` kesin bilgi degildir.
5. Ilgili testleri `agent:query -- tests` ve `TEST_MAP.md` ile belirleyin.

## 2. Mimari ve katman sinirlari

- Katman sirasi: **App → Features → Shared**. `src/shared` asla `src/app` import etmez.
- Feature ic dosyalari disaridan erisime kapalidir. Disaridan yalnizca `@features/<x>` barrel veya onayli
  sub-entrypoint kullanilir: `ai/aiViewSurface`, `ai/viewState`, `pdf/viewer`, `pdf/types`, `screenshot/tool`.
- Yeni feature icin `FEATURE_NAMES` (`config/dependency-cruiser.cjs`), ESLint `PUBLIC_FEATURE_ENTRYPOINTS` ve
  `src/__tests__/architecture/feature-privacy-gate.test.ts` senkron kalmali.
- Renderer `electron` import etmez; tek seam `src/platform/electron`.
- `shared/` platformdan bagimsizdir (Electron ve DOM globali yok).
- Electron main renderer aliaslarini import etmez.
- Alias listesi tsconfig.json ve config/vite.aliases.mts ile tanimlidir; `@src/*` yasaktir.
- Ayrinti: `docs/ARCHITECTURE.md` §B, `config/dependency-cruiser.cjs`, `eslint.config.mjs`.

## 3. TypeScript ve kod standardi

- `strict: true`, `noImplicitAny`, `noUnusedLocals`, `noUnusedParameters` korunur; `any`, `@ts-ignore`,
  `@ts-nocheck` kullanilmaz.
- `console.*` production kodunda yasaktir; `Logger` kullanilir.
- Tip-only import `import type { ... }` ile yazilir; import sirasi ESLint gruplarina uyar.
- Catch parametresi `unknown`; kullanici mesaji i18n anahtariyla verilir.
- Ayrinti: `docs/CODING_STANDARD.md` §2–§12.

## 4. IPC sozlesmesi

Yeni veya degisen kanal icin birlikte guncellenmesi gerekenler:

1. `shared/constants/ipcChannels.ts` — kanal adi.
2. `shared/types/ipcContract.ts` — `IpcInvokeRequestMap` / `IpcEventMap` arguman ve sonuc tipleri.
3. `shared/types/electronApi.ts` — `ElectronApi` metodu.
4. `electron/preload/index.ts` — explicit preload metodu (generic invoke eklenmez).
5. `electron/app/ipcHandlers.ts` + `electron/features/<domain>/<domain>Handlers.ts` — `registerIpcHandler`,
   `hasTrustedIpcSender` ve payload dogrulama.
6. `src/platform/electron/api/use<Domain>Api.ts` ve gerekirse `createBrowserElectronApi.ts` stub'i.
7. `electron/__tests__/core/ipcContract.test.ts` ve `electron/__tests__/preload/preload.test.ts`.

Kanal iliskilerini gormek icin `npm run agent:query -- ipc <CHANNEL_KEY>`. Sonuc tipi `IpcResult<T>`
(`success`/`failure`) olmalidir; `ipcMain.handle` dogrudan cagrilmaz, tek choke point
`electron/core/typedIpcMain.ts`.

## 5. Electron guvenlik sinirlari

- Renderer yalnizca preload'da tanimli kanallari cagirabilir; partition, URL ve `WebContents` adreslemesi
  main tarafinda cozulur.
- Tum IPC handlerlari guvenilir sender kontrolu yapar; `unknown` payload'lar sanitize/validate edilir.
- Remote view navigasyon/popup/permission kurallari `electron/app/window/remoteContentSecurity.ts` ve
  `permissionPolicy.ts` icindedir.
- PDF erisimi `local-pdf://` allowlist registry uzerinden yapilir.
- Yeni ayarlar `APP_SETTINGS_SYNC_KEYS` allowlist'ine eklenmeden main store'a yazilamaz.
- Guvenlik kapilari: `npm run check:electron-security`, `npm run analyze:semgrep`, `npm run check:audit`.

## 6. UI ve tasarim

- `DESIGN.md` baglayicidir: HeroUI v3, Tailwind CSS v4, Hugeicons (Stroke Rounded).
- Tokenlar `src/shared/styles/modules/_theme.css` ve `src/shared/styles/index.css` icinde tanimlidir;
  bilesen icinde local renk/radius/shadow/motion cozumu uretilmez.
- Native `WebContentsView` DOM ustunde composite oldugu icin CSS transform/z-index ile kapatilmaz.
- Primitive yerlesimi: `src/shared/ui/components/primitives/` veya `src/app/components/ui/`.

## 7. Test stratejisi

- Degisen dosyaya dogrudan bagli testleri `npm run agent:query -- tests <path>` ile bulun.
- Sozlesme/mimari degisiklikte `src/__tests__/architecture/` testlerini calistirin.
- IPC degisikliginde `electron/__tests__/core/ipcContract.test.ts` ve `electron/__tests__/preload/preload.test.ts`.
- `mock-reference` / `explicit-file-reference` kanitlari davranis testi kanitlamaz; testi okuyup dogrulayin.
- Onemli kapilar: `typecheck`, `lint`, `format:check`, `analyze:architecture`, `ci:check-hygiene`, `agent:check`.

## 8. Minimal ve geri alinabilir degisiklik

- Yalnizca gorev icin gerekli dosyalari degistirin; ilgisiz refactor/format yapmayin.
- Mevcut kullanici degisikliklerini ezmeyin; ilgisiz dosyalari geri almayin.
- Mevcut public API/barrel sozlesmelerini bozmadan genisletin; etkiyi `agent:query -- impact` ile bulun.
- Davranis degistikten sonra `npm run agent:generate`, dogrulama icin `npm run agent:check` calistirin.
- Kuratorlu definition dosyalari (modules/features/entry-points/workflows) elle guncellenir; yol ve sembol
  varligi validator tarafindan denetlenir, ancak anlatimin semantik guncelligi ayrica gozden gecirilmelidir.
