export const ENTRY_POINTS = [
  {
    name: 'Renderer bootstrap',
    kind: 'bootstrap',
    path: 'src/app/main.tsx',
    symbol: '',
    note: 'Normalizes platform chrome, hydrates settings/preference stores before React mount, installs settings sync/error reporting, renders AppProviders or BrowserFallback/ToastOverlayApp'
  },
  {
    name: 'React application root',
    kind: 'root',
    path: 'src/app/App.tsx',
    symbol: 'App',
    note: 'Composes AppEffects, MainWorkspace/FocusOverlay, AiDraftLayer, AiSendComposer and capture/settings hosts'
  },
  {
    name: 'Toast overlay renderer document',
    kind: 'root',
    path: 'src/app/toast-overlay/ToastOverlayApp.tsx',
    symbol: 'ToastOverlayApp',
    note: 'Rendered in the separate toastOverlay document loaded by the main-process overlay view'
  },
  {
    name: 'Electron main process',
    kind: 'main',
    path: 'electron/app/index.ts',
    note: 'Resolves user-data profile, registers single-instance/shell handling, initializes logger/handlers/protocol/native messaging, starts cache scheduler, creates main window',
    symbol: ''
  },
  {
    name: 'Window creation',
    kind: 'main-window',
    path: 'electron/app/windowManager.ts',
    symbol: 'createWindow',
    note: 'Loads persisted bounds, hardens webContents, sets reveal timing, loads renderer and persists state on close'
  },
  {
    name: 'IPC handler aggregator',
    kind: 'ipc',
    path: 'electron/app/ipcHandlers.ts',
    symbol: 'registerGeneralHandlers',
    note: 'Registers all domain handlers once; only typedIpcMain calls ipcMain.handle'
  },
  {
    name: 'Preload bridge',
    kind: 'preload',
    path: 'electron/preload/index.ts',
    note: 'Exposes typed ElectronApi on window.electronAPI; one explicit method per channel',
    symbol: ''
  },
  {
    name: 'Display media picker preload',
    kind: 'preload',
    path: 'electron/preload/displayMediaPickerPreload.ts',
    note: 'Per-window preload for the screen-source picker with per-instance channel names',
    symbol: ''
  },
  {
    name: 'PDF loading (protocol)',
    kind: 'pdf',
    path: 'electron/features/pdf/pdfProtocol.ts',
    symbol: 'registerPdfProtocol',
    note: 'local-pdf:// allowlist/registry protocol with byte-range serving'
  },
  {
    name: 'PDF viewer controller',
    kind: 'pdf',
    path: 'src/features/pdf/native/useNativePdfController.ts',
    symbol: 'useNativePdfController',
    note: 'Orders engine → document → capture → render → text/annotation/search hooks'
  },
  {
    name: 'AI view lifecycle (main)',
    kind: 'ai-view',
    path: 'electron/features/ai-view/aiWebContentsViewManager.ts',
    note: 'Creates, bounds, tracks and destroys every managed WebContentsView',
    symbol: ''
  },
  {
    name: 'AI view lifecycle (renderer controller)',
    kind: 'ai-view',
    path: 'src/shared/hooks/aiContent/createAiContentController.ts',
    symbol: 'createAiContentController',
    note: 'Renderer-side typed controller caching URL/loading state and issuing AI_VIEW_* IPC calls'
  },
  {
    name: 'Automation script generation',
    kind: 'automation',
    path: 'electron/features/automation/automationHandlers.ts',
    symbol: 'registerAutomationHandlers',
    note: 'Handles GET_AUTOMATION_SCRIPTS and generated script variants for managed views'
  },
  {
    name: 'Extension integration (main bridge)',
    kind: 'extension',
    path: 'electron/features/native-messaging/nativeMessagingManager.ts',
    note: 'Starts loopback bridge, serves signed extension requests and browser install/pairing state',
    symbol: ''
  },
  {
    name: 'Settings persistence (renderer mirror)',
    kind: 'settings',
    path: 'src/app/lib/settingsSync.ts',
    symbol: 'installSettingsSync',
    note: 'Mirrors allowlisted localStorage keys to main and hydrates before mount'
  },
  {
    name: 'Settings persistence (main store)',
    kind: 'settings',
    path: 'electron/features/settings/appSettingsHandlers.ts',
    symbol: 'registerAppSettingsHandlers',
    note: 'ConfigManager-backed app_settings.json IPC handlers with allowlist and trusted sender check'
  }
]
