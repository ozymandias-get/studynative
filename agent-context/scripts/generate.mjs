/**
 * StudyNative agent-context generator.
 *
 * Scans tracked repository files, extracts TypeScript/TSX symbols and
 * imports with the TypeScript compiler API, and writes the deterministic
 * indexes under agent-context/. Re-running on the same tree produces the
 * same bytes and never touches a file whose content is unchanged.
 *
 * Usage:
 *   node agent-context/scripts/generate.mjs
 */
import { execSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import ts from 'typescript'

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url))
export const CONTEXT_DIR = path.resolve(SCRIPT_DIR, '..')
export const ROOT = path.resolve(CONTEXT_DIR, '..')

export const GENERATOR_VERSION = '1.0.0'
export const SCHEMA_VERSION = 1

export const EXCLUDED_PREFIXES = [
  'node_modules/',
  'dist/',
  'dist-electron/',
  'release/',
  'coverage/',
  '.cache/',
  'reports/',
  'artifacts/',
  'agent-context/'
]
export const EXCLUDED_FILES = new Set(['AGENTS.md'])

const TEST_FILE_PATTERN = /(^|\/)(__tests__\/|[^/]+\.(?:test|spec)\.(?:ts|tsx|js|jsx|mjs|cjs)$)/
const TEST_SUITE_PATTERN = /\/[^/]+\.(?:test|spec)\.(?:ts|tsx|js|jsx|mjs|cjs)$/

const KEY_FILE_DESCRIPTIONS = {
  '.editorconfig': 'Editor formatting defaults shared by contributors',
  '.env.example': 'Example environment variables; contains placeholders, not secrets',
  '.gitattributes': 'Git line-ending and binary handling rules',
  '.gitignore': 'Git ignore rules for build output, local configs and caches',
  '.npmrc': 'npm configuration and install-script policy',
  '.prettierignore': 'Paths excluded from Prettier formatting checks',
  '.vscode/extensions.json': 'Recommended editor extensions',
  '.vscode/settings.json': 'Workspace editor settings',
  '.husky/pre-commit': 'Husky pre-commit hook: hygiene, advisory checks and lint-staged',
  '.husky/commit-msg': 'Husky commit-message hook: commitlint',
  '.github/workflows/build.yml':
    'Release-only CI workflow: quality gates, build and GitHub release',
  '.github/dependabot.yml': 'Dependabot update configuration',
  '.github/CONTRIBUTING.md': 'Contribution workflow, branch and commit conventions',
  '.github/SECURITY.md': 'Security reporting policy',
  '.github/ISSUE_TEMPLATE/config.yml': 'Issue template chooser configuration',
  'DESIGN.md': 'Binding UI design system and visual rules for StudyNative',
  'README.md': 'Primary English project overview, setup and usage guide',
  'README_TR.md': 'Turkish project overview, setup and usage guide',
  LICENSE: 'MIT license text',
  'package.json': 'Project manifest, npm scripts, dependencies, build and tool configuration',
  'package-lock.json': 'npm dependency lockfile (metadata only, not parsed)',
  'tsconfig.json':
    'Root TypeScript solution configuration with path aliases and project references',
  'eslint.config.mjs': 'ESLint flat configuration including architecture import boundaries',
  'vite.config.mts': 'Vite renderer build/dev configuration and PDF.js asset staging',
  'vitest.config.mts': 'Vitest renderer/main test projects, aliases and coverage thresholds',
  'config/dependency-cruiser.cjs': 'Architecture boundary rules enforced by dependency-cruiser',
  'config/jscpd.json': 'Duplicate-code detection configuration',
  'config/semgrep.yml': 'Semgrep security scanning rules configuration',
  'config/tsconfig.app.json': 'TypeScript configuration for the renderer project',
  'config/tsconfig.node.json': 'TypeScript configuration for Electron main/preload output',
  'config/tsconfig.node.test.json': 'TypeScript configuration covering Electron tests',
  'config/vite.aliases.mts': 'Shared Vite path alias map',
  'installer/installer.nsh': 'NSIS installer customization script',
  'patches/eslint-plugin-react+7.37.5.patch': 'patch-package patch applied after npm install',
  'resources/icon.ico': 'Windows application icon asset (binary)',
  'resources/icon.png': 'Application icon asset (binary)',
  'security/audit-exceptions.json': 'Allowlisted dependency audit exceptions with reasons',
  'docs/ARCHITECTURE.md': 'Authoritative architecture, process boundaries and import rules',
  'docs/CODING_STANDARD.md': 'Authoritative coding standard and quality gates',
  'docs/ROADMAP.md': 'Maintainer roadmap of active work areas',
  'docs/TERMINOLOGY.md': 'Terminology standard for UI, code and translations',
  'docs/windows-installer.md': 'Windows installer identity, packaging and signing notes',
  'scripts/build-electron.mjs': 'Runs vite build with ELECTRON=1 for the Electron renderer output',
  'scripts/check-audit.mjs': 'Dependency audit gate using allowlisted exceptions',
  'scripts/check-audit.d.mts': 'Type declarations for the audit gate test surface',
  'scripts/check-declaration-consistency.mjs':
    'Checks Node floor and dependency declaration consistency',
  'scripts/check-declaration-consistency.d.mts':
    'Type declarations for the declaration consistency gate',
  'scripts/check-electron-security.mjs':
    'Runs Electronegativity and fails on HIGH/CRITICAL findings',
  'scripts/check-electron-security.d.mts': 'Type declarations for the Electron security gate',
  'scripts/check-file-sizes.mjs': 'Enforces source file line-count limits',
  'scripts/check-repo-hygiene.mjs':
    'Fails when generated artifacts or non-portable paths are tracked',
  'scripts/check-semgrep.mjs': 'Runs Semgrep on production sources and fails on ERROR findings',
  'scripts/check-type-coverage.mjs': 'Runs type-coverage thresholds for renderer and node projects',
  'scripts/check-version-consistency.mjs':
    'Checks README version badge and release tag consistency',
  'scripts/dev.mjs': 'Starts Vite dev server and Electron for local development',
  'scripts/ensure-electron-runtime.mjs': 'Verifies the extracted Electron runtime binary integrity',
  'scripts/generate-extension-selector-engine.mjs':
    'Generates or checks the bundled extension selector engine',
  'extensions/studynative-session-extension/manifest.json':
    'Chrome MV3 extension manifest and permissions',
  'extensions/studynative-session-extension/sidepanel.html': 'Extension side-panel HTML shell',
  'extensions/studynative-session-extension/sidepanel.css': 'Extension side-panel styling',
  'extensions/studynative-session-extension/README.md':
    'Extension architecture, pairing and build variants guide',
  'extensions/studynative-session-extension/THIRD_PARTY_NOTICES.md':
    'Third-party notices for bundled extension code',
  'extensions/studynative-session-extension/content/selector-engine.js':
    'Generated selector engine bundled from picker sources (see generate-extension-selector-engine.mjs)',
  'shared/constants/ipcChannels.ts':
    'Single source of IPC channel names used by preload, main and tests',
  'shared/types/ipcContract.ts': 'Typed IPC invoke request and event contract maps',
  'shared/types/electronApi.ts': 'Typed surface exposed on window.electronAPI',
  'src/index.html': 'Renderer HTML entry document',
  'src/vite-env.d.ts': 'Vite client type declarations',
  'src/types/assets.d.ts': 'Asset import type declarations',
  'src/types/fontsource.d.ts': 'Fontsource package type declarations',
  'src/features/ai/index.ts': 'AI feature public barrel',
  'src/features/pdf/index.ts': 'PDF feature public barrel (light entry point)',
  'src/features/settings/index.ts': 'Settings feature public barrel',
  'src/features/screenshot/index.ts': 'Screenshot feature public barrel',
  'src/features/onboarding/index.ts': 'Onboarding feature public barrel'
}

const MODULE_DEFINITIONS = [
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

const FEATURE_GUIDES = [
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

const ENTRY_POINTS = [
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

const WORKFLOWS = [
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

export function gitExec(args) {
  try {
    return execSync(`git ${args}`, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  } catch {
    return ''
  }
}

export function listTrackedFiles() {
  const output = gitExec('ls-files -z')
  if (!output) return []
  return output
    .split('\0')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .filter((file) => !file.includes('\\'))
    .filter((file) => !EXCLUDED_FILES.has(file))
    .filter((file) => !EXCLUDED_PREFIXES.some((prefix) => file.startsWith(prefix)))
    .filter((file) => isSafeRepoPath(file))
    .sort((left, right) => left.localeCompare(right))
}

function isSafeRepoPath(file) {
  if (!file || path.isAbsolute(file)) return false
  const normalized = file.replaceAll('\\', '/')
  if (normalized.split('/').includes('..')) return false
  const absolute = path.resolve(ROOT, normalized)
  const relativePath = path.relative(ROOT, absolute)
  if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) return false
  try {
    const linkStats = statSync(absolute, { throwIfNoEntry: false })
    if (!linkStats) return true
    return !linkStats.isSymbolicLink()
  } catch {
    return true
  }
}

export function isTestFile(file) {
  return TEST_FILE_PATTERN.test(file)
}

export function isTestSuiteFile(file) {
  return TEST_SUITE_PATTERN.test(file)
}

export function isTsSource(file) {
  return /\.(ts|tsx|mts|cts)$/.test(file)
}

export function isIndexableCode(file) {
  return /\.(ts|tsx)$/.test(file) && !isTestFile(file) && !file.endsWith('.d.ts')
}

function isBinaryFile(file) {
  return /\.(png|ico|jpg|jpeg|gif|webp|bmp|icns|woff2?|ttf|otf|eot|zip|pdf)$/i.test(file)
}

export function classifyFile(file) {
  const extension = path.extname(file).toLowerCase()
  const isTest = isTestFile(file)
  let category = 'Configuration'
  let layer = 'config'
  let moduleId = 'project-config'
  let feature = ''

  if (isTest) {
    category = 'Tests'
    layer = 'test'
    if (file.startsWith('electron/__tests__/')) {
      moduleId = 'electron-tests'
      const match = file.match(/^electron\/__tests__\/features\/([^/]+)\//)
      if (match) feature = match[1]
    } else {
      moduleId = 'renderer-tests'
      const match = file.match(/^src\/__tests__\/features\/([^/]+)\//)
      if (match) feature = match[1]
    }
  } else if (file.startsWith('electron/preload/')) {
    category = 'Electron preload'
    layer = 'electron-preload'
    moduleId = 'electron-preload'
  } else if (file.startsWith('electron/app/')) {
    category = 'Electron main process'
    layer = 'electron-main'
    moduleId = 'electron-app'
  } else if (file.startsWith('electron/core/')) {
    category = 'Electron main process'
    layer = 'electron-main'
    moduleId = 'electron-core'
  } else if (file.startsWith('electron/features/')) {
    category = 'Electron main process'
    layer = 'electron-main'
    const match = file.match(/^electron\/features\/([^/]+)\//)
    const electronModuleMap = {
      ai: 'electron-feature-ai',
      'ai-view': 'electron-feature-ai-view',
      automation: 'electron-feature-automation',
      'native-messaging': 'electron-feature-native-messaging',
      'web-session': 'electron-feature-web-session',
      pdf: 'electron-feature-pdf',
      screenshot: 'electron-feature-screenshot',
      settings: 'electron-feature-settings',
      'shell-open': 'electron-feature-shell-open',
      'toast-overlay': 'electron-feature-toast-overlay'
    }
    moduleId = match ? electronModuleMap[match[1]] || 'electron-core' : 'electron-core'
    if (match && ['ai', 'automation'].includes(match[1])) feature = 'ai'
    if (match === 'pdf') feature = 'pdf'
    if (match === 'screenshot') feature = 'screenshot'
    if (match === 'settings') feature = 'settings'
  } else if (file.startsWith('shared/')) {
    category = 'Shared contracts'
    layer = 'shared-core'
    moduleId = 'shared-contracts'
  } else if (file.startsWith('src/features/')) {
    category = 'Production source'
    const match = file.match(/^src\/features\/([^/]+)\//)
    feature = match ? match[1] : ''
    layer = 'renderer-feature'
    moduleId = feature ? `feature-${feature}` : 'feature-pdf'
  } else if (file.startsWith('src/app/')) {
    category = 'Renderer'
    layer = 'renderer-app'
    moduleId = 'app-shell'
  } else if (file.startsWith('src/shared/')) {
    category = 'Renderer'
    layer = 'renderer-shared'
    moduleId = 'renderer-shared'
  } else if (file.startsWith('src/platform/')) {
    category = 'Renderer'
    layer = 'renderer-platform'
    moduleId = 'platform-bridge'
  } else if (file.startsWith('extensions/')) {
    category = 'Browser extensions'
    layer = 'extension'
    moduleId = 'chrome-extension'
  } else if (file.startsWith('scripts/')) {
    category = 'Scripts'
    layer = 'tooling'
    moduleId = 'tooling-scripts'
  } else if (
    file.startsWith('docs/') ||
    ['README.md', 'README_TR.md', 'DESIGN.md', 'LICENSE'].includes(file)
  ) {
    category = extension === '.png' ? 'Assets' : 'Documentation'
    layer = 'docs'
    moduleId = 'documentation'
  } else if (file.startsWith('resources/') || /\.(png|ico|jpg|jpeg|svg|gif|webp)$/i.test(file)) {
    category = 'Assets'
    layer = 'assets'
    moduleId = 'project-config'
  } else if (file.startsWith('src/') && extension !== '.css' && !file.endsWith('.html')) {
    category = 'Renderer'
    layer = 'renderer-shared'
    moduleId = 'renderer-shared'
  } else if (file.startsWith('src/')) {
    category = 'Renderer'
    layer = 'renderer-shared'
    moduleId = 'renderer-shared'
  }

  if (category === 'Documentation' && file.startsWith('docs/screenshots/')) {
    category = 'Assets'
  }

  return {
    extension: extension.replace('.', '') || 'none',
    binary: isBinaryFile(file),
    category,
    layer,
    module: moduleId,
    feature
  }
}

function cleanComment(raw) {
  return raw
    .replace(/^\/\*+/, '')
    .replace(/\*+\/$/, '')
    .replace(/^\/\//, '')
    .split('\n')
    .map((line) => line.replace(/^\s*\*? ?/, '').trim())
    .filter((line) => line.length > 0)
    .filter((line) => !/^@\w/.test(line))
    .join(' ')
    .replaceAll(/\s+/g, ' ')
    .trim()
}

export function firstSentence(text, maxLength = 180) {
  const match = text.match(/^(.+?[.!?])(\s|$)/)
  const sentence = (match ? match[1] : text).trim()
  if (sentence.length <= maxLength) return sentence
  return `${sentence.slice(0, maxLength - 1).trimEnd()}…`
}

function extractLeadingComment(sourceFile, text) {
  const fullText = text.replace(/^#![^\n]*\n/, '')
  const offset = text.length - fullText.length
  const ranges = ts.getLeadingCommentRanges(fullText, 0)
  if (!ranges) return ''
  for (const range of ranges) {
    if (offset > 0 && range.pos === 0 && range.end <= offset) continue
    const raw = text.slice(range.pos, range.end)
    const cleaned = cleanComment(raw)
    if (cleaned.length < 12) continue
    if (/^(eslint|@ts-|prettier-ignore|istanbul)/i.test(cleaned)) continue
    return firstSentence(cleaned)
  }
  return ''
}

function extractFirstLineComment(text) {
  const lines = text.split('\n').slice(0, 12)
  for (const line of lines) {
    const match = line.match(/^\s*\/\/\s*(.+)$/)
    if (match && match[1].trim().length > 10) return firstSentence(match[1].trim())
    const block = line.match(/^\s*\/\*\s*(.+?)\s*\*\/\s*$/)
    if (block && block[1].trim().length > 10) return firstSentence(block[1].trim())
  }
  return ''
}

function hasExportModifier(node) {
  const modifiers = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined
  return Boolean(
    modifiers && modifiers.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)
  )
}

function hasDefaultModifier(node) {
  const modifiers = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined
  return Boolean(
    modifiers && modifiers.some((modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword)
  )
}

function classifyVariable(name, initializer, file, sourceText) {
  if (!initializer) return 'Constant'
  let expression = initializer
  if (ts.isAsExpression(expression) || ts.isSatisfiesExpression(expression)) {
    expression = expression.expression
  }
  if (ts.isArrowFunction(expression) || ts.isFunctionExpression(expression)) {
    if (/^use[A-Z]/.test(name)) return 'Hook'
    if (/^[A-Z]/.test(name) && file.endsWith('.tsx')) return 'Component'
    return 'Function'
  }
  if (ts.isCallExpression(expression)) {
    const callee = expression.expression.getText()
    if (callee === 'createContext' || callee.endsWith('.createContext')) return 'Context'
    if (
      (callee === 'create' || callee.endsWith('.create')) &&
      (/^use[A-Z]\w*Store$/.test(name) || sourceText.includes("from 'zustand'"))
    ) {
      return 'Store'
    }
    if (
      /^(create|build|make|register|load)[A-Z]/.test(name) ||
      /Service$/.test(name) ||
      /^create[A-Z]/.test(callee)
    ) {
      return 'Service'
    }
    return 'Constant'
  }
  return 'Constant'
}

function tagsForSymbol(kind, name, file) {
  const tags = []
  if (kind === 'Hook') tags.push('hook')
  if (kind === 'Component') tags.push('component')
  if (kind === 'Store') tags.push('store')
  if (kind === 'Context') tags.push('context')
  if (/^register.*Handlers$/.test(name)) tags.push('ipc-handler')
  if (file === 'shared/constants/ipcChannels.ts' || file === 'shared/types/ipcContract.ts') {
    tags.push('ipc-contract')
  }
  if (/(^|\/)index\.ts$/.test(file) || /(^|\/)(aiViewSurface|viewer|tool)\.ts$/.test(file))
    tags.push('barrel')
  return tags
}

function createSymbol(file, name, kind, line, exported, tags) {
  return {
    id: '',
    name,
    kind,
    file,
    exported,
    line,
    tags: [...new Set(tags)].sort((left, right) => left.localeCompare(right))
  }
}

function extractSymbols(sourceFile, file) {
  const symbols = []
  const sourceText = sourceFile.getFullText()
  const lineOf = (node) =>
    sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1

  for (const statement of sourceFile.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name) {
      const name = statement.name.text
      let kind = 'Function'
      if (/^use[A-Z]/.test(name)) kind = 'Hook'
      else if (/^[A-Z]/.test(name) && file.endsWith('.tsx')) kind = 'Component'
      if (/^register.*Handlers$/.test(name)) kind = 'Handler'
      const exported = hasExportModifier(statement)
      if (exported) {
        const tags = tagsForSymbol(kind, name, file)
        if (kind === 'Handler') tags.push('ipc-handler')
        if (hasDefaultModifier(statement)) tags.push('default-export')
        symbols.push(createSymbol(file, name, kind, lineOf(statement), true, tags))
      }
      continue
    }
    if (ts.isClassDeclaration(statement) && statement.name) {
      const name = statement.name.text
      const exported = hasExportModifier(statement)
      if (exported) {
        const kind = file.endsWith('.tsx') && /^[A-Z]/.test(name) ? 'Component' : 'Class'
        const tags = tagsForSymbol(kind, name, file)
        if (hasDefaultModifier(statement)) tags.push('default-export')
        symbols.push(createSymbol(file, name, kind, lineOf(statement), true, tags))
      }
      continue
    }
    if (ts.isInterfaceDeclaration(statement)) {
      if (hasExportModifier(statement)) {
        symbols.push(
          createSymbol(
            file,
            statement.name.text,
            'Interface',
            lineOf(statement),
            true,
            tagsForSymbol('Interface', statement.name.text, file)
          )
        )
      }
      continue
    }
    if (ts.isTypeAliasDeclaration(statement)) {
      if (hasExportModifier(statement)) {
        symbols.push(
          createSymbol(
            file,
            statement.name.text,
            'Type',
            lineOf(statement),
            true,
            tagsForSymbol('Type', statement.name.text, file)
          )
        )
      }
      continue
    }
    if (ts.isEnumDeclaration(statement)) {
      if (hasExportModifier(statement)) {
        symbols.push(
          createSymbol(
            file,
            statement.name.text,
            'Enum',
            lineOf(statement),
            true,
            tagsForSymbol('Enum', statement.name.text, file)
          )
        )
      }
      continue
    }
    if (ts.isVariableStatement(statement)) {
      if (!hasExportModifier(statement)) continue
      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name)) continue
        const name = declaration.name.text
        const kind = classifyVariable(name, declaration.initializer, file, sourceText)
        symbols.push(
          createSymbol(file, name, kind, lineOf(statement), true, tagsForSymbol(kind, name, file))
        )
      }
      continue
    }
    if (ts.isExportAssignment(statement)) {
      let expression = statement.expression
      if (
        ts.isCallExpression(expression) &&
        ts.isIdentifier(expression.expression) &&
        ['memo', 'forwardRef'].includes(expression.expression.text) &&
        expression.arguments.length > 0
      ) {
        expression = expression.arguments[0]
      }
      const exportedName = ts.isIdentifier(expression)
        ? expression.text
        : statement.isExportEquals
          ? 'export='
          : 'default'
      const kind =
        exportedName !== 'default' && /^[A-Z]/.test(exportedName) && file.endsWith('.tsx')
          ? 'Component'
          : 'DefaultExport'
      symbols.push(
        createSymbol(file, exportedName, kind, lineOf(statement), true, [
          'default-export',
          ...tagsForSymbol(kind, exportedName, file)
        ])
      )
      continue
    }
    if (ts.isExportDeclaration(statement)) {
      if (statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier)) {
        const specifier = statement.moduleSpecifier.text
        const declarationKind = statement.isTypeOnly ? 'TypeReExport' : 'ReExport'
        if (statement.exportClause && ts.isNamedExports(statement.exportClause)) {
          for (const element of statement.exportClause.elements) {
            const exportedName = element.name.text
            const tags = ['barrel', ...tagsForSymbol('ReExport', exportedName, file)]
            if (declarationKind === 'TypeReExport') tags.push('type-only')
            symbols.push(
              createSymbol(file, exportedName, declarationKind, lineOf(element), true, tags)
            )
          }
        } else {
          const tags = ['barrel', 'star-reexport']
          if (declarationKind === 'TypeReExport') tags.push('type-only')
          symbols.push(
            createSymbol(
              file,
              `* from '${specifier}'`,
              declarationKind,
              lineOf(statement),
              true,
              tags
            )
          )
        }
      } else if (statement.exportClause && ts.isNamedExports(statement.exportClause)) {
        for (const element of statement.exportClause.elements) {
          const localName = element.propertyName ? element.propertyName.text : element.name.text
          const exportedName = element.name.text
          const tags = tagsForSymbol('LocalExport', exportedName, file)
          if (statement.isTypeOnly) tags.push('type-only')
          symbols.push(
            createSymbol(file, exportedName, 'LocalExport', lineOf(element), true, [
              ...tags,
              ...(localName !== exportedName ? [`local:${localName}`] : [])
            ])
          )
        }
      }
    }
  }

  return symbols
}

const ALIAS_MAP = {
  '@app/': 'src/app/',
  '@shared/': 'src/shared/',
  '@shared-core/': 'shared/',
  '@electron/': 'electron/',
  '@ui/': 'src/shared/ui/',
  '@features/': 'src/features/',
  '@platform/': 'src/platform/'
}

function resolveSpecifier(fromFile, specifier) {
  if (!specifier || specifier.startsWith('node:')) return ''
  let base = ''
  for (const [alias, target] of Object.entries(ALIAS_MAP)) {
    if (specifier.startsWith(alias)) {
      base = `${target}${specifier.slice(alias.length)}`
      break
    }
  }
  if (!base) {
    if (!specifier.startsWith('.')) return ''
    base = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), specifier))
  }
  const candidates = []
  if (base.endsWith('.js')) {
    candidates.push(`${base.slice(0, -3)}.ts`, `${base.slice(0, -3)}.tsx`)
  } else if (base.endsWith('.mjs')) {
    candidates.push(`${base.slice(0, -4)}.mts`, `${base.slice(0, -4)}.ts`)
  }
  candidates.push(base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`)
  for (const candidate of candidates) {
    const normalized = candidate.replace(/^\.\//, '')
    if (!normalized || normalized.startsWith('..')) continue
    const absolute = path.resolve(ROOT, normalized)
    const relativePath = path.relative(ROOT, absolute)
    if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) continue
    const stats = statSync(absolute, { throwIfNoEntry: false })
    if (stats && stats.isFile() && !stats.isSymbolicLink()) {
      return normalized.replaceAll('\\', '/')
    }
  }
  return ''
}

function collectImports(sourceFile, file, includeDynamic) {
  const imports = []
  const add = (specifier, kind, line, names) => {
    const resolved = resolveSpecifier(file, specifier)
    if (!resolved) return
    imports.push({ specifier, target: resolved, kind, line, names })
  }
  const lineOf = (node) =>
    sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1

  for (const statement of sourceFile.statements) {
    if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
      const specifier = statement.moduleSpecifier.text
      const clause = statement.importClause
      let kind = 'import'
      let names = []
      if (clause) {
        if (clause.isTypeOnly) {
          kind = 'type-only'
        } else if (clause.namedBindings && ts.isNamedImports(clause.namedBindings)) {
          const elements = clause.namedBindings.elements
          if (elements.length > 0 && elements.every((element) => element.isTypeOnly)) {
            kind = 'type-only'
          }
          names = elements.map((element) => element.name.text)
        }
        if (clause.name) names.unshift(clause.name.text)
      }
      add(specifier, kind, lineOf(statement), names)
    }
    if (
      ts.isExportDeclaration(statement) &&
      statement.moduleSpecifier &&
      ts.isStringLiteral(statement.moduleSpecifier)
    ) {
      const kind = statement.isTypeOnly ? 'type-only-reexport' : 're-export'
      add(statement.moduleSpecifier.text, kind, lineOf(statement), [])
    }
  }
  if (includeDynamic) {
    const visit = (node) => {
      if (
        ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword &&
        node.arguments.length > 0 &&
        ts.isStringLiteral(node.arguments[0])
      ) {
        add(node.arguments[0].text, 'dynamic', lineOf(node), [])
      }
      ts.forEachChild(node, visit)
    }
    visit(sourceFile)
  }
  return imports
}

function extractTestTitle(sourceFile) {
  let title = ''
  const visit = (node) => {
    if (title) return
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      ['describe', 'suite'].includes(node.expression.text) &&
      node.arguments.length > 0 &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      title = node.arguments[0].text
      return
    }
    ts.forEachChild(node, visit)
  }
  visit(sourceFile)
  return title
}

function extractTestFileInfo(file, text) {
  const sourceFile = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
  const imports = collectImports(sourceFile, file, true)
  const targets = []
  for (const entry of imports) {
    if (isTestFile(entry.target)) continue
    if (!isTsSource(entry.target) && !entry.target.endsWith('.js')) continue
    targets.push(entry.target)
  }
  const tests = []
  const literalTargets = []
  const collectMocks = (node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === 'vi' &&
      node.expression.name.text === 'mock' &&
      node.arguments.length > 0 &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      const resolved = resolveSpecifier(file, node.arguments[0].text)
      if (resolved && !isTestFile(resolved)) tests.push(resolved)
    }
    if (
      ts.isStringLiteral(node) &&
      /^(src|electron|shared|config|scripts|extensions|docs)\/[^'\\n]+\.(ts|tsx|js|mjs|cjs|json|md|css)$/.test(
        node.text
      )
    ) {
      literalTargets.push(node.text)
    }
    ts.forEachChild(node, collectMocks)
  }
  collectMocks(sourceFile)
  return {
    title: extractTestTitle(sourceFile),
    targets: [...new Set([...targets, ...tests])].sort((left, right) => left.localeCompare(right)),
    literalTargets: [...new Set(literalTargets)].sort((left, right) => left.localeCompare(right))
  }
}

function extractIpcChannels(text) {
  const sourceFile = ts.createSourceFile(
    'shared/constants/ipcChannels.ts',
    text,
    ts.ScriptTarget.Latest,
    true
  )
  const channels = []
  for (const statement of sourceFile.statements) {
    if (!ts.isVariableStatement(statement)) continue
    for (const declaration of statement.declarationList.declarations) {
      if (!ts.isIdentifier(declaration.name) || declaration.name.text !== 'IPC_CHANNELS') continue
      if (!declaration.initializer || !ts.isAsExpression(declaration.initializer)) continue
      const objectLiteral = declaration.initializer.expression
      if (!ts.isObjectLiteralExpression(objectLiteral)) continue
      for (const property of objectLiteral.properties) {
        if (!ts.isPropertyAssignment(property) || !ts.isIdentifier(property.name)) continue
        if (!ts.isStringLiteral(property.initializer)) continue
        channels.push({ key: property.name.text, value: property.initializer.text })
      }
    }
  }
  return channels
}

function testKindFor(file, text, imports) {
  if (file.startsWith('src/__tests__/architecture/')) return 'architecture'
  if (
    /security/i.test(file) ||
    /ipcSecurity|permissionPolicy|permissionConsent|remoteContentSecurity|externalLinkPolicy/.test(
      file
    )
  ) {
    return 'security'
  }
  if (
    file.startsWith('electron/__tests__/preload/') ||
    /ipcContract|typedIpcMain|ipcHandlers/.test(file)
  ) {
    return 'ipc'
  }
  if (
    file.includes('extension') ||
    file.includes('native-messaging') ||
    text.includes('studynative-session-extension') ||
    imports.some((target) => target.startsWith('extensions/'))
  ) {
    return 'extension'
  }
  if (file.endsWith('.tsx') || text.includes('@testing-library/react')) return 'component'
  if (text.includes('vi.mock(') || imports.length > 8) return 'integration'
  return 'unit'
}

function testEnvironmentFor(file) {
  const nodeTestPatterns = [
    /^electron\/__tests__\/app\//,
    /^electron\/__tests__\/core\//,
    /^electron\/__tests__\/features\/pdf\//,
    /^electron\/__tests__\/features\/screenshot\//,
    /^electron\/__tests__\/features\/ai\//,
    /^electron\/__tests__\/features\/web-session\//,
    /^electron\/__tests__\/features\/native-messaging\//,
    /^electron\/__tests__\/features\/shell-open\//,
    /^electron\/__tests__\/preload\//
  ]
  return nodeTestPatterns.some((pattern) => pattern.test(file)) ? 'main' : 'renderer'
}

function describeFileFallback(file, info) {
  if (KEY_FILE_DESCRIPTIONS[file]) return KEY_FILE_DESCRIPTIONS[file]
  if (file.startsWith('src/shared/i18n/locales/')) {
    const match = file.match(/locales\/(en|tr)\/(.+)\.json$/)
    if (match)
      return `${match[1] === 'tr' ? 'Turkish' : 'English'} translation catalog: ${match[2]}`
  }
  if (file.endsWith('.css')) {
    return `Stylesheet: ${path.posix.basename(file)} (CSS rules, verified by path)`
  }
  if (file.endsWith('.json')) {
    return info.comment || 'unverified (JSON data/config without module comment)'
  }
  if (info.comment) return info.comment
  if (info.isTest) {
    const importedCount = info.targets ? info.targets.length : 0
    if (info.title) return `Test suite: ${firstSentence(info.title, 140)}`
    if (importedCount > 0) return `Test suite importing ${importedCount} first-party module(s)`
    return 'unverified'
  }
  if (info.kind === 'barrel' && info.exportCount > 0) {
    return `Barrel re-exporting ${info.exportCount} symbol entry(ies)`
  }
  if (file.endsWith('index.ts') && info.exportCount === 0)
    return 'Module entry (no exports detected)'
  return 'unverified'
}

export async function buildModel() {
  const tracked = listTrackedFiles()
  const fileSet = new Set(tracked)
  const fileMap = new Map()
  const symbolsByFile = new Map()
  const importsByFile = new Map()
  const allSymbols = []
  const dependencies = []
  const contentHashes = []
  const textCache = new Map()

  for (const file of tracked) {
    const absolute = path.resolve(ROOT, file)
    const bytes = readFileSync(absolute)
    const hash = createHash('sha256').update(bytes).digest('hex')
    contentHashes.push(`${file}\0${hash}`)
    const classification = classifyFile(file)
    const entry = {
      path: file,
      extension: classification.extension,
      binary: classification.binary,
      category: classification.category,
      layer: classification.layer,
      module: classification.module,
      feature: classification.feature,
      lines: 0,
      bytes: bytes.length,
      hash,
      responsibility: '',
      entryExports: [],
      relatedTests: [],
      testKind: '',
      testEnvironment: '',
      verifiedTargets: [],
      candidateTargets: [],
      unverified: false
    }
    fileMap.set(file, entry)

    if (classification.binary) {
      entry.responsibility =
        KEY_FILE_DESCRIPTIONS[file] || 'Binary asset (metadata only, content not parsed)'
      continue
    }

    let text = ''
    try {
      text = bytes.toString('utf8')
    } catch {
      text = ''
    }
    textCache.set(file, text)
    entry.lines = text.length === 0 ? 0 : text.split('\n').length

    if (isIndexableCode(file)) {
      const sourceFile = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
      const symbols = extractSymbols(sourceFile, file)
      const localSymbols = symbols.map((symbol) => ({
        ...symbol,
        feature: classification.feature || classification.module
      }))
      symbolsByFile.set(file, localSymbols)
      for (const symbol of localSymbols) {
        allSymbols.push(symbol)
      }
      const imports = collectImports(sourceFile, file, true)
      importsByFile.set(file, imports)
      for (const imp of imports) {
        if (!fileSet.has(imp.target)) continue
        if (isTestFile(imp.target)) continue
        dependencies.push({
          from: file,
          to: imp.target,
          kind: imp.kind,
          specifier: imp.specifier,
          names: [...new Set(imp.names)].sort((left, right) => left.localeCompare(right))
        })
      }
      entry.entryExports = [...new Set(localSymbols.map((symbol) => symbol.name))].slice(0, 12)
      if (/(^|\/)index\.ts$/.test(file) && localSymbols.length > 0) {
        entry.kind = 'barrel'
      } else {
        entry.kind = 'source'
      }
      entry.responsibility = describeFileFallback(file, {
        comment: extractLeadingComment(sourceFile, text),
        kind: entry.kind,
        exportCount: localSymbols.length,
        isTest: false
      })
    } else if (isTestFile(file)) {
      if (isTestSuiteFile(file)) {
        const testInfo = extractTestFileInfo(file, text)
        const testKind = testKindFor(file, text, testInfo.targets)
        const environment = testEnvironmentFor(file)
        entry.category = 'Tests'
        entry.testKind = testKind
        entry.testEnvironment = environment
        entry.verifiedTargets = [
          ...new Set([
            ...testInfo.targets.filter((target) => fileSet.has(target)),
            ...testInfo.literalTargets.filter(
              (target) => fileSet.has(target) && !isTestFile(target)
            )
          ])
        ].sort((left, right) => left.localeCompare(right))
        entry.responsibility = describeFileFallback(file, {
          comment: extractLeadingComment(
            ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true),
            text
          ),
          isTest: true,
          title: testInfo.title,
          targets: entry.verifiedTargets
        })
      } else {
        const sourceFile = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
        entry.category = 'Tests'
        entry.kind = 'test-helper'
        entry.testKind = 'helper'
        entry.responsibility =
          extractLeadingComment(sourceFile, text) ||
          (file === 'src/__tests__/setup.ts'
            ? 'Vitest shared setup file (jsdom matchers and global test mocks)'
            : 'Test helper or harness (not a Vitest test suite)')
      }
    } else if (/\.(mjs|js|mts|cjs)$/.test(file)) {
      const sourceFile = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
      entry.responsibility =
        KEY_FILE_DESCRIPTIONS[file] || extractLeadingComment(sourceFile, text) || 'unverified'
      entry.kind = 'script'
    } else if (/\.(json|jsonc)$/.test(file)) {
      entry.responsibility =
        KEY_FILE_DESCRIPTIONS[file] || extractFirstLineComment(text) || 'unverified'
      entry.kind = 'config'
    } else if (/\.(css|html|md|yml|yaml|nsh|patch|txt)$/.test(file)) {
      const comment =
        file.endsWith('.css') || file.endsWith('.html') ? '' : extractFirstLineComment(text)
      const mdTitle = file.endsWith('.md')
        ? text
            .split('\n')
            .find((line) => line.startsWith('# '))
            ?.replace(/^#\s+/, '')
            .trim()
        : ''
      entry.responsibility =
        KEY_FILE_DESCRIPTIONS[file] ||
        (mdTitle ? `Documentation: ${firstSentence(mdTitle, 120)}` : '') ||
        comment ||
        (file.endsWith('.css') ? `Stylesheet: ${path.posix.basename(file)}` : 'unverified')
      entry.kind = 'doc'
    } else {
      entry.responsibility = KEY_FILE_DESCRIPTIONS[file] || 'unverified'
      entry.kind = 'other'
    }

    if (entry.responsibility === 'unverified') entry.unverified = true
  }

  // Build verified test associations and unverified filename candidates.
  const tests = []
  const baseNameIndex = new Map()
  for (const file of tracked) {
    if (isTestFile(file) || isIndexableCode(file) === false) continue
    const base = path.posix
      .basename(file)
      .replace(/\.(ts|tsx)$/, '')
      .replace(/\.(test|spec)$/, '')
    if (!baseNameIndex.has(base)) baseNameIndex.set(base, [])
    baseNameIndex.get(base).push(file)
  }

  for (const file of tracked) {
    if (!isTestSuiteFile(file)) continue
    const entry = fileMap.get(file)
    const verified = entry.verifiedTargets
    const base = path.posix
      .basename(file)
      .replace(/\.(test|spec)\.(ts|tsx|js|jsx|mjs|cjs)$/, '')
      .replace(/\.(extended|lifecycle|contract|gate|runtime|dom|integration|unit)$/, '')
    const candidates = (baseNameIndex.get(base) || []).filter(
      (target) => !verified.includes(target)
    )
    entry.candidateTargets = candidates
    tests.push({
      id: file,
      path: file,
      kind: entry.testKind,
      environment: entry.testEnvironment,
      verifiedTargets: [...verified],
      candidateTargets: [...candidates]
    })

    for (const target of verified) {
      const targetEntry = fileMap.get(target)
      if (targetEntry && !targetEntry.relatedTests.includes(file)) {
        targetEntry.relatedTests.push(file)
      }
    }
  }

  for (const entry of fileMap.values()) {
    entry.relatedTests.sort((left, right) => left.localeCompare(right))
  }

  // Symbols: stabilize ids and sort deterministically.
  const symbolIdCounts = new Map()
  const sortedSymbols = allSymbols.sort(
    (left, right) =>
      left.file.localeCompare(right.file) ||
      left.line - right.line ||
      left.name.localeCompare(right.name) ||
      left.kind.localeCompare(right.kind)
  )
  for (const symbol of sortedSymbols) {
    const baseId = `${symbol.file}#${symbol.kind}#${symbol.name}`
    const count = (symbolIdCounts.get(baseId) || 0) + 1
    symbolIdCounts.set(baseId, count)
    symbol.id = count === 1 ? baseId : `${baseId}#${count}`
  }

  // IPC channel cross-references (AST-backed channel definition + token usage scan).
  const ipcChannelDefinitions = fileMap.has('shared/constants/ipcChannels.ts')
    ? extractIpcChannels(
        readFileSync(path.resolve(ROOT, 'shared/constants/ipcChannels.ts'), 'utf8')
      )
    : []
  const ipcChannels = ipcChannelDefinitions.map((channel) => {
    const token = `IPC_CHANNELS.${channel.key}`
    const definitionToken = `'${channel.value}'`
    const referencedBy = []
    for (const file of tracked) {
      if (!isTsSource(file) || isTestFile(file)) continue
      const text = textCache.get(file) || ''
      if (
        text.includes(token) ||
        (file !== 'shared/constants/ipcChannels.ts' && text.includes(definitionToken))
      ) {
        referencedBy.push(file)
      }
    }
    referencedBy.sort((left, right) => left.localeCompare(right))
    return {
      key: channel.key,
      value: channel.value,
      referencedBy
    }
  })
  ipcChannels.sort((left, right) => left.key.localeCompare(right.key))

  // Deduplicate and sort dependencies.
  const dependencySeen = new Set()
  const sortedDependencies = dependencies
    .sort(
      (left, right) =>
        left.from.localeCompare(right.from) ||
        left.to.localeCompare(right.to) ||
        left.kind.localeCompare(right.kind)
    )
    .filter((edge) => {
      const key = `${edge.from}\0${edge.to}\0${edge.kind}`
      if (dependencySeen.has(key)) return false
      dependencySeen.add(key)
      return true
    })

  const fileEntries = [...fileMap.values()].sort((left, right) =>
    left.path.localeCompare(right.path)
  )
  const manifestFiles = fileEntries.map((entry) => ({
    path: entry.path,
    kind: entry.kind || entry.extension,
    category: entry.category,
    layer: entry.layer,
    module: entry.module,
    feature: entry.feature,
    responsibility: entry.responsibility,
    entryExports: [...entry.entryExports].sort((left, right) => left.localeCompare(right)),
    relatedTests: [...entry.relatedTests].sort((left, right) => left.localeCompare(right)),
    lines: entry.lines,
    bytes: entry.bytes,
    binary: entry.binary,
    unverified: entry.unverified
  }))

  const manifestSymbols = sortedSymbols.map((symbol) => ({
    id: symbol.id,
    name: symbol.name,
    kind: symbol.kind,
    file: symbol.file,
    exported: symbol.exported,
    line: symbol.line,
    feature: symbol.feature,
    module: fileMap.get(symbol.file)?.module || '',
    tags: symbol.tags
  }))

  const modules = buildModules(fileEntries, manifestSymbols, sortedDependencies)
  const manifestTests = tests
    .map((test) => ({
      id: test.id,
      path: test.path,
      kind: test.kind,
      environment: test.environment,
      verifiedTargets: test.verifiedTargets,
      candidateTargets: test.candidateTargets
    }))
    .sort((left, right) => left.path.localeCompare(right.path))

  const sourceHash = createHash('sha256')
    .update([...contentHashes].sort((left, right) => left.localeCompare(right)).join('\n'))
    .digest('hex')
  // Kept null on purpose: embedding HEAD would make the manifest differ after
  // the commit that ships the same source tree. Freshness is tracked by sourceHash.
  const sourceCommit = null

  const manifest = {
    schemaVersion: SCHEMA_VERSION,
    generatorVersion: GENERATOR_VERSION,
    generatedAt: null,
    sourceCommit,
    sourceHash,
    files: manifestFiles,
    symbols: manifestSymbols,
    modules,
    dependencies: sortedDependencies.map((edge) => ({
      from: edge.from,
      to: edge.to,
      kind: edge.kind,
      specifier: edge.specifier,
      names: edge.names
    })),
    tests: manifestTests,
    ipcChannels
  }

  const model = {
    manifest,
    fileMap,
    fileEntries,
    tracked,
    symbolsByFile,
    importsByFile,
    tests
  }

  const outputs = await renderOutputs(model)
  return { manifest, model, outputs }
}

function buildModules(fileEntries, symbols, dependencies) {
  const moduleByFile = new Map(fileEntries.map((entry) => [entry.path, entry.module]))
  const moduleEdges = new Map()
  for (const edge of dependencies) {
    const fromModule = moduleByFile.get(edge.from)
    const toModule = moduleByFile.get(edge.to)
    if (!fromModule || !toModule || fromModule === toModule) continue
    const key = `${fromModule}->${toModule}`
    if (!moduleEdges.has(key)) {
      moduleEdges.set(key, {
        from: fromModule,
        to: toModule,
        runtime: 0,
        typeOnly: 0,
        reExport: 0,
        dynamic: 0
      })
    }
    const record = moduleEdges.get(key)
    if (edge.kind === 'type-only') record.typeOnly += 1
    else if (edge.kind === 'dynamic') record.dynamic += 1
    else if (edge.kind.includes('reexport')) record.reExport += 1
    else record.runtime += 1
  }
  const edges = [...moduleEdges.values()].sort(
    (left, right) => left.from.localeCompare(right.from) || left.to.localeCompare(right.to)
  )

  return MODULE_DEFINITIONS.map((definition) => {
    const ownedFiles = fileEntries
      .filter((entry) => entry.module === definition.id)
      .map((entry) => entry.path)
    const ownedSet = new Set(ownedFiles)
    const publicApi = (definition.publicApi || []).filter((entry) => ownedSet.has(entry))
    const moduleSymbols = symbols.filter((symbol) => ownedSet.has(symbol.file))
    const outgoing = edges
      .filter((edge) => edge.from === definition.id)
      .map((edge) => ({
        module: edge.to,
        runtime: edge.runtime,
        typeOnly: edge.typeOnly,
        reExport: edge.reExport,
        dynamic: edge.dynamic
      }))
    const incoming = edges
      .filter((edge) => edge.to === definition.id)
      .map((edge) => ({
        module: edge.from,
        runtime: edge.runtime,
        typeOnly: edge.typeOnly,
        reExport: edge.reExport,
        dynamic: edge.dynamic
      }))
    return {
      id: definition.id,
      name: definition.name,
      layer: definition.layer,
      feature: definition.feature,
      description: definition.description,
      ownerPaths: [...(definition.prefixes || []), ...(definition.files || [])],
      files: ownedFiles,
      entryPoints: (definition.entryPoints || []).filter((entry) => ownedSet.has(entry)),
      publicApi,
      symbolCount: moduleSymbols.length,
      dependsOn: outgoing,
      usedBy: incoming,
      constraints: []
    }
  }).sort((left, right) => left.id.localeCompare(right.id))
}

function escapeCell(value) {
  return String(value)
    .replaceAll('\\', '\\\\')
    .replaceAll('|', '\\|')
    .replaceAll('\n', ' ')
    .replaceAll('\r', ' ')
    .trim()
}

function mdTable(headers, rows) {
  const lines = []
  lines.push(`| ${headers.map(escapeCell).join(' | ')} |`)
  lines.push(`| ${headers.map(() => '---').join(' | ')} |`)
  for (const row of rows) {
    lines.push(`| ${row.map(escapeCell).join(' | ')} |`)
  }
  return lines.join('\n')
}

function shortList(items, max = 6) {
  if (items.length === 0) return '—'
  if (items.length <= max) return items.map((item) => `\`${item}\``).join(', ')
  return `${items
    .slice(0, max)
    .map((item) => `\`${item}\``)
    .join(', ')} (+${items.length - max} more)`
}

function moduleDependencyText(list) {
  if (list.length === 0) return '—'
  return list
    .map((entry) => {
      const parts = []
      if (entry.runtime) parts.push(`${entry.runtime} runtime`)
      if (entry.typeOnly) parts.push(`${entry.typeOnly} type-only`)
      if (entry.reExport) parts.push(`${entry.reExport} re-export`)
      if (entry.dynamic) parts.push(`${entry.dynamic} dynamic`)
      return `\`${entry.module}\` (${parts.join(', ')})`
    })
    .join(', ')
}

function renderReadme(manifest) {
  const counts = {
    files: manifest.files.length,
    symbols: manifest.symbols.length,
    modules: manifest.modules.length,
    deps: manifest.dependencies.length,
    tests: manifest.tests.length,
    ipc: manifest.ipcChannels.length
  }
  return `# StudyNative Agent Context

Bu dizin, agentlarin StudyNative kaynak kodunu minimum gereksiz okumayla anlamasi icin uretilmis
navigasyon ve bilgi altyapisidir. Kaynak kodun yerine gecmez; kritik davranisi her zaman ilgili
kaynak dosyadan dogrulayin.

## Baslangic sirasi

1. Repo kokundeki \`AGENTS.md\` dosyasini okuyun.
2. Bu README uzerinden goreve uygun indeksi secin.
3. Yalnizca ilgili modul ve dosyalari inceleyin.
4. Kaynak koddan kritik bilgileri dogrulayin.
5. \`docs/ARCHITECTURE.md\`, \`docs/CODING_STANDARD.md\` ve UI islerinde \`DESIGN.md\` kurallarina uyun.
6. Ilgili testleri calistirin.
7. Kod degisikligi indeksleri etkiliyorsa \`npm run agent:generate\` calistirin.

## Dosya rehberi

${mdTable(
  ['Dosya', 'Ne zaman okunur'],
  [
    [
      '`FILE_INDEX.md`',
      'Bir dosyanin katmani, modulu, sorumlulugu, exportlari ve iliskili testlerini bulmak icin'
    ],
    [
      '`SYMBOL_INDEX.md`',
      'Sembol turleri, modul bazli yogunluk ve public barrel/entry sembollerini gormek icin'
    ],
    ['`MODULE_MAP.md`', 'Mimari moduller, sorumluluklar, public API ve modul iliskileri icin'],
    [
      '`DEPENDENCY_MAP.md`',
      'Katman sinirlari, import turleri, IPC iliskileri ve etki alani analizi icin'
    ],
    ['`ENTRY_POINTS.md`', 'Uygulama giris noktalari ve dogrulanmis calisma akislari icin'],
    ['`FEATURE_MAP.md`', 'Gorev tanimindan baslanacak dosyalara gitmek icin (agent odakli)'],
    ['`TEST_MAP.md`', 'Degisiklik sonrasi hangi testlerin calistirilacagini bulmak icin'],
    ['`CHANGE_GUIDE.md`', 'Guvenli degisiklik kurallari ve mevcut standartlara referanslar icin'],
    [
      '`manifest.json`',
      'Tum dosya, sembol, bagimlilik, modul, test ve IPC kayitlarinin makine okunur hali'
    ],
    ['`manifest.schema.json`', 'manifest.json icin JSON Schema tanimi']
  ]
)}

## Sayilar

${mdTable(
  ['Kayit', 'Adet'],
  [
    ['Indekslenen dosya', String(counts.files)],
    ['Sembol (TS/TSX, testler haric)', String(counts.symbols)],
    ['Modul', String(counts.modules)],
    ['Statik bagimlilik kenari', String(counts.deps)],
    ['Test dosyasi', String(counts.tests)],
    ['IPC kanali', String(counts.ipc)]
  ]
)}

## Komutlar

\`\`\`bash
node agent-context/scripts/generate.mjs
node agent-context/scripts/validate.mjs
\`\`\`

\`npm run agent:generate\` ve \`npm run agent:check\` ayni komutlari calistirir.

- \`generate\`: izlenen (git tracked) dosyalari tarar, AST ile sembol ve import grafigi cikarir, ciktilari
  yazar. Degismeyen dosyaya dokunmaz; ayni kaynak agaci ayni baytlari uretir.
- \`validate\`: hicbir dosyayi degistirmez; indeksin guncelligini, manifest semasini, duplicate kayitlari,
  eksik dosyalari, silinmis dosya referanslarini ve URL/path traversal riskini denetler. Hata varsa
  sifir disi exit code dondurur.

## Kapsam ve dislama

- Kaynak: \`git ls-files\` ile listelenen izlenen dosyalar (repo-relative, forward slash).
- Dislanan: bu \`agent-context/\` dizini (kendini indeksleme dongusunu onlemek icin), \`AGENTS.md\`,
  ve zaten git tarafindan izlenmeyen \`node_modules/\`, \`dist/\`, \`release/\`, \`coverage/\`, \`.cache/\`.
- Symlink, mutlak yol ve repo disina cikan yollar reddedilir.
- Binary dosyalar yalnizca metadata (boyut, tur, kategori) olarak indekslenir; icerik okunmaz.
- \`.env\` degerleri, API anahtarlari, kullanici profili, oturum cookie'leri veya cache icerigi indekslenmez.
- \`.env.example\` yalnizca dosya metadata'si ile listelenir, icerigi manifest'e kopyalanmaz.

## Guncellik ve determinizm

- \`manifest.sourceHash\`, indekslenen tum dosyalarin icerik hash'inden hesaplanir; \`sourceCommit\` commit hash'i
  her commit'te degismemesi icin \`null\` birakilir.
- \`generatedAt\` bilinçli olarak \`null\`dur; her calistirmada anlamsiz git diff olusmaz.
- Butun diziler deterministik siralamaya sahiptir; UTF-8 ve LF satir sonu kullanilir.
- Indeksler yalnizca gelistirme ortami araclaridir; production bundle'a dahil edilmez.

## Bilinen dogrulanamayanlar

- Modül aciklamasi olmayan kaynak dosyalarda \`responsibility\` alani \`unverified\` olarak isaretlenir.
- Test dosyalarinin dosya adindan turetilen aday eslesmeleri \`candidateTargets\` altinda tutulur ve
  dogrulanmis import iliskisi (\`verifiedTargets\`) sayilmaz.
- IPC kanal kullanimi statik \`IPC_CHANNELS.<KEY>\` tokeni veya kanal degerinin metin gecisiyle
  bulunur; dinamik olarak olusturulan kanal adlari statik olarak dogrulanamaz.
`
}

function renderFileIndex(model) {
  const { manifest } = model
  const coveredCategories = [
    'Production source',
    'Renderer',
    'Electron main process',
    'Electron preload',
    'Shared contracts',
    'Browser extensions',
    'Tests',
    'Scripts',
    'Configuration',
    'Documentation',
    'Assets'
  ]
  const lines = []
  lines.push('# FILE INDEX')
  lines.push('')
  lines.push(
    'Bu dosya, `git ls-files` ile izlenen ve projeyle iliskili tum dosyalarin eksiksiz envanteridir. ' +
      'Aciklamalar kaynak dosyanin modul yorumundan veya dogrulanmis yapilandirma bilgisinden gelir; ' +
      'statik kaniti olmayan aciklamalar `unverified` olarak isaretlenir. Tam makine kaydi: `manifest.json` (`files`).'
  )
  lines.push('')
  lines.push(`Toplam dosya: **${manifest.files.length}**`)
  lines.push('')
  lines.push('## Kategori ozeti')
  lines.push('')
  const categoryRows = coveredCategories.map((category) => [
    category,
    String(manifest.files.filter((file) => file.category === category).length)
  ])
  const otherCategories = [...new Set(manifest.files.map((file) => file.category))].filter(
    (category) => !coveredCategories.includes(category)
  )
  for (const category of otherCategories) {
    categoryRows.push([
      category,
      String(manifest.files.filter((file) => file.category === category).length)
    ])
  }
  lines.push(mdTable(['Kategori', 'Dosya'], categoryRows))
  lines.push('')
  lines.push('## Dosyalar')
  lines.push('')

  for (const category of [...coveredCategories, ...otherCategories]) {
    const categoryFiles = manifest.files.filter((file) => file.category === category)
    if (categoryFiles.length === 0) continue
    lines.push(`### ${category} (${categoryFiles.length})`)
    lines.push('')
    for (const file of categoryFiles) {
      const location = `${file.layer} / ${file.module}${file.feature ? ` / ${file.feature}` : ''}`
      const exportsText =
        file.entryExports.length > 0
          ? shortList(file.entryExports, 5)
          : file.binary
            ? '(binary)'
            : 'unverified'
      const testsText = file.relatedTests.length > 0 ? shortList(file.relatedTests, 2) : '—'
      const responsibility = file.responsibility.replaceAll('`', "'")
      lines.push(
        `- \`${file.path}\` — ${location} — ${responsibility} — exports: ${exportsText} — tests: ${testsText} — ${file.lines || 0} lines`
      )
    }
    lines.push('')
  }
  return `${lines.join('\n').trimEnd()}\n`
}

function renderSymbolIndex(model) {
  const { manifest } = model
  const kindCounts = new Map()
  for (const symbol of manifest.symbols) {
    kindCounts.set(symbol.kind, (kindCounts.get(symbol.kind) || 0) + 1)
  }
  const moduleCounts = new Map()
  for (const symbol of manifest.symbols) {
    moduleCounts.set(symbol.module, (moduleCounts.get(symbol.module) || 0) + 1)
  }
  const lines = []
  lines.push('# SYMBOL INDEX')
  lines.push('')
  lines.push(
    'TypeScript Compiler API (AST) ile cikarilan export edilmis semboller. Tam liste tum alanlarla ' +
      '(`id`, `name`, `kind`, `file`, `exported`, `line`, `feature`, `module`, `tags`) birlikte ' +
      '`manifest.json` (`symbols`) icindedir. Test dosyalari sembol indeksine dahil edilmez; onlar `TEST_MAP.md` ve ' +
      '`manifest.json` (`tests`) altindadir.'
  )
  lines.push('')
  lines.push(`Toplam sembol: **${manifest.symbols.length}**`)
  lines.push('')
  lines.push('## Tur dagilimi')
  lines.push('')
  lines.push(
    mdTable(
      ['Kind', 'Adet'],
      [...kindCounts.entries()]
        .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
        .map(([kind, count]) => [kind, String(count)])
    )
  )
  lines.push('')
  lines.push('## Modul dagilimi')
  lines.push('')
  lines.push(
    mdTable(
      ['Module', 'Sembol'],
      [...moduleCounts.entries()]
        .sort((left, right) => left[0].localeCompare(right[0]))
        .map(([moduleId, count]) => [`\`${moduleId}\``, String(count)])
    )
  )
  lines.push('')
  lines.push('## Public barrel ve giris noktasi sembolleri')
  lines.push('')
  const barrelFiles = [
    'src/features/ai/index.ts',
    'src/features/ai/aiViewSurface.ts',
    'src/features/ai/viewState.ts',
    'src/features/pdf/index.ts',
    'src/features/pdf/viewer.ts',
    'src/features/pdf/types.ts',
    'src/features/settings/index.ts',
    'src/features/screenshot/index.ts',
    'src/features/screenshot/tool.ts',
    'src/features/onboarding/index.ts',
    'src/app/providers/ai-context/index.ts',
    'src/shared/hooks/index.ts',
    'src/shared/ui/components/primitives/index.ts',
    'shared/types/index.ts',
    'shared/selectorRepair/index.ts',
    'shared/selectorDiscovery/index.ts'
  ]
  for (const file of barrelFiles) {
    const symbols = manifest.symbols
      .filter((symbol) => symbol.file === file)
      .sort((left, right) => left.line - right.line || left.name.localeCompare(right.name))
    if (symbols.length === 0) continue
    lines.push(`### \`${file}\``)
    lines.push('')
    lines.push(
      symbols
        .map(
          (symbol) =>
            `- \`${symbol.name}\` — ${symbol.kind} (line ${symbol.line}${symbol.tags.includes('type-only') ? ', type-only' : ''})`
        )
        .join('\n')
    )
    lines.push('')
  }
  lines.push('## IPC contract ve handler sembolleri')
  lines.push('')
  const ipcSymbols = manifest.symbols.filter(
    (symbol) => symbol.tags.includes('ipc-contract') || symbol.tags.includes('ipc-handler')
  )
  lines.push(
    mdTable(
      ['Symbol', 'Kind', 'File', 'Line', 'Tags'],
      ipcSymbols
        .slice(0, 120)
        .map((symbol) => [
          `\`${symbol.name}\``,
          symbol.kind,
          `\`${symbol.file}\``,
          String(symbol.line),
          symbol.tags.join(', ')
        ])
    )
  )
  if (ipcSymbols.length > 120) {
    lines.push('')
    lines.push(`_Daha fazla IPC sembolu manifest.json icinde; toplam ${ipcSymbols.length}._`)
  }
  lines.push('')
  return `${lines.join('\n').trimEnd()}\n`
}

function renderModuleMap(model) {
  const { manifest } = model
  const lines = []
  lines.push('# MODULE MAP')
  lines.push('')
  lines.push(
    'StudyNative gercek mimarisine gore moduller. Modul iliskileri statik import grafiginden hesaplanir; ' +
      'mimari kurallar `config/dependency-cruiser.cjs`, `docs/ARCHITECTURE.md` ve `docs/CODING_STANDARD.md` kaynaklarindadir.'
  )
  lines.push('')
  lines.push(
    mdTable(
      ['Module', 'Layer', 'Feature', 'Dosya', 'Sembol', 'Sorumluluk'],
      manifest.modules.map((module) => [
        `\`${module.id}\``,
        module.layer,
        module.feature || '—',
        String(module.files.length),
        String(module.symbolCount),
        module.description
      ])
    )
  )
  lines.push('')
  for (const module of manifest.modules) {
    lines.push(`## ${module.name} (\`${module.id}\`)`)
    lines.push('')
    lines.push(
      `- **Katman:** ${module.layer}${module.feature ? ` / feature: ${module.feature}` : ''}`
    )
    lines.push(`- **Sorumluluk:** ${module.description}`)
    lines.push(`- **Kapsam:** ${module.files.length} dosya, ${module.symbolCount} sembol`)
    lines.push(
      `- **Giris noktalari:** ${module.entryPoints.length > 0 ? shortList(module.entryPoints, 8) : '—'}`
    )
    lines.push(
      `- **Public API / barrel:** ${module.publicApi.length > 0 ? shortList(module.publicApi, 8) : '—'}`
    )
    lines.push(
      `- **Bagimli oldugu moduller (statik import):** ${moduleDependencyText(module.dependsOn)}`
    )
    lines.push(
      `- **Bu modulu kullananlar (statik import):** ${moduleDependencyText(module.usedBy)}`
    )
    if (module.files.length > 0 && module.files.length <= 30) {
      lines.push(`- **Dosyalar:** ${shortList(module.files, 30)}`)
    } else if (module.files.length > 30) {
      lines.push(
        `- **Dosyalar:** ${module.ownerPaths.map((item) => `\`${item}\``).join(', ')} altinda ${module.files.length} dosya (tam liste manifest.json files icinde)`
      )
    }
    lines.push('')
  }
  return `${lines.join('\n').trimEnd()}\n`
}

function renderDependencyMap(model) {
  const { manifest } = model
  const kindCounts = new Map()
  for (const edge of manifest.dependencies) {
    kindCounts.set(edge.kind, (kindCounts.get(edge.kind) || 0) + 1)
  }
  const moduleEdges = new Map()
  for (const edge of manifest.dependencies) {
    const fromEntry = manifest.files.find((file) => file.path === edge.from)
    const toEntry = manifest.files.find((file) => file.path === edge.to)
    if (!fromEntry || !toEntry) continue
    if (fromEntry.module === toEntry.module) continue
    const key = `${fromEntry.module} -> ${toEntry.module}`
    moduleEdges.set(key, (moduleEdges.get(key) || 0) + 1)
  }
  const dynamicEdges = manifest.dependencies.filter((edge) => edge.kind === 'dynamic')
  const lines = []
  lines.push('# DEPENDENCY MAP')
  lines.push('')
  lines.push(
    'Statik bagimliliklar TypeScript AST uzerinden `import`, `import type`, `export ... from` ve dinamik `import()` ' +
      'ifadelerinden cikarilir. Mimari kisitlar `config/dependency-cruiser.cjs` dosyasindaki kurallarla uygulanir; ' +
      'bu harita mevcut mimariyi degistirmez, yalnizca gorunur kilar.'
  )
  lines.push('')
  lines.push('## Katman ve sinir kurallari')
  lines.push('')
  lines.push(
    mdTable(
      ['Kural', 'Anlami', 'Kaynak'],
      [
        [
          '`no-circular`',
          'First-party kodda dongusel bagimlilik yok',
          '`config/dependency-cruiser.cjs`'
        ],
        [
          '`no-unresolved-first-party`',
          'First-party alias importlari cozulmeli',
          '`config/dependency-cruiser.cjs`'
        ],
        [
          '`no-cross-feature-internals:*`',
          'Feature baska feature alt klasorlerine erisemez; sadece `@features/<x>` barrel',
          '`config/dependency-cruiser.cjs`'
        ],
        [
          '`app-no-feature-internals`',
          'app/shared sadece barrel veya onayli sub-entrypoint kullanabilir',
          '`config/dependency-cruiser.cjs`'
        ],
        [
          '`shared-no-app`',
          'src/shared, src/app katmanina bagimli olamaz',
          '`config/dependency-cruiser.cjs`'
        ],
        [
          '`shared-core-no-electron`',
          'shared/ Electron import edemez',
          '`config/dependency-cruiser.cjs`'
        ],
        [
          '`renderer-no-electron-direct`',
          'Renderer dogrudan electron import edemez; @platform/electron seam',
          '`config/dependency-cruiser.cjs`'
        ],
        [
          '`electron-no-renderer`',
          'Electron main renderer katmanina bagimli olamaz (logger/formatUtils istisna)',
          '`config/dependency-cruiser.cjs`'
        ],
        [
          '`no-nodejs-from-browser`',
          'Renderer Node.js built-in import edemez (testler haric)',
          '`config/dependency-cruiser.cjs`'
        ]
      ]
    )
  )
  lines.push('')
  lines.push('## Public feature entrypoints')
  lines.push('')
  lines.push(
    'Feature disindan erisim `@features/<feature>` barrel veya su bes onayli sub-entrypoint ile sinirlidir:'
  )
  lines.push('')
  lines.push(
    ['`ai/aiViewSurface`', '`ai/viewState`', '`pdf/viewer`', '`pdf/types`', '`screenshot/tool`']
      .map((entry) => `- \`${entry}\``)
      .join('\n')
  )
  lines.push('')
  lines.push('## Bagimlilik turleri')
  lines.push('')
  lines.push(
    mdTable(
      ['Tur', 'Kenar', 'Aciklama'],
      [
        ['Gerçek import', String(kindCounts.get('import') || 0), 'Deger importu (runtime)'],
        [
          'Type-only',
          String(kindCounts.get('type-only') || 0),
          'Yalnizca tip; runtime maliyeti yok'
        ],
        [
          'Re-export',
          String((kindCounts.get('re-export') || 0) + (kindCounts.get('type-only-reexport') || 0)),
          'Barrel `export ... from` baglantisi'
        ],
        [
          'Dynamic import',
          String(kindCounts.get('dynamic') || 0),
          'Lazy `import()` chunk baglantisi'
        ],
        ['Toplam', String(manifest.dependencies.length), 'First-party cozumlenmis kenarlar']
      ]
    )
  )
  lines.push('')
  lines.push('## Moduller arasi kenarlar')
  lines.push('')
  lines.push(
    mdTable(
      ['Yon', 'Kenar'],
      [...moduleEdges.entries()]
        .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
        .map(([edge, count]) => [`\`${edge}\``, String(count)])
    )
  )
  lines.push('')
  lines.push('## Dinamik (lazy) importlar')
  lines.push('')
  if (dynamicEdges.length === 0) {
    lines.push('Dinamik import bulunamadi.')
  } else {
    lines.push(
      mdTable(
        ['From', 'To', 'Specifier'],
        dynamicEdges.map((edge) => [`\`${edge.from}\``, `\`${edge.to}\``, `\`${edge.specifier}\``])
      )
    )
  }
  lines.push('')
  lines.push('## IPC uzerinden kurulan iliskiler')
  lines.push('')
  lines.push(
    `\`shared/constants/ipcChannels.ts\` icinde **${manifest.ipcChannels.length}** kanal tanimli. ` +
      'Asagidaki tablo her kanalin statik olarak bulunan referans dosya sayisini gosterir; tam `referencedBy` listesi ' +
      '`manifest.json` (`ipcChannels`) icindedir. IPC iliskisi dogrudan import degildir.'
  )
  lines.push('')
  lines.push(
    mdTable(
      ['Channel key', 'Value', 'Referans dosya'],
      manifest.ipcChannels
        .slice(0, 80)
        .map((channel) => [
          `\`${channel.key}\``,
          `\`${channel.value}\``,
          String(channel.referencedBy.length)
        ])
    )
  )
  if (manifest.ipcChannels.length > 80) {
    lines.push('')
    lines.push(`_Daha fazla kanal manifest.json icinde; toplam ${manifest.ipcChannels.length}._`)
  }
  lines.push('')
  lines.push('## Runtime-only iliskiler (statik import degildir)')
  lines.push('')
  lines.push(
    [
      '- Renderer ↔ main: `window.electronAPI` → preload `typedInvoke` → `registerIpcHandler` → `IpcResult<T>`; olaylar `webContents.send` → `onEvent`.',
      '- Extension ↔ main: Chrome eklentisi `127.0.0.1` loopback HTTP bridge uzerinden `electron/features/native-messaging` ile konusur; kaynak/credential/round dogrulamasi main tarafindadir.',
      '- PDF icerigi: `local-pdf://` protokolu (`electron/features/pdf/pdfProtocol.ts`) allowlist registry uzerinden byte-range servis eder.',
      '- Managed AI view: renderer yalnizca `AiViewSource` anahtari, host token ve dikdortgen gonderir; partition/URL/WebContents main tarafinda cozulur.',
      '- Ayar senkronizasyonu: renderer localStorage (`src/app/lib/settingsSync.ts`) ↔ `app_settings.json` (`electron/features/settings/appSettingsHandlers.ts`) allowlist uzerinden.',
      '- Toast overlay: ayri renderer dokumani (`src/app/toast-overlay/ToastOverlayApp.tsx`) ile main overlay view arasinda `TOAST_OVERLAY_*` kanallari.'
    ].join('\n')
  )
  lines.push('')
  lines.push('## Degisiklik etki alani nasil bulunur')
  lines.push('')
  lines.push(
    [
      '- Dogrudan tuketiciler: `manifest.json` `dependencies` dizisinde `to === degisenDosya` olan `from` kayitlari.',
      '- Ters (transitif) etki: ayni grafikte `from`/`to` kenarlarini geriye dogru izleyin; barrel re-export kenarlari `re-export` turuyle gorunur.',
      '- Testler: `manifest.json` `tests` icinde `verifiedTargets` degisen dosyayi iceren kayitlar; dosya kaydindaki `relatedTests` alani da dogrulanmis dogrudan testleri verir.',
      '- IPC kanali degisimi: `manifest.json` `ipcChannels` icindeki `referencedBy` listesi + `shared/types/ipcContract.ts` ve `shared/types/electronApi.ts` sozlesmeleri.',
      "- Ornek tek satirlik sorgu (Node.js): `node -e \"const m=require('./agent-context/manifest.json'); const f='src/features/pdf/index.ts'; console.error(JSON.stringify(m.dependencies.filter(d=>d.to===f),null,2))\"`."
    ].join('\n')
  )
  lines.push('')
  return `${lines.join('\n').trimEnd()}\n`
}

function renderEntryPoints() {
  const lines = []
  lines.push('# ENTRY POINTS')
  lines.push('')
  lines.push(
    "Kaynak koddan dogrulanmis giris noktalari ve calisma akislari. Dosya yollari repo-relative'dir."
  )
  lines.push('')
  lines.push('## Giris noktalari')
  lines.push('')
  lines.push(
    mdTable(
      ['Ad', 'Tur', 'Dosya / sembol', 'Not'],
      ENTRY_POINTS.map((entry) => [
        entry.name,
        entry.kind,
        `\`${entry.path}\`${entry.symbol ? ` / \`${entry.symbol}\`` : ''}`,
        entry.note
      ])
    )
  )
  lines.push('')
  lines.push('## Komutlar (package.json)')
  lines.push('')
  lines.push(
    mdTable(
      ['Komut', 'Gorev'],
      [
        ['`npm run dev`', 'Vite dev server + Electron gelistirme akisi'],
        ['`npm run build`', 'TypeScript projeleri + Electron renderer + backend'],
        ['`npm run build:renderer:electron`', 'Electron icin Vite renderer build'],
        ['`npm run build:backend`', 'Electron main/preload TypeScript + preload bundle'],
        ['`npm run build:web`', 'Web renderer build'],
        ['`npm test`', 'Vitest tum projeler'],
        ['`npm run test:coverage`', 'Vitest + coverage esikleri'],
        ['`npm run typecheck`', 'tsc -b (app/node/node.test)'],
        ['`npm run lint`', 'ESLint --max-warnings=0'],
        ['`npm run format:check`', 'Prettier kontrolu'],
        ['`npm run analyze:architecture`', 'dependency-cruiser mimari sinir denetimi'],
        ['`npm run ci:check-hygiene`', 'Repo hijyen denetimi'],
        ['`npm run agent:generate`', 'Agent context indekslerini uretir'],
        ['`npm run agent:check`', 'Agent context indekslerini dogrular']
      ]
    )
  )
  lines.push('')
  lines.push('## Calisma akislari')
  lines.push('')
  lines.push(
    'Asagidaki akislar gercek kaynak koddaki cagri zincirlerinden ozetlenmistir; her adim ilgili dosya/sembolle eslesir.'
  )
  lines.push('')
  for (const workflow of WORKFLOWS) {
    lines.push(`### ${workflow.name}`)
    lines.push('')
    lines.push('```text')
    for (const [index, step] of workflow.steps.entries()) {
      const prefix = index === 0 ? '' : '  -> '
      lines.push(`${prefix}${step.label} (${step.path})`)
    }
    lines.push('```')
    lines.push('')
  }
  return `${lines.join('\n').trimEnd()}\n`
}

function renderFeatureMap() {
  const lines = []
  lines.push('# FEATURE MAP')
  lines.push('')
  lines.push(
    'Gorevden koda hizli yonlendirme. Once "Primary entry files" ile baslayin, degisikligin sinirini ' +
      '"Runtime boundaries" ve "Important constraints" ile kontrol edin, sonra "Relevant tests" icindeki testleri daraltin. ' +
      'Belirtilmeyen ozellik kapsam disi kabul edilmelidir.'
  )
  lines.push('')
  for (const guide of FEATURE_GUIDES) {
    lines.push(`## ${guide.task}`)
    lines.push('')
    lines.push(`**Feature:** ${guide.feature || 'cross-cutting'}`)
    lines.push('')
    lines.push('**1. Primary entry files**')
    lines.push('')
    lines.push(guide.primary.map((file) => `- \`${file}\``).join('\n'))
    lines.push('')
    lines.push('**2. Related modules**')
    lines.push('')
    lines.push(guide.related.map((file) => `- \`${file}\``).join('\n'))
    lines.push('')
    lines.push('**3. Runtime boundaries**')
    lines.push('')
    lines.push(guide.boundaries.map((item) => `- ${item}`).join('\n'))
    lines.push('')
    lines.push('**4. Relevant tests**')
    lines.push('')
    lines.push(guide.tests.map((item) => `- \`${item}\``).join('\n'))
    lines.push('')
    lines.push('**5. Important constraints**')
    lines.push('')
    lines.push(guide.constraints.map((item) => `- ${item}`).join('\n'))
    lines.push('')
  }
  return `${lines.join('\n').trimEnd()}\n`
}

function renderTestMap(model) {
  const { manifest } = model
  const kindCounts = new Map()
  const envCounts = new Map()
  for (const test of manifest.tests) {
    kindCounts.set(test.kind, (kindCounts.get(test.kind) || 0) + 1)
    envCounts.set(test.environment, (envCounts.get(test.environment) || 0) + 1)
  }
  const verifiedPairCount = manifest.tests.reduce(
    (total, test) => total + test.verifiedTargets.length,
    0
  )
  const candidatePairCount = manifest.tests.reduce(
    (total, test) => total + test.candidateTargets.length,
    0
  )
  const filesWithVerifiedTests = manifest.files.filter(
    (file) => file.relatedTests.length > 0
  ).length
  const lines = []
  lines.push('# TEST MAP')
  lines.push('')
  lines.push(
    'Test iliskileri iki seviyede tutulur: **verifiedTargets** test dosyasinin gercek `import`/`vi.mock`/dinamik import ' +
      'ifadelerinden cozumlenir; **candidateTargets** yalnizca dosya adi benzerliginden cikarilir ve dogrulanmis sayilmaz. ' +
      'Ayni bilgi `manifest.json` (`tests`) icinde tam olarak bulunur.'
  )
  lines.push('')
  lines.push('## Dogrulama komutlari')
  lines.push('')
  lines.push(
    mdTable(
      ['Amaç', 'Komut', 'Not'],
      [
        ['Tum testler', '`npm test`', 'Vitest renderer (jsdom) + main (node) projeleri'],
        ['Tek dosya', '`npx vitest run <test-dosyasi>`', 'Dar kapsamli calistirma icin'],
        ['Coverage', '`npm run test:coverage`', 'Esikler `vitest.config.mts` icinde'],
        ['Tip denetimi', '`npm run typecheck`', 'tsc -b'],
        ['Lint', '`npm run lint`', 'ESLint --max-warnings=0'],
        ['Format', '`npm run format:check`', 'Prettier'],
        ['Mimari', '`npm run analyze:architecture`', 'dependency-cruiser'],
        [
          'Repo hijyeni',
          '`npm run ci:check-hygiene`',
          'Generated artifact/non-portable path kontrolu'
        ],
        ['Agent context', '`npm run agent:check`', 'Bu indeksin guncellik ve tutarlilik denetimi']
      ]
    )
  )
  lines.push('')
  lines.push('## Kapsam ozeti')
  lines.push('')
  lines.push(`- Test dosyasi: **${manifest.tests.length}**`)
  lines.push(
    `- Dogrulanmis test→kaynak iliskisi: **${verifiedPairCount}** (${filesWithVerifiedTests} kaynak dosyada en az bir dogrulanmis test)`
  )
  lines.push(`- Dogrulanmamis dosya adi adayi: **${candidatePairCount}**`)
  lines.push('')
  lines.push('### Test turleri')
  lines.push('')
  lines.push(
    mdTable(
      ['Tur', 'Adet'],
      [...kindCounts.entries()]
        .sort((left, right) => left[0].localeCompare(right[0]))
        .map(([kind, count]) => [kind, String(count)])
    )
  )
  lines.push('')
  lines.push('### Vitest ortami')
  lines.push('')
  lines.push(
    mdTable(
      ['Ortam', 'Adet'],
      [...envCounts.entries()]
        .sort((left, right) => left[0].localeCompare(right[0]))
        .map(([environment, count]) => [environment, String(count)])
    )
  )
  lines.push('')
  lines.push('## Mimari, guvenlik, IPC ve eklenti testleri')
  lines.push('')
  const specialKinds = ['architecture', 'security', 'ipc', 'extension']
  for (const kind of specialKinds) {
    const kindTests = manifest.tests.filter((test) => test.kind === kind)
    lines.push(`### ${kind} (${kindTests.length})`)
    lines.push('')
    lines.push(
      kindTests.length > 0
        ? kindTests.map((test) => `- \`${test.path}\``).join('\n')
        : 'Bu turde test bulunamadi.'
    )
    lines.push('')
  }
  lines.push('## Modul bazli test yogunlugu')
  lines.push('')
  const moduleRows = manifest.modules
    .filter((module) => module.layer !== 'test')
    .map((module) => {
      const files = new Set(module.files)
      const directTests = manifest.tests.filter((test) =>
        test.verifiedTargets.some((target) => files.has(target))
      )
      return [
        `\`${module.id}\``,
        String(module.files.length),
        String(directTests.length),
        directTests
          .slice(0, 4)
          .map((test) => `\`${test.path}\``)
          .join(', ') + (directTests.length > 4 ? ` (+${directTests.length - 4})` : '')
      ]
    })
  lines.push(mdTable(['Module', 'Kaynak dosya', 'Dogrudan test', 'Ornek testler'], moduleRows))
  lines.push('')
  lines.push('## Bir dosya icin test bulma')
  lines.push('')
  lines.push(
    [
      '1. `manifest.json` icinde dosyanin `relatedTests` alanina bakin (dogrulanmis dogrudan testler).',
      '2. `manifest.json` `tests` dizisinde `verifiedTargets` icinde dosya yolunu arayin (test tarafindan import edilen kaynak).',
      '3. `candidateTargets` yalnizca adaydir; dosya adi benzerligine guvenmeden test icerigini okuyup dogrulayin.',
      '4. Ortak/soyut davranis degistiyse ilgili modulun tum dogrudan testlerini ve `architecture` testlerini calistirin.',
      "5. Ornek: `node -e \"const m=require('./agent-context/manifest.json'); const f='src/features/pdf/index.ts'; console.error(m.tests.filter(t=>t.verifiedTargets.includes(f)).map(t=>t.path).join('\\n'))\"`."
    ].join('\n')
  )
  lines.push('')
  lines.push('## Belirsiz / dogrulanamayan eslesmeler')
  lines.push('')
  const candidateTests = manifest.tests.filter((test) => test.candidateTargets.length > 0)
  lines.push(
    `${candidateTests.length} test dosyasinda yalnizca dosya adi benzerligine dayanan aday eslesme var. ` +
      'Bu eslesmeler manifest.json icinde `candidateTargets` alanindadir ve dogrulanmis test iliskisi olarak sayilmaz.'
  )
  lines.push('')
  if (candidateTests.length > 0) {
    lines.push(
      mdTable(
        ['Test', 'Aday hedefler (unverified)'],
        candidateTests
          .slice(0, 60)
          .map((test) => [
            `\`${test.path}\``,
            test.candidateTargets.map((target) => `\`${target}\``).join(', ')
          ])
      )
    )
    if (candidateTests.length > 60) {
      lines.push('')
      lines.push(`_Daha fazla aday eslesme manifest.json icinde; toplam ${candidateTests.length}._`)
    }
    lines.push('')
  }
  return `${lines.join('\n').trimEnd()}\n`
}

function renderChangeGuide() {
  return `# CHANGE GUIDE

Bu dosya, agentlarin StudyNative uzerinde guvenli ve minimal degisiklik yapmasi icin pratik kurallari verir.
Standartlarin kopyasi degil, ilgili kaynaklara yonlendirmedir. Celiski durumunda
\`docs/ARCHITECTURE.md\`, \`docs/CODING_STANDARD.md\` ve UI islerinde \`DESIGN.md\` baglayicidir.

## 1. Degisiklik oncesi

1. \`AGENTS.md\` ve \`agent-context/README.md\` uzerinden goreve uygun indeksi secin.
2. \`FEATURE_MAP.md\` icinden gorevin primary entry dosyalarini ve kisitlarini okuyun.
3. Degisecek dosyanin modulunu \`MODULE_MAP.md\`, etkisini \`DEPENDENCY_MAP.md\` uzerinden dogrulayin.
4. Ilgili testleri \`TEST_MAP.md\` / \`manifest.json\` (\`verifiedTargets\`, \`relatedTests\`) ile belirleyin.
5. Gercek davranisi kaynak koddan dogrulayin; eski dokuman ifadelerine koru korune guvenmeyin.

## 2. Mimari ve katman sinirlari

- Katman sirasi: **App → Features → Shared**. \`src/shared\` asla \`src/app\` import etmez.
- Feature ic dosyalari (\`ui/\`, \`model/\`, \`api/\`, \`hooks/\`, \`lib/\`, \`store/\`, ...) disaridan erisime kapalidir.
  Disaridan yalnizca \`@features/<x>\` barrel veya onayli sub-entrypoint kullanilir:
  \`ai/aiViewSurface\`, \`ai/viewState\`, \`pdf/viewer\`, \`pdf/types\`, \`screenshot/tool\`.
- Yeni feature eklenecekse \`FEATURE_NAMES\` (\`config/dependency-cruiser.cjs\`), ESLint
  \`PUBLIC_FEATURE_ENTRYPOINTS\` ve \`src/__tests__/architecture/feature-privacy-gate.test.ts\` ile senkron kalin.
- Renderer \`electron\` import etmez; tek seam \`src/platform/electron\`.
- \`shared/\` platformdan bagimsiz kalir (Electron ve DOM globali yok).
- Electron main renderer aliaslarini import etmez.
- Alias listesi: \`@app\`, \`@shared\`, \`@shared-core\`, \`@electron\`, \`@ui\`, \`@features\`, \`@platform\`. \`@src/*\` yasaktir.
- Ayrinti ve istisnalar: \`docs/ARCHITECTURE.md\` B bolumu, \`config/dependency-cruiser.cjs\`, \`eslint.config.mjs\`.

## 3. TypeScript ve kod standardi

- \`strict: true\`, \`noImplicitAny\`, \`noUnusedLocals\`, \`noUnusedParameters\` korunur; \`any\`, \`as any\`, \`@ts-ignore\`, \`@ts-nocheck\` kullanilmaz.
- \`console.*\` production kodunda yasaktir; \`Logger\` (\`src/shared/lib/logger.ts\` veya \`electron/core/logger.ts\`) kullanilir (\`console.warn\`/\`console.error\` sinirli istisna).
- Tip-only import \`import type { ... }\` ile yazilir; import sirasi ESLint \`simple-import-sort\` gruplarina uyar.
- Catch parametresi \`unknown\`; kullanici mesaji i18n anahtariyla verilir.
- Export edilen fonksiyonlarda ayni dosyada tutarli bildirim stili; modul sabit objeleri \`as const\`.
- Dosya kurallari ve istisnalar: \`docs/CODING_STANDARD.md\` §2–§12.

## 4. IPC sozlesmesi

Yeni veya degisen kanal icin birlikte guncellenmesi gerekenler:

1. \`shared/constants/ipcChannels.ts\` — kanal adi.
2. \`shared/types/ipcContract.ts\` — \`IpcInvokeRequestMap\` / \`IpcEventMap\` arguman ve sonuc tipleri.
3. \`shared/types/electronApi.ts\` — \`ElectronApi\` metodu.
4. \`electron/preload/index.ts\` — explicit preload metodu (generic invoke eklenmez).
5. \`electron/app/ipcHandlers.ts\` ve ilgili \`electron/features/<domain>/<domain>Handlers.ts\` — \`registerIpcHandler\` + \`hasTrustedIpcSender\` + payload dogrulama.
6. Renderer tarafinda \`src/platform/electron/api/use<Domain>Api.ts\` ve gerekirse \`createBrowserElectronApi.ts\` stub'i.
7. \`electron/__tests__/core/ipcContract.test.ts\` ve \`electron/__tests__/preload/preload.test.ts\` beklentileri.

Sonuc tipi \`IpcResult<T>\` (\`success\`/\`failure\`) olmalidir; \`ipcMain.handle\` dogrudan cagrilmaz, tek choke point \`electron/core/typedIpcMain.ts\`.

## 5. Electron guvenlik sinirlari

- Renderer yalnizca preload'da tanimli kanallari cagirabilir; partition, URL ve \`WebContents\` adreslemesi main tarafinda cozulur.
- Tüm IPC handlerlari guvenilir sender kontrolu yapar; \`unknown\` payload'lar sanitize/validate edilir.
- Remote view navigasyon/popup/permission kurallari \`electron/app/window/remoteContentSecurity.ts\` ve \`permissionPolicy.ts\` icindedir.
- PDF erisimi \`local-pdf://\` allowlist registry uzerinden yapilir; renderer main'e keyfi dosya yolu gondermez.
- Yeni ayarlar \`APP_SETTINGS_SYNC_KEYS\` allowlist'ine eklenmeden main store'a yazilamaz.
- Guvenlik kapilari: \`npm run check:electron-security\`, \`npm run analyze:semgrep\`, \`npm run check:audit\`, \`electron-security-gate.test.ts\`.

## 6. UI ve tasarim

- \`DESIGN.md\` baglayicidir. StudyNative tasarim dili korunur: **HeroUI v3**, **Tailwind CSS v4**, **Hugeicons (Stroke Rounded)**.
- Renk/spacing/radius/shadow/motion tokenlari \`src/shared/styles/modules/_theme.css\` ve \`src/shared/styles/index.css\` icinde tanimlidir; yeni token ihtiyaci once tasarim sistemine eklenir, bilesen icinde local cozum uretilmez.
- Yeni ikon kutuphanesi, ikinci component library veya local tema katmani eklenmez.
- Native \`WebContentsView\` DOM ustunde composite oldugu icin CSS transform/z-index ile kapatilmaya calisilmaz; overlay koordinasyonu mevcut dialog registry/view manager uzerinden yapilir.
- Primitive yerlesimi: \`src/shared/ui/components/primitives/\` (shared kullanim) veya \`src/app/components/ui/\` (yalniz app).

## 7. Test stratejisi

- Degisen dosyaya dogrudan bagli testleri \`npm test -- <yol>\` veya \`npx vitest run <dosya>\` ile calistirin.
- Sozlesme/mimari degisikliginde \`src/__tests__/architecture/\` testlerini calistirin.
- IPC degisikliginde \`electron/__tests__/core/ipcContract.test.ts\` ve \`electron/__tests__/preload/preload.test.ts\`.
- Guvenlik degisikliginde \`electron/__tests__/app/window/\` ve ilgili \`security\` etiketli testler.
- \`candidateTargets\` alanindaki eslesmeler dogrulanmamis adaydir; testi calistirmadan once iliskisini kaynaktan teyit edin.
- Genel kabul oncesi CI kapilari: \`typecheck\`, \`lint\`, \`format:check\`, \`analyze:architecture\`, \`ci:check-hygiene\`; mumkunse \`npm test\`.

## 8. Minimal ve geri alinabilir degisiklik

- Yalnizca gorev icin gerekli dosyalari degistirin; ilgisiz refactor, format veya isim degisikligi yapmayin.
- Mevcut kullanici degisikliklerini (dirty working tree) ezmergeyin; ilgisiz dosyalari geri almayin.
- Mevcut public API/barrel sozlesmelerini bozmadan genisletin; breaking degisiklik gerekiyorsa tum tuketicileri \`dependencies\` grafiginden bulun.
- Davranisi degistirdikten sonra bu indeksi \`npm run agent:generate\` ile guncelleyin; elle uretilmis tablolari duzenlemeyin.
- \`npm run agent:check\` ve ilgili testleri calistirmadan isi bitmis saymayin.
`
}

async function formatWithPrettier(content, parser, filepath) {
  const prettier = await import('prettier')
  const config = (await prettier.resolveConfig(filepath)) || {}
  return prettier.format(content, { ...config, parser, filepath })
}

function renderManifestSchema() {
  const stringArray = { type: 'array', items: { type: 'string' }, uniqueItems: true }
  const symbolSchema = {
    type: 'object',
    additionalProperties: false,
    required: ['id', 'name', 'kind', 'file', 'exported', 'line', 'feature', 'module', 'tags'],
    properties: {
      id: { type: 'string', minLength: 1 },
      name: { type: 'string', minLength: 1 },
      kind: { type: 'string', minLength: 1 },
      file: { type: 'string', minLength: 1 },
      exported: { type: 'boolean' },
      line: { type: 'integer', minimum: 1 },
      feature: { type: 'string' },
      module: { type: 'string' },
      tags: stringArray
    }
  }
  const fileSchema = {
    type: 'object',
    additionalProperties: false,
    required: [
      'path',
      'kind',
      'category',
      'layer',
      'module',
      'feature',
      'responsibility',
      'entryExports',
      'relatedTests',
      'lines',
      'bytes',
      'binary',
      'unverified'
    ],
    properties: {
      path: { type: 'string', minLength: 1 },
      kind: { type: 'string' },
      category: { type: 'string' },
      layer: { type: 'string' },
      module: { type: 'string' },
      feature: { type: 'string' },
      responsibility: { type: 'string', minLength: 1 },
      entryExports: stringArray,
      relatedTests: stringArray,
      lines: { type: 'integer', minimum: 0 },
      bytes: { type: 'integer', minimum: 0 },
      binary: { type: 'boolean' },
      unverified: { type: 'boolean' }
    }
  }
  const edgeSummarySchema = {
    type: 'array',
    items: {
      type: 'object',
      additionalProperties: false,
      required: ['module', 'runtime', 'typeOnly', 'reExport', 'dynamic'],
      properties: {
        module: { type: 'string' },
        runtime: { type: 'integer', minimum: 0 },
        typeOnly: { type: 'integer', minimum: 0 },
        reExport: { type: 'integer', minimum: 0 },
        dynamic: { type: 'integer', minimum: 0 }
      }
    }
  }
  const moduleSchema = {
    type: 'object',
    additionalProperties: false,
    required: [
      'id',
      'name',
      'layer',
      'feature',
      'description',
      'ownerPaths',
      'files',
      'entryPoints',
      'publicApi',
      'symbolCount',
      'dependsOn',
      'usedBy',
      'constraints'
    ],
    properties: {
      id: { type: 'string', minLength: 1 },
      name: { type: 'string' },
      layer: { type: 'string' },
      feature: { type: 'string' },
      description: { type: 'string' },
      ownerPaths: stringArray,
      files: stringArray,
      entryPoints: stringArray,
      publicApi: stringArray,
      symbolCount: { type: 'integer', minimum: 0 },
      dependsOn: edgeSummarySchema,
      usedBy: edgeSummarySchema,
      constraints: stringArray
    }
  }
  const dependencySchema = {
    type: 'object',
    additionalProperties: false,
    required: ['from', 'to', 'kind', 'specifier', 'names'],
    properties: {
      from: { type: 'string', minLength: 1 },
      to: { type: 'string', minLength: 1 },
      kind: {
        type: 'string',
        enum: ['import', 'type-only', 're-export', 'type-only-reexport', 'dynamic']
      },
      specifier: { type: 'string' },
      names: stringArray
    }
  }
  const testSchema = {
    type: 'object',
    additionalProperties: false,
    required: ['id', 'path', 'kind', 'environment', 'verifiedTargets', 'candidateTargets'],
    properties: {
      id: { type: 'string', minLength: 1 },
      path: { type: 'string', minLength: 1 },
      kind: {
        type: 'string',
        enum: ['unit', 'component', 'integration', 'architecture', 'security', 'ipc', 'extension']
      },
      environment: { type: 'string', enum: ['renderer', 'main'] },
      verifiedTargets: stringArray,
      candidateTargets: stringArray
    }
  }
  const ipcSchema = {
    type: 'object',
    additionalProperties: false,
    required: ['key', 'value', 'referencedBy'],
    properties: {
      key: { type: 'string', minLength: 1 },
      value: { type: 'string', minLength: 1 },
      referencedBy: stringArray
    }
  }
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: 'https://studynative.local/agent-context/manifest.schema.json',
    title: 'StudyNative Agent Context Manifest',
    type: 'object',
    additionalProperties: false,
    required: [
      'schemaVersion',
      'generatorVersion',
      'generatedAt',
      'sourceCommit',
      'sourceHash',
      'files',
      'symbols',
      'modules',
      'dependencies',
      'tests',
      'ipcChannels'
    ],
    properties: {
      schemaVersion: { const: SCHEMA_VERSION },
      generatorVersion: { type: 'string', minLength: 1 },
      generatedAt: { type: 'null' },
      sourceCommit: { type: ['string', 'null'] },
      sourceHash: { type: 'string', pattern: '^[a-f0-9]{64}$' },
      files: { type: 'array', items: fileSchema },
      symbols: { type: 'array', items: symbolSchema },
      modules: { type: 'array', items: moduleSchema },
      dependencies: { type: 'array', items: dependencySchema },
      tests: { type: 'array', items: testSchema },
      ipcChannels: { type: 'array', items: ipcSchema }
    }
  }
}

async function renderOutputs(model) {
  const { manifest } = model
  const files = new Map()
  const markdownFiles = {
    'README.md': renderReadme(manifest),
    'FILE_INDEX.md': renderFileIndex(model),
    'SYMBOL_INDEX.md': renderSymbolIndex(model),
    'MODULE_MAP.md': renderModuleMap(model),
    'DEPENDENCY_MAP.md': renderDependencyMap(model),
    'ENTRY_POINTS.md': renderEntryPoints(),
    'FEATURE_MAP.md': renderFeatureMap(),
    'TEST_MAP.md': renderTestMap(model),
    'CHANGE_GUIDE.md': renderChangeGuide()
  }
  for (const [name, content] of Object.entries(markdownFiles)) {
    const filepath = path.join(CONTEXT_DIR, name)
    files.set(name, await formatWithPrettier(content, 'markdown', filepath))
  }
  const schemaContent = `${JSON.stringify(renderManifestSchema(), null, 2)}\n`
  files.set(
    'manifest.schema.json',
    await formatWithPrettier(schemaContent, 'json', path.join(CONTEXT_DIR, 'manifest.schema.json'))
  )
  const manifestContent = `${JSON.stringify(manifest, null, 2)}\n`
  files.set(
    'manifest.json',
    await formatWithPrettier(manifestContent, 'json', path.join(CONTEXT_DIR, 'manifest.json'))
  )
  return files
}

export function validateCuratedReferences(model) {
  const errors = []
  const existingFiles = new Set(model.manifest.files.map((file) => file.path))
  const allDirectories = new Set()
  for (const file of existingFiles) {
    const parts = file.split('/')
    for (let index = 1; index < parts.length; index += 1) {
      allDirectories.add(parts.slice(0, index).join('/'))
    }
  }
  const checkPath = (value, context) => {
    if (value.endsWith('/')) {
      const prefix = value.slice(0, -1)
      if (
        ![...existingFiles].some((file) => file.startsWith(value)) &&
        !allDirectories.has(prefix)
      ) {
        errors.push(`${context}: path does not exist: ${value}`)
      }
      return
    }
    if (!existingFiles.has(value) && !allDirectories.has(value)) {
      errors.push(`${context}: path does not exist: ${value}`)
    }
  }
  for (const definition of MODULE_DEFINITIONS) {
    for (const entry of [...(definition.entryPoints || []), ...(definition.publicApi || [])]) {
      checkPath(entry, `module ${definition.id}`)
    }
    for (const prefix of [...(definition.prefixes || []), ...(definition.files || [])]) {
      const normalized = prefix.endsWith('/') ? prefix.slice(0, -1) : prefix
      if (
        !existingFiles.has(prefix) &&
        ![...existingFiles].some((file) => file.startsWith(prefix)) &&
        !allDirectories.has(normalized)
      ) {
        errors.push(`module ${definition.id}: owner path does not exist: ${prefix}`)
      }
    }
  }
  for (const entry of ENTRY_POINTS) {
    checkPath(entry.path, `entry point ${entry.name}`)
    if (entry.symbol) {
      const hasSymbol = model.manifest.symbols.some(
        (symbol) => symbol.file === entry.path && symbol.name === entry.symbol
      )
      if (!hasSymbol)
        errors.push(`entry point ${entry.name}: symbol not found: ${entry.path}#${entry.symbol}`)
    }
  }
  for (const workflow of WORKFLOWS) {
    for (const step of workflow.steps) {
      checkPath(step.path, `workflow ${workflow.name}`)
    }
  }
  for (const guide of FEATURE_GUIDES) {
    for (const entry of [...guide.primary, ...guide.related, ...guide.tests]) {
      const clean = entry.replace(/\/$/, '')
      if (entry.includes('preload-not-used')) {
        errors.push(`feature guide ${guide.task}: stale placeholder path: ${entry}`)
        continue
      }
      if (entry.endsWith('/') || entry.includes('/**')) {
        const prefix = clean.replace(/\/\*\*$/, '')
        if (
          ![...existingFiles].some((file) => file.startsWith(prefix)) &&
          !allDirectories.has(prefix)
        ) {
          errors.push(`feature guide ${guide.task}: directory not found: ${entry}`)
        }
      } else if (!existingFiles.has(clean) && !allDirectories.has(clean)) {
        errors.push(`feature guide ${guide.task}: path does not exist: ${entry}`)
      }
    }
  }
  return errors
}

export async function generate() {
  const { model, outputs } = await buildModel()
  const errors = validateCuratedReferences(model)
  if (errors.length > 0) {
    for (const error of errors) process.stderr.write(`[agent-context] ${error}\n`)
    process.exitCode = 1
    return { changed: [], errors }
  }
  const changed = []
  for (const [name, content] of outputs) {
    const target = path.join(CONTEXT_DIR, name)
    let current = null
    if (existsSync(target)) {
      try {
        current = readFileSync(target, 'utf8')
      } catch {
        current = null
      }
    }
    if (current !== content) {
      writeFileSync(target, content, 'utf8')
      changed.push(name)
    }
  }
  process.stdout.write(
    `[agent-context] ${outputs.size} dosya kontrol edildi, ${changed.length} dosya guncellendi.${
      changed.length > 0 ? ` (${changed.join(', ')})` : ''
    }\n`
  )
  return { changed, errors: [] }
}

async function main() {
  const entry = process.argv[1] ? path.resolve(process.argv[1]) : ''
  const self = fileURLToPath(import.meta.url)
  if (entry !== self) return
  await generate()
}

await main()
