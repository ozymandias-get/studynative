# FILE INDEX — Electron preload

3 dosya. Kanit etiketleri README.md icinde aciklanmistir; ayrintili sorgu icin `npm run agent:query -- file <path>`.

- `electron/preload/displayMediaPickerPreload.ts` — `electron-preload` — Entry point for module: Electron preload bridge (structural) — exports: — — tests: — — 41 lines
- `electron/preload/index.ts` — `electron-preload` — Exposes the explicit typed ElectronApi surface via contextBridge (verified) — exports: — — tests: `electron/__tests__/preload/preload.test.ts` — 192 lines
- `electron/preload/typedIpcPreload.ts` — `electron-preload` — Typed invoke/send/event helpers, payload caps and IpcResult unwrapping for preload (verified) — exports: `onEvent`, `typedInvoke`, `typedSend`, `unwrapIpcResult` — tests: — — 147 lines
