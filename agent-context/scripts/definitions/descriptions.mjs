export const VERIFIED_FILE_DESCRIPTIONS = {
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
  '.github/workflows/ci.yml': 'Push and pull request CI workflow: quality, test and security gates',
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
  'src/features/onboarding/index.ts': 'Onboarding feature public barrel',
  'src/app/App.tsx':
    'Renderer composition root: providers, workspace/focus overlays and draft layers',
  'src/app/providers/AppProviders.tsx':
    'Top-level provider stack (query, AI, app tool, update contexts)',
  'src/app/providers/ai-context/AiProvider.tsx':
    'Split-context AI workspace provider: tabs, content registry and messaging',
  'src/app/providers/app-tool/useAiDraftQueue.ts':
    'Draft queue state for pending text/image/pdf items and composer notes',
  'src/app/providers/app-tool/useDraftSendOrchestration.ts':
    'Coordinates batch send planning and AI send pipeline outcomes',
  'src/app/lib/settingsSync.ts':
    'Mirrors allowlisted renderer preferences to main-process storage and hydrates them',
  'src/features/pdf/native/useNativePdfController.ts':
    'Orders engine, document, capture, render, text, annotation and search hooks for the native viewer',
  'src/features/pdf/native/useNativePdfRender.ts':
    'Single-page canvas render lifecycle with cancellation and committed-render callback',
  'src/features/pdf/engine/documentManager.ts':
    'Owns PDF loading task lifecycle, generation guard and page access for PDF.js',
  'src/features/pdf/engine/pageRenderer.ts': 'Canvas sizing and PDF.js page render/cancel wrapper',
  'src/features/pdf/engine/pdfDocumentOptions.ts':
    'Builds getDocument options and staged PDF.js asset URLs in one place',
  'src/features/pdf/engine/pdfWorker.ts': 'Configures the single PDF.js worker source once',
  'src/features/pdf/store/usePdfTabStore.ts':
    'Zustand store for PDF tabs, active tab and PDF workspace state',
  'src/features/settings/ui/SettingsModal.tsx':
    'Settings modal shell with tab navigation and dirty-state guards',
  'src/features/ai/hooks/useAiSender.ts':
    'Renderer-side AI send orchestration entry used by draft/composer flows',
  'src/features/ai/ui/AiViewSurface.tsx':
    'AI panel chrome, tab strip, home page and managed-view host placeholders',
  'electron/app/index.ts':
    'Electron main entry: profile resolution, protocols, handlers, cache scheduler, window and cleanup lifecycle',
  'electron/app/windowManager.ts':
    'Creates the main window, applies hardening, manages reveal timing and persists window state',
  'electron/app/ipcHandlers.ts':
    'Single aggregator that registers every domain IPC handler and starts native messaging',
  'electron/app/window/security.ts':
    'Main-window webContents hardening and allowed main-frame URL rules',
  'electron/app/window/sessions.ts':
    'Session partition setup, permission handlers and remote-content policies',
  'electron/core/typedIpcMain.ts':
    'Single ipcMain.handle choke point with trusted-sender check and IpcResult normalization',
  'electron/core/logger.ts':
    'Main-process logger shim exposing shared logger API and disk logging helpers',
  'electron/core/configManager.ts':
    'Serialized JSON config store with prototype-pollution protection',
  'electron/features/ai-view/aiWebContentsViewManager.ts':
    'Owns creation, bounds, visibility, reload and destruction of all managed WebContentsViews',
  'electron/features/ai-view/aiViewHandlers.ts':
    'Registers AI_VIEW_* invoke/event handlers and pending-close disposal',
  'electron/features/automation/automationHandlers.ts':
    'Registers automation script IPC channels and dispatches script generators',
  'electron/features/native-messaging/nativeMessagingManager.ts':
    'Orchestrates the loopback extension bridge, pairing flow, profiles and server lifecycle',
  'electron/features/web-session/siteSessionService.ts':
    'Site session list/switch/clear orchestration with locking and cache invalidation',
  'electron/features/pdf/pdfProtocol.ts':
    'Registers local-pdf:// scheme protocol with allowlisted registered paths and byte-range streaming',
  'electron/features/settings/appSettingsHandlers.ts':
    'Main-process app_settings.json mirror handlers with key allowlist and trusted sender check',
  'electron/preload/index.ts': 'Exposes the explicit typed ElectronApi surface via contextBridge',
  'electron/preload/typedIpcPreload.ts':
    'Typed invoke/send/event helpers, payload caps and IpcResult unwrapping for preload',
  'shared/constants/ipcChannels.ts':
    'Single source of IPC channel names used by preload, main and tests',
  'shared/types/ipcContract.ts': 'Typed IPC invoke request and event contract maps',
  'shared/types/electronApi.ts': 'Typed surface exposed on window.electronAPI',
  'shared/lib/typedIpc.ts': 'IpcResult success/failure helpers and shared result types',
  'src/shared/hooks/aiContent/createAiContentController.ts':
    'Renderer-side AI view controller caching URL/loading state and issuing typed IPC calls',
  'src/shared/hooks/aiContent/managedViewLifecycle.ts':
    'Lifecycle/host ownership rules for managed views and retirement reconciliation',
  'src/platform/electron/useElectron.ts': 'TanStack Query wrappers over the preload electronAPI',
  'src/platform/electron/createBrowserElectronApi.ts':
    'Browser development stub for window.electronAPI used by dev:web',
  'electron/features/native-messaging/nativeMessagingCredentials.ts':
    'Persistent bridge pairing secret storage and verification helpers',
  'electron/features/native-messaging/nativeMessagingProfileSnapshotWriter.ts':
    'Serializes durable extension profile snapshots and tracks persistence health',
  'electron/features/native-messaging/nativeMessagingRepairChallenges.ts':
    'Short-lived nonce challenges for explicit revoked-profile re-pairing',
  'src/shared/types/global.d.ts':
    'Global TypeScript augmentations for ImportMeta env and window.electronAPI',
  'src/shared/ui/components/icons/ai/assets/LOBE-ICONS-LICENSE.txt':
    'MIT license notice for the LobeHub AI icon assets'
}
