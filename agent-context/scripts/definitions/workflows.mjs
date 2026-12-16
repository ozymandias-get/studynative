export const WORKFLOWS = [
  {
    name: 'Ayarları başlangıçta yükleme / değiştirme',
    steps: [
      { label: 'Renderer bootstrap', path: 'src/app/main.tsx' },
      { label: 'settingsSync hydrate/mirror', path: 'src/app/lib/settingsSync.ts' },
      { label: 'Platform API/queries', path: 'src/platform/electron/api/useSettingsSystemApi.ts' },
      { label: 'Preload typedInvoke', path: 'electron/preload/index.ts' },
      {
        label: 'IPC handler (trusted sender)',
        path: 'electron/features/settings/appSettingsHandlers.ts'
      },
      { label: 'ConfigManager JSON store', path: 'electron/core/configManager.ts' }
    ]
  },
  {
    name: 'PDF açma ve görüntüleme',
    steps: [
      { label: 'PDF open actions', path: 'src/features/pdf/hooks/usePdfOpenActions.ts' },
      { label: 'Platform PDF API', path: 'src/platform/electron/api/usePdfApi.ts' },
      { label: 'Main PDF protocol', path: 'electron/features/pdf/pdfProtocol.ts' },
      {
        label: 'Renderer viewer controller',
        path: 'src/features/pdf/native/useNativePdfController.ts'
      },
      { label: 'PDF engine document manager', path: 'src/features/pdf/engine/documentManager.ts' },
      { label: 'PDF.js worker/dist', path: 'src/features/pdf/engine/pdfWorker.ts' }
    ]
  },
  {
    name: 'Seçili metni AI composer/draft akışına aktarma',
    steps: [
      { label: 'Selection hook', path: 'src/features/pdf/hooks/usePdfSelection.ts' },
      { label: 'Text pipeline/serialization', path: 'src/features/pdf/text/pdfTextPipeline.ts' },
      { label: 'Draft queue (app)', path: 'src/app/providers/app-tool/useAiDraftQueue.ts' },
      { label: 'Bulk send planning', path: 'src/app/providers/ai/bulkSendPlan.ts' },
      {
        label: 'Draft send orchestration',
        path: 'src/app/providers/app-tool/useDraftSendOrchestration.ts'
      },
      { label: 'AI sender pipeline', path: 'src/features/ai/lib/send/textSendPipeline.ts' },
      { label: 'AI view CDP/script via IPC', path: 'electron/features/ai-view/aiViewHandlers.ts' },
      {
        label: 'Managed WebContentsView',
        path: 'electron/features/ai-view/aiWebContentsViewManager.ts'
      }
    ]
  },
  {
    name: 'AI sekmesi oluşturma / uyutma / kapatma',
    steps: [
      { label: 'AI tab state', path: 'src/app/providers/ai/useAiTabs.ts' },
      {
        label: 'Content controller',
        path: 'src/shared/hooks/aiContent/createAiContentController.ts'
      },
      {
        label: 'Managed view lifecycle reconciliation',
        path: 'src/shared/hooks/aiContent/managedViewLifecycle.ts'
      },
      { label: 'AI view handlers/targets', path: 'electron/features/ai-view/aiViewHandlers.ts' },
      {
        label: 'WebContentsView manager',
        path: 'electron/features/ai-view/aiWebContentsViewManager.ts'
      },
      { label: 'Pending close/destroy', path: 'electron/features/ai-view/aiViewPendingClose.ts' }
    ]
  },
  {
    name: 'Chrome eklentisinden site oturumu içe aktarma',
    steps: [
      {
        label: 'Extension service worker + cookie sync',
        path: 'extensions/studynative-session-extension/lib/cookieSync.js'
      },
      {
        label: 'Main loopback bridge handler',
        path: 'electron/features/native-messaging/nativeMessagingBridgeCookieHandler.ts'
      },
      {
        label: 'Web-session bridge/cookie router',
        path: 'electron/features/web-session/siteSessionBridge.ts'
      },
      {
        label: 'Site session importer (partition cookies)',
        path: 'electron/features/web-session/siteSessionImporter.ts'
      },
      {
        label: 'Settings siteSessions UI',
        path: 'src/features/settings/ui/siteSessions/useSiteSessionsState.ts'
      }
    ]
  },
  {
    name: 'Screenshot alma ve clipboard akışı',
    steps: [
      { label: 'Screenshot hook', path: 'src/features/screenshot/hooks/useScreenshot.ts' },
      {
        label: 'Screenshot pipeline (app)',
        path: 'src/app/providers/app-tool/useScreenshotPipeline.ts'
      },
      { label: 'Platform API', path: 'src/platform/electron/api/useSystemApi.ts' },
      {
        label: 'Main screenshot handlers',
        path: 'electron/features/screenshot/screenshotHandlers.ts'
      },
      {
        label: 'Clipboard ledger',
        path: 'electron/features/screenshot/screenshotClipboardLedger.ts'
      }
    ]
  },
  {
    name: 'PDF sayfa görüntüsü (capture) üretimi',
    steps: [
      {
        label: 'Active document registry',
        path: 'src/features/pdf/lib/activePdfDocumentRegistry.ts'
      },
      { label: 'Capture hooks', path: 'src/features/pdf/capture/usePdfCaptureActions.ts' },
      { label: 'Render page fallback', path: 'src/features/pdf/lib/renderPageToImage.ts' },
      { label: 'Engine capture adapter', path: 'src/features/pdf/engine/captureDocument.ts' }
    ]
  }
]
