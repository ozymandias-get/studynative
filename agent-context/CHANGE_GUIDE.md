# CHANGE GUIDE

Bu dosya, agentlarin StudyNative uzerinde guvenli ve minimal degisiklik yapmasi icin pratik kurallari verir.
Standartlarin kopyasi degil, ilgili kaynaklara yonlendirmedir. Celiski durumunda
`docs/ARCHITECTURE.md`, `docs/CODING_STANDARD.md` ve UI islerinde `DESIGN.md` baglayicidir.

## 1. Degisiklik oncesi

1. `AGENTS.md` ve `agent-context/README.md` uzerinden goreve uygun indeksi secin.
2. `FEATURE_MAP.md` icinden gorevin primary entry dosyalarini ve kisitlarini okuyun.
3. Degisecek dosyanin modulunu `MODULE_MAP.md`, etkisini `DEPENDENCY_MAP.md` uzerinden dogrulayin.
4. Ilgili testleri `TEST_MAP.md` / `manifest.json` (`verifiedTargets`, `relatedTests`) ile belirleyin.
5. Gercek davranisi kaynak koddan dogrulayin; eski dokuman ifadelerine koru korune guvenmeyin.

## 2. Mimari ve katman sinirlari

- Katman sirasi: **App → Features → Shared**. `src/shared` asla `src/app` import etmez.
- Feature ic dosyalari (`ui/`, `model/`, `api/`, `hooks/`, `lib/`, `store/`, ...) disaridan erisime kapalidir.
  Disaridan yalnizca `@features/<x>` barrel veya onayli sub-entrypoint kullanilir:
  `ai/aiViewSurface`, `ai/viewState`, `pdf/viewer`, `pdf/types`, `screenshot/tool`.
- Yeni feature eklenecekse `FEATURE_NAMES` (`config/dependency-cruiser.cjs`), ESLint
  `PUBLIC_FEATURE_ENTRYPOINTS` ve `src/__tests__/architecture/feature-privacy-gate.test.ts` ile senkron kalin.
- Renderer `electron` import etmez; tek seam `src/platform/electron`.
- `shared/` platformdan bagimsiz kalir (Electron ve DOM globali yok).
- Electron main renderer aliaslarini import etmez.
- Alias listesi: `@app`, `@shared`, `@shared-core`, `@electron`, `@ui`, `@features`, `@platform`. `@src/*` yasaktir.
- Ayrinti ve istisnalar: `docs/ARCHITECTURE.md` B bolumu, `config/dependency-cruiser.cjs`, `eslint.config.mjs`.

## 3. TypeScript ve kod standardi

- `strict: true`, `noImplicitAny`, `noUnusedLocals`, `noUnusedParameters` korunur; `any`, `as any`, `@ts-ignore`, `@ts-nocheck` kullanilmaz.
- `console.*` production kodunda yasaktir; `Logger` (`src/shared/lib/logger.ts` veya `electron/core/logger.ts`) kullanilir (`console.warn`/`console.error` sinirli istisna).
- Tip-only import `import type { ... }` ile yazilir; import sirasi ESLint `simple-import-sort` gruplarina uyar.
- Catch parametresi `unknown`; kullanici mesaji i18n anahtariyla verilir.
- Export edilen fonksiyonlarda ayni dosyada tutarli bildirim stili; modul sabit objeleri `as const`.
- Dosya kurallari ve istisnalar: `docs/CODING_STANDARD.md` §2–§12.

## 4. IPC sozlesmesi

Yeni veya degisen kanal icin birlikte guncellenmesi gerekenler:

1. `shared/constants/ipcChannels.ts` — kanal adi.
2. `shared/types/ipcContract.ts` — `IpcInvokeRequestMap` / `IpcEventMap` arguman ve sonuc tipleri.
3. `shared/types/electronApi.ts` — `ElectronApi` metodu.
4. `electron/preload/index.ts` — explicit preload metodu (generic invoke eklenmez).
5. `electron/app/ipcHandlers.ts` ve ilgili `electron/features/<domain>/<domain>Handlers.ts` — `registerIpcHandler` + `hasTrustedIpcSender` + payload dogrulama.
6. Renderer tarafinda `src/platform/electron/api/use<Domain>Api.ts` ve gerekirse `createBrowserElectronApi.ts` stub'i.
7. `electron/__tests__/core/ipcContract.test.ts` ve `electron/__tests__/preload/preload.test.ts` beklentileri.

Sonuc tipi `IpcResult<T>` (`success`/`failure`) olmalidir; `ipcMain.handle` dogrudan cagrilmaz, tek choke point `electron/core/typedIpcMain.ts`.

## 5. Electron guvenlik sinirlari

- Renderer yalnizca preload'da tanimli kanallari cagirabilir; partition, URL ve `WebContents` adreslemesi main tarafinda cozulur.
- Tüm IPC handlerlari guvenilir sender kontrolu yapar; `unknown` payload'lar sanitize/validate edilir.
- Remote view navigasyon/popup/permission kurallari `electron/app/window/remoteContentSecurity.ts` ve `permissionPolicy.ts` icindedir.
- PDF erisimi `local-pdf://` allowlist registry uzerinden yapilir; renderer main'e keyfi dosya yolu gondermez.
- Yeni ayarlar `APP_SETTINGS_SYNC_KEYS` allowlist'ine eklenmeden main store'a yazilamaz.
- Guvenlik kapilari: `npm run check:electron-security`, `npm run analyze:semgrep`, `npm run check:audit`, `electron-security-gate.test.ts`.

## 6. UI ve tasarim

- `DESIGN.md` baglayicidir. StudyNative tasarim dili korunur: **HeroUI v3**, **Tailwind CSS v4**, **Hugeicons (Stroke Rounded)**.
- Renk/spacing/radius/shadow/motion tokenlari `src/shared/styles/modules/_theme.css` ve `src/shared/styles/index.css` icinde tanimlidir; yeni token ihtiyaci once tasarim sistemine eklenir, bilesen icinde local cozum uretilmez.
- Yeni ikon kutuphanesi, ikinci component library veya local tema katmani eklenmez.
- Native `WebContentsView` DOM ustunde composite oldugu icin CSS transform/z-index ile kapatilmaya calisilmaz; overlay koordinasyonu mevcut dialog registry/view manager uzerinden yapilir.
- Primitive yerlesimi: `src/shared/ui/components/primitives/` (shared kullanim) veya `src/app/components/ui/` (yalniz app).

## 7. Test stratejisi

- Degisen dosyaya dogrudan bagli testleri `npm test -- <yol>` veya `npx vitest run <dosya>` ile calistirin.
- Sozlesme/mimari degisikliginde `src/__tests__/architecture/` testlerini calistirin.
- IPC degisikliginde `electron/__tests__/core/ipcContract.test.ts` ve `electron/__tests__/preload/preload.test.ts`.
- Guvenlik degisikliginde `electron/__tests__/app/window/` ve ilgili `security` etiketli testler.
- `candidateTargets` alanindaki eslesmeler dogrulanmamis adaydir; testi calistirmadan once iliskisini kaynaktan teyit edin.
- Genel kabul oncesi CI kapilari: `typecheck`, `lint`, `format:check`, `analyze:architecture`, `ci:check-hygiene`; mumkunse `npm test`.

## 8. Minimal ve geri alinabilir degisiklik

- Yalnizca gorev icin gerekli dosyalari degistirin; ilgisiz refactor, format veya isim degisikligi yapmayin.
- Mevcut kullanici degisikliklerini (dirty working tree) ezmergeyin; ilgisiz dosyalari geri almayin.
- Mevcut public API/barrel sozlesmelerini bozmadan genisletin; breaking degisiklik gerekiyorsa tum tuketicileri `dependencies` grafiginden bulun.
- Davranisi degistirdikten sonra bu indeksi `npm run agent:generate` ile guncelleyin; elle uretilmis tablolari duzenlemeyin.
- `npm run agent:check` ve ilgili testleri calistirmadan isi bitmis saymayin.
