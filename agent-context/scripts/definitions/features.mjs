export const FEATURE_GUIDES = [
  {
    task: 'PDF görüntüleme davranışını değiştir',
    feature: 'pdf',
    primary: [
      'src/features/pdf/native/useNativePdfController.ts',
      'src/features/pdf/native/useNativePdfRender.ts',
      'src/features/pdf/native/useNativePdfDocument.ts',
      'src/features/pdf/ui/components/NativePdfViewer.tsx',
      'src/features/pdf/ui/components/PdfViewer.tsx',
      'src/features/pdf/viewer.ts'
    ],
    related: [
      'src/features/pdf/engine/documentManager.ts',
      'src/features/pdf/engine/pageRenderer.ts',
      'src/features/pdf/engine/pdfDocumentOptions.ts',
      'src/features/pdf/engine/pdfWorker.ts',
      'src/features/pdf/native/useNativePdfTextLayer.ts',
      'src/features/pdf/native/useNativePdfAnnotationLayer.ts',
      'src/features/pdf/native/useNativePdfSearch.ts',
      'src/features/pdf/ui/components/PdfToolbar.tsx',
      'src/features/pdf/constants/pdfZoom.ts'
    ],
    boundaries: [
      'Renderer feature → PDF engine (React-free) → pdfjs-dist; engine is importable only by the four allowlisted files in docs/ARCHITECTURE.md E.1',
      'Heavy viewer stays behind src/features/pdf/viewer.ts lazy entry; src/features/pdf/index.ts is the light entry',
      'PDF bytes come from main via local-pdf:// protocol (electron/features/pdf/pdfProtocol.ts); renderer never passes filesystem paths to main for arbitrary reads'
    ],
    tests: [
      'src/__tests__/architecture/pdfjs-single-runtime.test.ts',
      'src/__tests__/features/pdf/'
    ],
    constraints: [
      'Single pinned pdfjs-dist runtime/worker; do not add a second viewer or override pdfjs version',
      'renderPageToImage fallback must use engine/captureDocument, not its own getDocument',
      'Viewer is one page/one canvas; cancellation uses RenderingCancelledException via isRenderCancelled',
      'Selection, search and links built on the same viewport as the canvas'
    ]
  },
  {
    task: 'Seçilen metinle ilgili işlemleri düzenle',
    feature: 'pdf',
    primary: [
      'src/features/pdf/hooks/usePdfSelection.ts',
      'src/features/pdf/text/extractSelectedText.ts',
      'src/features/pdf/text/usePdfTextActions.ts',
      'src/features/pdf/text/pdfTextPipeline.ts',
      'src/features/pdf/ui/components/usePdfSelectionMenu.ts',
      'src/features/pdf/ui/components/PdfInlineDraftComposer.tsx',
      'src/features/pdf/ui/components/PdfDraftSlot.tsx'
    ],
    related: [
      'src/features/pdf/text/extractPageTextFromDom.ts',
      'src/features/pdf/text/selectionPage.ts',
      'src/features/pdf/text/pdfTextSerialization.ts',
      'src/app/providers/app-tool/useAiDraftQueue.ts',
      'src/app/providers/ai/pdfSource.ts',
      'src/shared/lib/pdfDocumentIdentity.ts'
    ],
    boundaries: [
      'Selection/text extraction stays inside the pdf feature; draft queue lives in the app shell',
      'Text crossing to AI send flow passes as serializable draft items in app providers, never raw DOM nodes'
    ],
    tests: ['src/__tests__/features/pdf/text/', 'src/__tests__/features/pdf/hooks/'],
    constraints: [
      'Selection menu geometry uses the same viewport/text layer as the rendered page',
      'Keep PDF text extraction React/DOM boundary: DOM reads happen in extractPageTextFromDom only',
      'Do not bypass the pdf barrel when importing from app/shared code'
    ]
  },
  {
    task: 'AI draft davranışını değiştir',
    feature: 'ai',
    primary: [
      'src/app/providers/app-tool/useAiDraftQueue.ts',
      'src/app/providers/app-tool/useDraftSendOrchestration.ts',
      'src/app/providers/ai/bulkSendPlan.ts',
      'src/app/ui/AiSendComposer.tsx',
      'src/app/ui/aiSendComposer/useAiSendComposerState.ts',
      'src/app/ui/aiSendComposer/useComposerSendAction.ts',
      'src/features/ai/hooks/useAiSender.ts'
    ],
    related: [
      'src/features/ai/lib/send/textSendPipeline.ts',
      'src/features/ai/lib/send/imageSendPipeline.ts',
      'src/features/ai/lib/send/cdpTransfer.ts',
      'src/features/ai/lib/send/resolveSendContext.ts',
      'src/features/ai/lib/send/sendResultSemantics.ts',
      'src/app/providers/ai/useAiMessaging.ts',
      'src/app/ui/AiDraftLayer.tsx'
    ],
    boundaries: [
      'Composer/queue state lives in app providers; send pipeline and result semantics live in src/features/ai',
      'Manager/automation operations cross the preload bridge into electron/features/ai-view and electron/features/automation',
      'Selector repair staging lives in src/features/ai/lib/selectorRepair and writes via IPC config handlers'
    ],
    tests: [
      'src/__tests__/app/',
      'src/__tests__/features/ai/',
      'electron/__tests__/features/automation/'
    ],
    constraints: [
      'Only a completed pipeline operation counts as success; DOM-found is not success',
      'Serializable metadata only crosses IPC; never send Element/DOM objects',
      'Draft order (text/image) and consecutive-text merge behavior in bulkSendPlan are intentional'
    ]
  },
  {
    task: 'AI oturumları arasındaki geçişi düzenle',
    feature: 'ai',
    primary: [
      'src/app/providers/ai-context/AiProvider.tsx',
      'src/app/providers/ai-context/contexts.ts',
      'src/app/providers/ai-context/hooks.ts',
      'src/app/providers/ai/useAiTabs.ts',
      'src/app/providers/ai/useAiContentRegistry.ts',
      'src/features/ai/ui/AiViewSurface.tsx',
      'src/features/ai/viewState.ts',
      'src/shared/hooks/aiContent/createAiContentController.ts'
    ],
    related: [
      'src/features/ai/aiViewSurface.ts',
      'src/features/ai/hooks/useAiLifecycleSettings.ts',
      'src/shared/hooks/aiContent/managedViewLifecycle.ts',
      'src/shared/hooks/aiContent/useAiContentLifecycle.ts',
      'electron/features/ai-view/aiWebContentsViewManager.ts',
      'src/app/ui/MainWorkspace.tsx',
      'src/app/ui/FocusOverlay.tsx'
    ],
    boundaries: [
      'AI tabs are React state behind split contexts in src/app/providers/ai-context; no router',
      'Lifecycle owner creates/destroys views; host owner only attaches/detaches geometry',
      'All view operations go through controller → preload → AI_VIEW_* IPC channels'
    ],
    tests: [
      'src/__tests__/features/ai/',
      'src/__tests__/app/',
      'src/__tests__/hooks/',
      'electron/__tests__/features/ai-view/'
    ],
    constraints: [
      'React unmount is a host event and must never destroy a WebContentsView',
      'Generation-scoped events prevent a destroyed view from writing into its replacement',
      'Split contexts are an approved exception (STD-005); do not migrate to Zustand without RFC'
    ]
  },
  {
    task: 'WebContentsView sorununu araştır',
    feature: 'ai',
    primary: [
      'electron/features/ai-view/aiWebContentsViewManager.ts',
      'electron/features/ai-view/aiViewHandlers.ts',
      'electron/features/ai-view/aiViewAttachLifecycle.ts',
      'electron/features/ai-view/aiViewHostSync.ts',
      'electron/features/ai-view/aiViewContract.ts',
      'electron/features/ai-view/aiViewEventBridge.ts',
      'electron/features/ai-view/aiViewTargets.ts'
    ],
    related: [
      'electron/features/ai-view/aiViewPendingClose.ts',
      'electron/features/ai-view/aiViewState.ts',
      'electron/features/ai-view/aiViewCdpSession.ts',
      'electron/features/ai-view/aiViewKeyboardGuard.ts',
      'electron/features/ai-view/aiViewContextMenu.ts',
      'electron/app/window/remoteContentSecurity.ts',
      'electron/app/window/permissionPolicy.ts',
      'src/shared/hooks/aiContent/managedViewLifecycle.ts',
      'src/shared/hooks/aiContent/createAiContentController.ts'
    ],
    boundaries: [
      'Main process owns view lifetime, partition, bounds and navigation policy',
      'Renderer only supplies source key + host token and placeholder rectangle; it cannot name partitions or WebContents',
      'Sync host geometry uses fire-and-forget AI_VIEW_SYNC_HOST; lifecycle uses typed invoke/event channels'
    ],
    tests: [
      'electron/__tests__/features/ai-view/',
      'src/__tests__/hooks/',
      'electron/__tests__/app/window/'
    ],
    constraints: [
      'Never trust renderer geometry/ids without aiViewContract validation',
      'No CSS transform/z-index can cover a WebContentsView; coordinate via view manager/dialog registry',
      'All channel changes update ipcChannels.ts + ipcContract.ts + electronApi.ts + preload/index.ts together'
    ]
  },
  {
    task: 'Yeni bir ayar ekle',
    feature: 'settings',
    primary: [
      'src/shared/constants/storageKeys.ts',
      'shared/constants/appSettingsKeys.ts',
      'src/app/lib/settingsSync.ts',
      'electron/features/settings/appSettingsHandlers.ts',
      'src/features/settings/hooks/useSettings.ts',
      'src/features/settings/ui/SettingsModal.tsx'
    ],
    related: [
      'src/shared/stores/hydratePreferenceStores.ts',
      'src/shared/hooks/useLocalStorage.ts',
      'src/features/settings/ui/modal/settingsTabDefinitions.tsx',
      'src/features/settings/ui/modal/useSettingsModalState.ts',
      'src/shared/i18n/locales/en/settings.json',
      'src/shared/i18n/locales/tr/settings.json'
    ],
    boundaries: [
      'Renderer localStorage is runtime source of truth; mirrored allowlist lives in shared/constants/appSettingsKeys.ts',
      'Main-process writes go through ConfigManager in appSettingsHandlers.ts; only trusted main window sender may call',
      'Cross-process preference keys must be present in both STORAGE_KEYS-facing code and APP_SETTINGS_SYNC_KEYS to persist across wipe'
    ],
    tests: [
      'src/__tests__/app/',
      'src/__tests__/features/settings/',
      'src/__tests__/shared/',
      'electron/__tests__/features/settings/'
    ],
    constraints: [
      'Do not add direct localStorage.setItem outside hooks/store sync path',
      'Keep key names in allowlist; renderer cannot write arbitrary main-store keys',
      'Add translations to both en and tr catalogs'
    ]
  },
  {
    task: 'IPC üzerinden yeni bir işlev ekle',
    feature: '',
    primary: [
      'shared/constants/ipcChannels.ts',
      'shared/types/ipcContract.ts',
      'shared/types/electronApi.ts',
      'electron/preload/index.ts',
      'electron/app/ipcHandlers.ts'
    ],
    related: [
      'electron/core/typedIpcMain.ts',
      'electron/core/ipcSecurity.ts',
      'electron/preload/typedIpcPreload.ts',
      'src/platform/electron/useElectron.ts',
      'src/platform/electron/createBrowserElectronApi.ts',
      'electron/__tests__/core/ipcContract.test.ts',
      'electron/__tests__/preload/preload.test.ts'
    ],
    boundaries: [
      'Renderer → window.electronAPI → typedInvoke → registerIpcHandler → feature handler → IpcResult<T>',
      'Main → webContents.send(event) → onEvent → renderer subscription',
      'No generic invoke(channel) on preload; every method is explicit'
    ],
    tests: [
      'electron/__tests__/core/ipcContract.test.ts',
      'electron/__tests__/preload/preload.test.ts',
      'src/__tests__/platform/'
    ],
    constraints: [
      'Update channel constants, contract maps, ElectronApi, preload, handler and browser stub together',
      'Handlers validate sender with hasTrustedIpcSender and validate unknown payloads',
      'Return IpcResult via success/failure; do not rely on rejected ipcMain.handle promises'
    ]
  },
  {
    task: 'Türkçe çeviriyi düzenle',
    feature: '',
    primary: [
      'src/shared/i18n/locales/tr/',
      'src/shared/i18n/locales/en/',
      'src/shared/i18n/i18next.ts',
      'docs/TERMINOLOGY.md'
    ],
    related: ['src/__tests__/i18n.test.ts', 'src/shared/stores/languageStore.ts'],
    boundaries: [
      'i18n resources are JSON namespaces loaded by src/shared/i18n/i18next.ts',
      'UI keys must exist in both en and tr catalogs'
    ],
    tests: ['src/__tests__/i18n.test.ts'],
    constraints: [
      'Follow docs/TERMINOLOGY.md for consistent Turkish terms',
      'Keep key parity between en and tr namespaces; no hardcoded UI strings'
    ]
  },
  {
    task: 'Cache sorununu araştır',
    feature: '',
    primary: [
      'electron/core/cacheRegistry.ts',
      'electron/core/cacheMonitor.ts',
      'electron/core/cacheScheduler.ts',
      'electron/core/smartCachePolicy.ts',
      'electron/core/cacheCleanup/index.ts'
    ],
    related: [
      'electron/core/cacheCleanup/operations.ts',
      'electron/core/cacheCleanup/idle.ts',
      'electron/core/cacheCleanup/cacheCleanupHelpers.ts',
      'electron/core/systemHandlers/cacheHandlers.ts',
      'electron/core/systemHandlers/cache.ts',
      'shared/constants/cacheLimits.ts',
      'src/features/settings/ui/storage/CacheActionsSection.tsx',
      'src/app/hooks/useCacheThresholdWarning.ts'
    ],
    boundaries: [
      'Main process owns cache accounting and cleanup; renderer reads CACHE_INFO and calls CLEAR_CACHE via IPC',
      'Cache scheduler and startup cleanup run in main; explicit clear goes through system cache handlers'
    ],
    tests: ['electron/__tests__/core/', 'src/__tests__/app/', 'src/__tests__/features/settings/'],
    constraints: [
      'Partition/cache registries and live partition registry must stay in sync',
      'Do not clear active managed-view partitions without lifecycle coordination',
      'Keep interval/threshold constants centralized'
    ]
  },
  {
    task: 'PDF sayfa render problemini incele',
    feature: 'pdf',
    primary: [
      'src/features/pdf/engine/pageRenderer.ts',
      'src/features/pdf/engine/pageCache.ts',
      'src/features/pdf/engine/documentManager.ts',
      'src/features/pdf/native/useNativePdfRender.ts',
      'src/features/pdf/native/useNativePdfPageTransition.ts',
      'src/features/pdf/native/useNativePdfPageState.ts'
    ],
    related: [
      'src/features/pdf/native/useNativePdfEngine.ts',
      'src/features/pdf/native/useNativePdfScaleState.ts',
      'src/features/pdf/native/nativePdfPageTransition.ts',
      'src/features/pdf/errors/pdfRenderErrors.ts',
      'src/features/pdf/ui/components/NativePdfViewer.tsx'
    ],
    boundaries: [
      'Render orchestration in native hooks; canvas sizing/drawing and cancellation primitives in engine',
      'PDF worker configured once in engine/pdfWorker.ts; document options built once in engine/pdfDocumentOptions.ts'
    ],
    tests: [
      'src/__tests__/features/pdf/',
      'src/__tests__/architecture/pdfjs-single-runtime.test.ts'
    ],
    constraints: [
      'One page, one canvas; cancel superseded render and recognize RenderingCancelledException structurally',
      'Dispose document through loadingTask.destroy(); generation counter prevents stale publication',
      'Do not import pdfjs-dist outside engine and the three allowlisted native layer files'
    ]
  },
  {
    task: 'Tasarım bileşenini değiştir',
    feature: '',
    primary: [
      'DESIGN.md',
      'src/shared/styles/modules/_theme.css',
      'src/shared/styles/index.css',
      'src/shared/ui/components/primitives/index.ts',
      'src/app/components/ui/'
    ],
    related: [
      'src/shared/ui/components/Icons.tsx',
      'src/shared/ui/components/primitives/button.tsx',
      'src/shared/ui/components/primitives/icon-button.tsx',
      'src/shared/ui/components/primitives/tooltip.tsx',
      'src/shared/ui/tabStripChrome.ts',
      'src/shared/ui/panelChrome.ts',
      'src/shared/lib/uiUtils.ts'
    ],
    boundaries: [
      'Shared primitives live under src/shared/ui; app-only primitives under src/app/components/ui',
      'Theme tokens defined once in _theme.css; no local color/radius/shadow inventions',
      'src/shared must never import @app/* (shared-no-app rule)'
    ],
    tests: ['src/__tests__/components/', 'src/__tests__/architecture/feature-privacy-gate.test.ts'],
    constraints: [
      'DESIGN.md is binding: HeroUI v3 + Tailwind v4 + Hugeicons only',
      'Native WebContentsView cannot be covered by CSS transforms/z-index; use overlay/view manager coordination',
      'Use semantic tokens and existing motion/z-index scales'
    ]
  },
  {
    task: 'Tarayıcı eklentisiyle ilgili hatayı incele',
    feature: '',
    primary: [
      'extensions/studynative-session-extension/background.js',
      'extensions/studynative-session-extension/lib/bridgeLifecycle.js',
      'extensions/studynative-session-extension/lib/bridgeRequests.js',
      'extensions/studynative-session-extension/lib/cookieSync.js',
      'electron/features/native-messaging/nativeMessagingBridgeHandler.ts',
      'electron/features/native-messaging/nativeMessagingManager.ts'
    ],
    related: [
      'electron/features/native-messaging/nativeMessagingBridgeCookieHandler.ts',
      'electron/features/native-messaging/nativeMessagingCredentials.ts',
      'electron/features/native-messaging/nativeMessagingProfiles.ts',
      'electron/features/native-messaging/nativeMessagingServerLifecycle.ts',
      'electron/features/web-session/siteSessionBridge.ts',
      'electron/features/web-session/siteSessionHandlers.ts',
      'src/features/settings/ui/siteSessions/',
      'src/platform/electron/api/useNativeMessagingApi.ts',
      'shared/constants/siteSessionProtocol.ts'
    ],
    boundaries: [
      'Extension polls loopback HTTP bridge on 127.0.0.1; signed requests identify extension profile; main validates origin/credentials/round/targets',
      'Main re-validates cookie packets and writes into site partitions through web-session service',
      'Renderer observes status/list through platform API hooks and Settings siteSessions UI'
    ],
    tests: [
      'electron/__tests__/features/native-messaging/',
      'electron/__tests__/features/web-session/',
      'src/__tests__/features/settings/'
    ],
    constraints: [
      'Extension selector engine is generated; run npm run generate:extension-engine after picker source changes',
      'Never store or log pairing secret/cookies; keep loopback bridge bound to 127.0.0.1',
      'Packets >512 KB answered with 413 and recorded as packet_too_large; preserve graceful socket handling'
    ]
  }
]
