export const MODULE_DEFINITIONS = [
  {
    id: 'app-shell',
    name: 'Renderer application shell',
    layer: 'renderer-app',
    feature: '',
    prefixes: ['src/app/'],
    description:
      'Composition root: bootstrap, providers, app-level effects, MainWorkspace/FocusOverlay, floating send composer, toast overlay and settings host',
    entryPoints: [
      'src/app/main.tsx',
      'src/app/App.tsx',
      'src/app/providers/AppProviders.tsx',
      'src/app/ui/MainWorkspace.tsx',
      'src/app/ui/FocusOverlay.tsx'
    ],
    publicApi: [
      'src/app/App.tsx',
      'src/app/providers/index.ts',
      'src/app/providers/ai-context/index.ts',
      'src/app/lib/settingsSync.ts',
      'src/app/providers/app-tool/useAiDraftQueue.ts'
    ]
  },
  {
    id: 'feature-ai',
    name: 'AI feature',
    layer: 'renderer-feature',
    feature: 'ai',
    prefixes: ['src/features/ai/'],
    description:
      'AI panel chrome, home page, tab strip, AI sender/pipelines and selector-repair staging on the renderer side',
    entryPoints: [
      'src/features/ai/index.ts',
      'src/features/ai/aiViewSurface.ts',
      'src/features/ai/viewState.ts',
      'src/features/ai/ui/AiViewSurface.tsx',
      'src/features/ai/hooks/useAiSender.ts'
    ],
    publicApi: [
      'src/features/ai/index.ts',
      'src/features/ai/aiViewSurface.ts',
      'src/features/ai/viewState.ts'
    ]
  },
  {
    id: 'feature-pdf',
    name: 'PDF feature',
    layer: 'renderer-feature',
    feature: 'pdf',
    prefixes: ['src/features/pdf/'],
    description:
      'PDF workspace: React-free PDF.js engine, native viewer controller/layers, selection and text extraction, capture, tabs, navigation and zoom',
    entryPoints: [
      'src/features/pdf/index.ts',
      'src/features/pdf/viewer.ts',
      'src/features/pdf/types.ts',
      'src/features/pdf/engine/index.ts',
      'src/features/pdf/native/useNativePdfController.ts'
    ],
    publicApi: [
      'src/features/pdf/index.ts',
      'src/features/pdf/viewer.ts',
      'src/features/pdf/types.ts'
    ]
  },
  {
    id: 'feature-settings',
    name: 'Settings feature',
    layer: 'renderer-feature',
    feature: 'settings',
    prefixes: ['src/features/settings/'],
    description:
      'Settings modal tabs: general, appearance, models/platforms, prompts, selectors, session/extension pairing, storage/cache, updates and about',
    entryPoints: [
      'src/features/settings/index.ts',
      'src/features/settings/ui/SettingsModal.tsx',
      'src/features/settings/hooks/useSettings.ts'
    ],
    publicApi: ['src/features/settings/index.ts']
  },
  {
    id: 'feature-screenshot',
    name: 'Screenshot feature',
    layer: 'renderer-feature',
    feature: 'screenshot',
    prefixes: ['src/features/screenshot/'],
    description: 'Screenshot capture hook and lazy screenshot overlay tool',
    entryPoints: [
      'src/features/screenshot/index.ts',
      'src/features/screenshot/tool.ts',
      'src/features/screenshot/ui/ScreenshotTool.tsx'
    ],
    publicApi: ['src/features/screenshot/index.ts', 'src/features/screenshot/tool.ts']
  },
  {
    id: 'feature-onboarding',
    name: 'Onboarding feature',
    layer: 'renderer-feature',
    feature: 'onboarding',
    prefixes: ['src/features/onboarding/'],
    description: 'First-run language selection dialog',
    entryPoints: [
      'src/features/onboarding/index.ts',
      'src/features/onboarding/ui/LanguageSelectionDialog.tsx'
    ],
    publicApi: ['src/features/onboarding/index.ts']
  },
  {
    id: 'renderer-shared',
    name: 'Renderer shared layer',
    layer: 'renderer-shared',
    feature: '',
    prefixes: ['src/shared/'],
    description:
      'Shared UI primitives/icons, hooks (including aiContent controller), i18n, styles/theme tokens, Zustand stores, constants, logger and utilities',
    entryPoints: [
      'src/shared/hooks/aiContent/createAiContentController.ts',
      'src/shared/styles/index.css',
      'src/shared/styles/modules/_theme.css',
      'src/shared/i18n/i18next.ts',
      'src/shared/stores/hydratePreferenceStores.ts'
    ],
    publicApi: [
      'src/shared/ui/components/primitives/index.ts',
      'src/shared/hooks/index.ts',
      'src/shared/i18n/i18next.ts',
      'src/shared/stores/hydratePreferenceStores.ts'
    ]
  },
  {
    id: 'platform-bridge',
    name: 'Renderer platform adapters',
    layer: 'renderer-platform',
    feature: '',
    prefixes: ['src/platform/'],
    description:
      'The only renderer code that calls window.electronAPI: TanStack Query wrappers, domain API hooks and browser stub for dev:web',
    entryPoints: [
      'src/platform/electron/useElectron.ts',
      'src/platform/electron/createBrowserElectronApi.ts',
      'src/platform/electron/webAiRegistry.ts'
    ],
    publicApi: [
      'src/platform/electron/useElectron.ts',
      'src/platform/electron/createBrowserElectronApi.ts',
      'src/platform/electron/webAiRegistry.ts'
    ]
  },
  {
    id: 'shared-contracts',
    name: 'Cross-process shared contracts and policies',
    layer: 'shared-core',
    feature: '',
    prefixes: ['shared/'],
    description:
      'Platform-agnostic IPC channel names, invoke/event contract types, domain types, selector config/discovery/repair policy and limits',
    entryPoints: [
      'shared/constants/ipcChannels.ts',
      'shared/types/ipcContract.ts',
      'shared/types/electronApi.ts',
      'shared/lib/typedIpc.ts',
      'shared/selectorConfig.ts',
      'shared/selectorRepair/index.ts',
      'shared/selectorDiscovery/index.ts'
    ],
    publicApi: [
      'shared/types/index.ts',
      'shared/selectorRepair/index.ts',
      'shared/selectorDiscovery/index.ts',
      'shared/selectorConfig.ts'
    ]
  },
  {
    id: 'electron-app',
    name: 'Electron main process shell',
    layer: 'electron-main',
    feature: '',
    prefixes: ['electron/app/'],
    description:
      'Main entry, startup/cleanup, window creation and reveal, session partitions, CSP/renderer loading, permissions, remote content security, IPC aggregator and display media picker',
    entryPoints: [
      'electron/app/index.ts',
      'electron/app/windowManager.ts',
      'electron/app/ipcHandlers.ts',
      'electron/app/window/security.ts',
      'electron/app/window/sessions.ts',
      'electron/app/window/remoteContentSecurity.ts',
      'electron/app/window/permissionPolicy.ts'
    ],
    publicApi: [
      'electron/app/index.ts',
      'electron/app/windowManager.ts',
      'electron/app/ipcHandlers.ts'
    ]
  },
  {
    id: 'electron-core',
    name: 'Electron core infrastructure',
    layer: 'electron-main',
    feature: '',
    prefixes: ['electron/core/'],
    description:
      'Config store, logging, CSP builder, IPC plumbing/security, cache accounting and cleanup, partition helpers, updater and system handlers (clipboard, cache, external links)',
    entryPoints: [
      'electron/core/typedIpcMain.ts',
      'electron/core/ipcSecurity.ts',
      'electron/core/configManager.ts',
      'electron/core/logger.ts',
      'electron/core/cacheRegistry.ts',
      'electron/core/cacheCleanup/index.ts',
      'electron/core/systemHandlers/systemHandlers.ts'
    ],
    publicApi: [
      'electron/core/typedIpcMain.ts',
      'electron/core/ipcSecurity.ts',
      'electron/core/configManager.ts',
      'electron/core/logger.ts'
    ]
  },
  {
    id: 'electron-feature-ai',
    name: 'Electron AI config and registry',
    layer: 'electron-main',
    feature: 'ai',
    prefixes: ['electron/features/ai/'],
    description:
      'AI platform registry, built-in platform definitions, custom platforms, per-hostname selector/automation config persistence, sanitization and selector discovery/pick ingest',
    entryPoints: [
      'electron/features/ai/aiConfigHandlers.ts',
      'electron/features/ai/aiRegistryHandlers.ts',
      'electron/features/ai/aiManager.ts',
      'electron/features/ai/platforms/gemini.ts'
    ],
    publicApi: [
      'electron/features/ai/aiConfigHandlers.ts',
      'electron/features/ai/aiRegistryHandlers.ts',
      'electron/features/ai/aiManager.ts'
    ]
  },
  {
    id: 'electron-feature-ai-view',
    name: 'Managed WebContentsView surface',
    layer: 'electron-main',
    feature: 'ai',
    prefixes: ['electron/features/ai-view/'],
    description:
      'Owns every embedded remote WebContentsView: targets, attach/lifecycle, bounds sync, event bridge, contract validation, pending close, CDP text/image transfer, keyboard guard and context menu',
    entryPoints: [
      'electron/features/ai-view/aiWebContentsViewManager.ts',
      'electron/features/ai-view/aiViewHandlers.ts',
      'electron/features/ai-view/aiViewTargets.ts',
      'electron/features/ai-view/aiViewContract.ts',
      'electron/features/ai-view/aiViewEventBridge.ts'
    ],
    publicApi: [
      'electron/features/ai-view/aiViewHandlers.ts',
      'electron/features/ai-view/aiWebContentsViewManager.ts',
      'electron/features/ai-view/aiViewTargets.ts'
    ]
  },
  {
    id: 'electron-feature-automation',
    name: 'Automation runtime and selector engine',
    layer: 'electron-main',
    feature: 'ai',
    prefixes: ['electron/features/automation/'],
    description:
      'Generates and injects DOM automation scripts for focusing, inserting text, clicking send, validating selectors, picking elements and runtime selector repair',
    entryPoints: [
      'electron/features/automation/automationHandlers.ts',
      'electron/features/automation/automationScripts.ts',
      'electron/features/automation/selectorEngine/buildSelectorEngine.ts',
      'electron/features/automation/lib/dom/pickerDomRuntime.ts'
    ],
    publicApi: [
      'electron/features/automation/automationHandlers.ts',
      'electron/features/automation/automationScripts.ts'
    ]
  },
  {
    id: 'electron-feature-native-messaging',
    name: 'Loopback extension bridge',
    layer: 'electron-main',
    feature: '',
    prefixes: ['electron/features/native-messaging/'],
    description:
      'Loopback HTTP bridge for the Chrome extension: pairing/credentials, signed requests, profiles, presence, cookie/selector intake, broadcasts and extension bundle install/repair',
    entryPoints: [
      'electron/features/native-messaging/nativeMessagingManager.ts',
      'electron/features/native-messaging/nativeMessagingHandlers.ts',
      'electron/features/native-messaging/nativeMessagingBridgeHandler.ts',
      'electron/features/native-messaging/extensionInstaller.ts'
    ],
    publicApi: [
      'electron/features/native-messaging/nativeMessagingManager.ts',
      'electron/features/native-messaging/nativeMessagingHandlers.ts'
    ]
  },
  {
    id: 'electron-feature-web-session',
    name: 'Site session import service',
    layer: 'electron-main',
    feature: '',
    prefixes: ['electron/features/web-session/'],
    description:
      'Per-site Chrome session import: target derivation, switch config, cookie routing/import/wipe, locks, partitions, quarantine, list cache and IPC handlers',
    entryPoints: [
      'electron/features/web-session/siteSessionHandlers.ts',
      'electron/features/web-session/siteSessionService.ts',
      'electron/features/web-session/siteSessionBridge.ts',
      'electron/features/web-session/siteSessionImporter.ts'
    ],
    publicApi: [
      'electron/features/web-session/siteSessionHandlers.ts',
      'electron/features/web-session/siteSessionService.ts'
    ]
  },
  {
    id: 'electron-feature-pdf',
    name: 'PDF protocol service',
    layer: 'electron-main',
    feature: 'pdf',
    prefixes: ['electron/features/pdf/'],
    description:
      'Custom local-pdf:// protocol serving allowlisted registered PDF files with byte-range support and cleanup',
    entryPoints: [
      'electron/features/pdf/pdfProtocol.ts',
      'electron/features/pdf/pdfStreamUtils.ts'
    ],
    publicApi: ['electron/features/pdf/pdfProtocol.ts']
  },
  {
    id: 'electron-feature-screenshot',
    name: 'Screenshot handlers',
    layer: 'electron-main',
    feature: 'screenshot',
    prefixes: ['electron/features/screenshot/'],
    description: 'Screen capture IPC handlers and clipboard snapshot ledger',
    entryPoints: [
      'electron/features/screenshot/screenshotHandlers.ts',
      'electron/features/screenshot/screenshotClipboardLedger.ts'
    ],
    publicApi: ['electron/features/screenshot/screenshotHandlers.ts']
  },
  {
    id: 'electron-feature-settings',
    name: 'App settings mirror',
    layer: 'electron-main',
    feature: 'settings',
    prefixes: ['electron/features/settings/'],
    description: 'Main-process ConfigManager mirror for allowlisted renderer preference keys',
    entryPoints: ['electron/features/settings/appSettingsHandlers.ts'],
    publicApi: ['electron/features/settings/appSettingsHandlers.ts']
  },
  {
    id: 'electron-feature-shell-open',
    name: 'Shell integration and open-with',
    layer: 'electron-main',
    feature: '',
    prefixes: ['electron/features/shell-open/'],
    description: 'OS shell integration install/status and shell-opened PDF path parsing/delivery',
    entryPoints: [
      'electron/features/shell-open/shellOpenHandlers.ts',
      'electron/features/shell-open/shellIntegrationManager.ts',
      'electron/features/shell-open/parseShellPdfPaths.ts'
    ],
    publicApi: ['electron/features/shell-open/shellOpenHandlers.ts']
  },
  {
    id: 'electron-feature-toast-overlay',
    name: 'Native toast overlay',
    layer: 'electron-main',
    feature: '',
    prefixes: ['electron/features/toast-overlay/'],
    description: 'Main-owned transparent toast overlay WebContentsView above managed remote views',
    entryPoints: [
      'electron/features/toast-overlay/toastOverlayHandlers.ts',
      'electron/features/toast-overlay/toastOverlayView.ts',
      'electron/features/toast-overlay/toastOverlayContract.ts'
    ],
    publicApi: ['electron/features/toast-overlay/toastOverlayHandlers.ts']
  },
  {
    id: 'electron-preload',
    name: 'Electron preload bridge',
    layer: 'electron-preload',
    feature: '',
    prefixes: ['electron/preload/'],
    description:
      'contextBridge exposure of one typed method per allowed IPC channel, payload caps and result unwrapping; separate display-media picker preload',
    entryPoints: [
      'electron/preload/index.ts',
      'electron/preload/typedIpcPreload.ts',
      'electron/preload/displayMediaPickerPreload.ts'
    ],
    publicApi: ['electron/preload/index.ts']
  },
  {
    id: 'chrome-extension',
    name: 'Chrome extension',
    layer: 'extension',
    feature: '',
    prefixes: ['extensions/studynative-session-extension/'],
    description:
      'MV3 extension: service worker bridge client, side panel, cookie sync, Magic Selector picker and behavioral learning content scripts',
    entryPoints: [
      'extensions/studynative-session-extension/manifest.json',
      'extensions/studynative-session-extension/background.js',
      'extensions/studynative-session-extension/sidepanel.js',
      'extensions/studynative-session-extension/content/picker.js'
    ],
    publicApi: ['extensions/studynative-session-extension/manifest.json']
  },
  {
    id: 'tooling-scripts',
    name: 'Repository tooling scripts',
    layer: 'tooling',
    feature: '',
    prefixes: ['scripts/'],
    description:
      'Development, build and quality/security gate scripts invoked by npm scripts and CI',
    entryPoints: [
      'scripts/dev.mjs',
      'scripts/build-electron.mjs',
      'scripts/check-repo-hygiene.mjs'
    ],
    publicApi: []
  },
  {
    id: 'project-config',
    name: 'Project configuration',
    layer: 'config',
    feature: '',
    prefixes: ['config/', '.github/', '.husky/', '.vscode/', 'installer/', 'patches/', 'security/'],
    files: [
      '.editorconfig',
      '.env.example',
      '.gitattributes',
      '.gitignore',
      '.npmrc',
      '.prettierignore',
      'DESIGN.md',
      'LICENSE',
      'package.json',
      'package-lock.json',
      'tsconfig.json',
      'eslint.config.mjs',
      'vite.config.mts',
      'vitest.config.mts'
    ],
    description: 'Build, lint, TypeScript, test, CI, packaging, editor and security configuration',
    entryPoints: [
      'package.json',
      'config/dependency-cruiser.cjs',
      'vite.config.mts',
      'vitest.config.mts'
    ],
    publicApi: []
  },
  {
    id: 'documentation',
    name: 'Documentation',
    layer: 'docs',
    feature: '',
    prefixes: ['docs/'],
    files: ['README.md', 'README_TR.md', 'DESIGN.md', 'LICENSE'],
    description:
      'Authoritative architecture, coding standard, design system, terminology and user documentation',
    entryPoints: ['docs/ARCHITECTURE.md', 'docs/CODING_STANDARD.md', 'DESIGN.md', 'README.md'],
    publicApi: []
  },
  {
    id: 'renderer-tests',
    name: 'Renderer and architecture tests',
    layer: 'test',
    feature: '',
    prefixes: ['src/__tests__/'],
    description:
      'Vitest suites for renderer features, shared code, platform adapters and architecture/security gates',
    entryPoints: ['src/__tests__/setup.ts'],
    publicApi: []
  },
  {
    id: 'electron-tests',
    name: 'Electron main process tests',
    layer: 'test',
    feature: '',
    prefixes: ['electron/__tests__/'],
    description: 'Vitest Node-environment suites for Electron app, core, features and preload',
    entryPoints: ['electron/__tests__/extensionVmHarness.ts'],
    publicApi: []
  }
]
