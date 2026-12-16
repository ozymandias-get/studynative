# SYMBOL INDEX

TypeScript Compiler API (AST) ile cikarilan export edilmis semboller. Tam liste tum alanlarla (`id`, `name`, `kind`, `file`, `exported`, `line`, `feature`, `module`, `tags`) birlikte `manifest.json` (`symbols`) icindedir. Test dosyalari sembol indeksine dahil edilmez; onlar `TEST_MAP.md` ve `manifest.json` (`tests`) altindadir.

Toplam sembol: **2181**

## Tur dagilimi

| Kind          | Adet |
| ------------- | ---- |
| Function      | 851  |
| Interface     | 232  |
| Component     | 220  |
| Constant      | 214  |
| ReExport      | 207  |
| Hook          | 160  |
| Type          | 124  |
| TypeReExport  | 61   |
| LocalExport   | 57   |
| Handler       | 15   |
| Context       | 14   |
| Class         | 13   |
| DefaultExport | 9    |
| Store         | 4    |

## Modul dagilimi

| Module                              | Sembol |
| ----------------------------------- | ------ |
| `app-shell`                         | 191    |
| `electron-app`                      | 56     |
| `electron-core`                     | 116    |
| `electron-feature-ai`               | 100    |
| `electron-feature-ai-view`          | 119    |
| `electron-feature-automation`       | 123    |
| `electron-feature-native-messaging` | 90     |
| `electron-feature-pdf`              | 10     |
| `electron-feature-screenshot`       | 12     |
| `electron-feature-settings`         | 1      |
| `electron-feature-shell-open`       | 19     |
| `electron-feature-toast-overlay`    | 15     |
| `electron-feature-web-session`      | 93     |
| `electron-preload`                  | 4      |
| `feature-ai`                        | 192    |
| `feature-onboarding`                | 3      |
| `feature-pdf`                       | 294    |
| `feature-screenshot`                | 4      |
| `feature-settings`                  | 108    |
| `platform-bridge`                   | 49     |
| `renderer-shared`                   | 289    |
| `shared-contracts`                  | 293    |

## Public barrel ve giris noktasi sembolleri

### `src/features/ai/index.ts`

- `MAX_ALIVE_TABS_MAX` — ReExport (line 10)
- `MAX_ALIVE_TABS_MIN` — ReExport (line 11)
- `SLEEP_TIMEOUT_OPTIONS` — ReExport (line 12)
- `useAiLifecycleSettings` — ReExport (line 13)
- `useAiSender` — ReExport (line 15)
- `usePrompts` — ReExport (line 16)
- `QuickPresetItem` — ReExport (line 18)
- `QuickPresetKey` — ReExport (line 19)
- `useQuickAiPresets` — ReExport (line 20)
- `createRecentAiWorkEntry` — ReExport (line 22)
- `recordRecentAiWork` — ReExport (line 22)
- `replaceRecentAiWork` — ReExport (line 22)
- `normalizeExecutionResult` — ReExport (line 23)
- `canConsumeDraftForSendResult` — ReExport (line 25)
- `isUnsafeSendStage` — ReExport (line 26)
- `isVerifiedSubmitOutcome` — ReExport (line 27)
- `readSendResultError` — ReExport (line 28)
- `SendResultLike` — ReExport (line 29)
- `nowMs` — ReExport (line 36)
- `roundMs` — ReExport (line 36)
- `resolveAutoSend` — ReExport (line 37)
- `AiSendOptions` — TypeReExport (line 38, type-only)
- `AiSendResult` — TypeReExport (line 38, type-only)
- `SendStage` — TypeReExport (line 38, type-only)
- `enqueueSelectorRepair` — ReExport (line 46)

### `src/features/ai/aiViewSurface.ts`

- `AiViewSurface` — ReExport (line 8)

### `src/features/ai/viewState.ts`

- `AiViewSurfaceState` — TypeReExport (line 9, type-only)
- `useAiViewSurfaceState` — ReExport (line 10)

### `src/features/pdf/index.ts`

- `installPdfRenderErrorGuard` — ReExport (line 50)
- `useDriveViewRetirement` — ReExport (line 51)
- `usePdfOpenActions` — ReExport (line 52)
- `usePdfSelection` — ReExport (line 53)
- `resetReadingProgressStore` — ReExport (line 55)
- `useReadingProgressPersistence` — ReExport (line 56)
- `useShellOpenPdf` — ReExport (line 58)
- `jumpToActivePdfPage` — ReExport (line 59)
- `registerPdfPageJump` — ReExport (line 59)
- `isSamePdfPath` — ReExport (line 60)
- `usePdfTabStore` — ReExport (line 61)
- `computeSelectionMenuAnchor` — ReExport (line 63)
- `DEFAULT_SELECTION_MENU_SIZE` — ReExport (line 64)
- `findLastTextLineRect` — ReExport (line 65)
- `hasUsableRect` — ReExport (line 66)
- `toMenuBounds` — ReExport (line 67)
- `viewportFallbackAnchor` — ReExport (line 68)
- `ReadingProgressUpdate` — TypeReExport (line 70, type-only)
- `ResumePdfResult` — TypeReExport (line 70, type-only)
- `AI_DRAFT_DRIVE_SLOT_ID` — ReExport (line 72)
- `AI_DRAFT_SLOT_ID` — ReExport (line 73)
- `PdfDraftSlot` — ReExport (line 74)
- `SelectionMenuFeedback` — TypeReExport (line 76, type-only)
- `PdfInlineDraftComposer` — ReExport (line 77)

### `src/features/pdf/viewer.ts`

- `PdfTabStrip` — ReExport (line 8)
- `PdfViewer` — ReExport (line 9)

### `src/features/pdf/types.ts`

- `PdfReadingProgressProps` — TypeReExport (line 7, type-only)
- `PdfTab` — TypeReExport (line 8, type-only)
- `ReadingProgressUpdate` — TypeReExport (line 9, type-only)
- `ResumePdfResult` — TypeReExport (line 10, type-only)

### `src/features/settings/index.ts`

- `SettingsModal` — ReExport (line 1)

### `src/features/screenshot/index.ts`

- `useScreenshot` — ReExport (line 18)

### `src/features/screenshot/tool.ts`

- `ScreenshotTool` — ReExport (line 15)

### `src/features/onboarding/index.ts`

- `LanguageSelectionDialog` — ReExport (line 1)

### `src/app/providers/ai-context/index.ts`

- `Tab` — TypeReExport (line 1, type-only)
- `AiProvider` — ReExport (line 2)
- `* from './contexts'` — ReExport (line 3)
- `* from './hooks'` — ReExport (line 4)

### `src/shared/hooks/index.ts`

- `useAiSurfaceMount` — ReExport (line 11)
- `useConfirmDialog` — ReExport (line 12)
- `useContextMenuPosition` — ReExport (line 13)
- `useDebouncedValue` — ReExport (line 14)
- `trapTabFocusInContainer` — ReExport (line 16)
- `useDialogBehavior` — ReExport (line 17)
- `useIsAnyAiViewOccluded` — ReExport (line 18)
- `useIsAnyDialogOpen` — ReExport (line 19)
- `useIsAnyPdfViewOccluded` — ReExport (line 20)
- `useNativeViewOcclusion` — ReExport (line 21)
- `useLocalStorage` — ReExport (line 23)
- `useLocalStorageBoolean` — ReExport (line 23)
- `useLocalStorageString` — ReExport (line 23)
- `usePanelResize` — ReExport (line 24)
- `useTabOverflowMenu` — ReExport (line 25)
- `TAB_DRAG_ID_ATTR` — ReExport (line 26)
- `useTabStripReorder` — ReExport (line 26)
- `useTabStripRoving` — ReExport (line 27)

### `src/shared/ui/components/primitives/index.ts`

- `Button` — ReExport (line 1)
- `EmptyState` — ReExport (line 2)
- `IconButton` — ReExport (line 3)
- `IconBadge` — ReExport (line 4)
- `InlineSpinner` — ReExport (line 5)
- `ListItemCard` — ReExport (line 6)
- `SettingsRowIcon` — ReExport (line 7)
- `SettingsSection` — ReExport (line 8)
- `SettingsTabIcon` — ReExport (line 9)
- `SettingsTabIntro` — ReExport (line 10)
- `TabContextMenuShell` — ReExport (line 11)
- `TabOverflowMenuShell` — ReExport (line 12)
- `TabPill` — ReExport (line 13)
- `TabPillContainer` — ReExport (line 13)
- `TabPillIcon` — ReExport (line 13)
- `TabPillLabel` — ReExport (line 13)
- `TabStripHomeButton` — ReExport (line 14)
- `ToolbarButton` — ReExport (line 15)
- `ToolbarGroup` — ReExport (line 16)
- `Tooltip` — ReExport (line 17)
- `TooltipContent` — ReExport (line 17)
- `TooltipProvider` — ReExport (line 17)
- `TooltipTrigger` — ReExport (line 17)
- `WithTooltip` — ReExport (line 17)

### `shared/types/index.ts`

- `AiPlatform` — TypeReExport (line 18, type-only)
- `AiRegistry` — TypeReExport (line 19, type-only)
- `AiRegistryResponse` — TypeReExport (line 20, type-only)
- `ClearAiModelDataInput` — TypeReExport (line 21, type-only)
- `CustomAiInput` — TypeReExport (line 22, type-only)
- `CustomAiResult` — TypeReExport (line 23, type-only)
- `InactivePlatforms` — TypeReExport (line 24, type-only)
- `AiSelectorConfig` — TypeReExport (line 27, type-only)
- `AutomationConfig` — TypeReExport (line 28, type-only)
- `AutomationElementFingerprint` — TypeReExport (line 29, type-only)
- `AutomationExecutionDiagnostics` — TypeReExport (line 30, type-only)
- `AutomationExecutionResult` — TypeReExport (line 31, type-only)
- `AutomationHostDescriptor` — TypeReExport (line 32, type-only)
- `AutomationLookupStrategy` — TypeReExport (line 33, type-only)
- `AutomationSelectorDiagnostics` — TypeReExport (line 34, type-only)
- `ConfidenceLevel` — TypeReExport (line 35, type-only)
- `SelectorHealth` — TypeReExport (line 36, type-only)
- `SelectorLastRepair` — TypeReExport (line 37, type-only)
- `SelectorRepairCandidate` — TypeReExport (line 38, type-only)
- `SelectorRepairIntent` — TypeReExport (line 39, type-only)
- `SelectorRepairKind` — TypeReExport (line 40, type-only)
- `SelectorRepairReason` — TypeReExport (line 41, type-only)
- `SelectorRepairState` — TypeReExport (line 42, type-only)
- `SubmitMode` — TypeReExport (line 43, type-only)
- `CacheCleanupResult` — TypeReExport (line 45, type-only)
- `ChromeExtensionCookie` — TypeReExport (line 47, type-only)
- `NativeMessagingConnectionStatus` — TypeReExport (line 48, type-only)
- `NativeMessagingExtensionInfo` — TypeReExport (line 49, type-only)
- `NativeMessagingExtensionInstallResult` — TypeReExport (line 50, type-only)
- `NativeMessagingExtensionProfile` — TypeReExport (line 51, type-only)
- `NativeMessagingProfileRemovalResult` — TypeReExport (line 52, type-only)
- `NativeMessagingProfileRenameResult` — TypeReExport (line 53, type-only)
- `PdfActionPoint` — TypeReExport (line 56, type-only)
- `PdfFile` — TypeReExport (line 57, type-only)
- `PdfSelection` — TypeReExport (line 58, type-only)
- `PdfSelectOptions` — TypeReExport (line 59, type-only)
- `SelectionPosition` — TypeReExport (line 60, type-only)
- `ShellIntegrationStatus` — TypeReExport (line 62, type-only)
- `UpdateCheckResult` — TypeReExport (line 63, type-only)

### `shared/selectorRepair/index.ts`

- `SelectorRepairEvidence` — TypeReExport (line 32, type-only)
- `MAX_REPAIR_CANDIDATE_COUNT` — ReExport (line 34)
- `MIN_AUTO_REPAIR_SCORE_GAP` — ReExport (line 35)
- `REPAIR_FLAP_WINDOW_MS` — ReExport (line 36)
- `REPAIR_SCORE_BONUS_INTERACTIVE` — ReExport (line 37)
- `REPAIR_SCORE_BONUS_MAX` — ReExport (line 38)
- `REPAIR_SCORE_BONUS_STABLE_SELECTOR` — ReExport (line 39)
- `SELF_HEAL_PROMOTION_SUCCESS_THRESHOLD` — ReExport (line 40)
- `advanceRepairCandidate` — ReExport (line 43)
- `buildRepairCandidateId` — ReExport (line 44)
- `getRepairCandidate` — ReExport (line 45)
- `isSameRepairCandidate` — ReExport (line 46)
- `classifyRepairEligibility` — ReExport (line 49)
- `compareRepairEvidence` — ReExport (line 50)
- `isUsableRepairEvidence` — ReExport (line 51)
- `buildPromotedSelectors` — ReExport (line 54)
- `isPromotionEligible` — ReExport (line 55)
- `isRepairFlapping` — ReExport (line 56)
- `getLocatorSelectorKeys` — ReExport (line 59)
- `isInternalMarkerSelector` — ReExport (line 60)
- `isPersistableSelector` — ReExport (line 61)
- `AUTOMATION_LOOKUP_STRATEGIES` — ReExport (line 64)
- `CONFIDENCE_LEVELS` — ReExport (line 65)
- `isConfidenceLevel` — ReExport (line 66)
- `isLookupStrategy` — ReExport (line 67)
- `isProviderDerivedStrategy` — ReExport (line 68)
- `isRecoveryStrategy` — ReExport (line 69)
- `normalizeConfidenceLevel` — ReExport (line 70)
- `normalizeLookupStrategy` — ReExport (line 71)
- `RECOVERY_LOOKUP_STRATEGIES` — ReExport (line 72)

### `shared/selectorDiscovery/index.ts`

- `DISCOVERY_BUTTON_MIN_SCORE` — ReExport (line 8)
- `DISCOVERY_INPUT_MIN_SCORE` — ReExport (line 9)
- `DISCOVERY_MIN_SCORE_GAP` — ReExport (line 10)
- `DISCOVERY_PAIR_MIN_SCORE` — ReExport (line 11)
- `discoveryRepairConfidence` — ReExport (line 12)
- `evaluateDiscoveryResult` — ReExport (line 13)
- `isBehavioralEvidenceStrong` — ReExport (line 14)
- `isDifferentialEvidenceUsable` — ReExport (line 15)
- `DiscoveryVerdict` — TypeReExport (line 18, type-only)
- `SelectorDiscoveryRequestOptions` — TypeReExport (line 19, type-only)
- `SelectorDiscoveryResult` — TypeReExport (line 20, type-only)

## IPC contract ve handler sembolleri

| Symbol                            | Kind         | File                                                            | Line | Tags                            |
| --------------------------------- | ------------ | --------------------------------------------------------------- | ---- | ------------------------------- |
| `registerGeneralHandlers`         | Handler      | `electron/app/ipcHandlers.ts`                                   | 20   | ipc-handler                     |
| `registerCacheHandlers`           | Handler      | `electron/core/systemHandlers/cacheHandlers.ts`                 | 70   | ipc-handler                     |
| `registerClipboardHandlers`       | Handler      | `electron/core/systemHandlers/clipboardHandlers.ts`             | 22   | ipc-handler                     |
| `registerSystemHandlers`          | Handler      | `electron/core/systemHandlers/systemHandlers.ts`                | 25   | ipc-handler                     |
| `registerAiViewHandlers`          | Handler      | `electron/features/ai-view/aiViewHandlers.ts`                   | 61   | ipc-handler                     |
| `registerAiConfigHandlers`        | Handler      | `electron/features/ai/aiConfigHandlers.ts`                      | 412  | ipc-handler                     |
| `registerAiRegistryHandlers`      | Handler      | `electron/features/ai/aiRegistryHandlers.ts`                    | 146  | ipc-handler                     |
| `registerAutomationHandlers`      | Handler      | `electron/features/automation/automationHandlers.ts`            | 83   | ipc-handler                     |
| `registerNativeMessagingHandlers` | Handler      | `electron/features/native-messaging/nativeMessagingHandlers.ts` | 10   | ipc-handler                     |
| `registerPdfProtocolHandlers`     | Handler      | `electron/features/pdf/pdfProtocol.ts`                          | 385  | ipc-handler                     |
| `registerScreenshotHandlers`      | Handler      | `electron/features/screenshot/screenshotHandlers.ts`            | 36   | ipc-handler                     |
| `registerAppSettingsHandlers`     | Handler      | `electron/features/settings/appSettingsHandlers.ts`             | 35   | ipc-handler                     |
| `registerShellOpenHandlers`       | Handler      | `electron/features/shell-open/shellOpenHandlers.ts`             | 14   | ipc-handler                     |
| `registerToastOverlayHandlers`    | Handler      | `electron/features/toast-overlay/toastOverlayHandlers.ts`       | 48   | ipc-handler                     |
| `registerSiteSessionHandlers`     | Handler      | `electron/features/web-session/siteSessionHandlers.ts`          | 27   | ipc-handler                     |
| `IPC_CHANNELS`                    | Constant     | `shared/constants/ipcChannels.ts`                               | 1    | ipc-contract                    |
| `IpcInvokeRequestMap`             | Interface    | `shared/types/ipcContract.ts`                                   | 65   | ipc-contract                    |
| `IpcEventMap`                     | Interface    | `shared/types/ipcContract.ts`                                   | 336  | ipc-contract                    |
| `IpcInvokeChannel`                | Type         | `shared/types/ipcContract.ts`                                   | 395  | ipc-contract                    |
| `IpcEventChannel`                 | Type         | `shared/types/ipcContract.ts`                                   | 396  | ipc-contract                    |
| `AutomationScriptAction`          | Type         | `shared/types/ipcContract.ts`                                   | 397  | ipc-contract                    |
| `AutomationScriptArgsByAction`    | Type         | `shared/types/ipcContract.ts`                                   | 404  | ipc-contract                    |
| `AutomationScriptInvokeArgs`      | Type         | `shared/types/ipcContract.ts`                                   | 417  | ipc-contract                    |
| `CacheCleanupResult`              | TypeReExport | `shared/types/ipcContract.ts`                                   | 421  | barrel, ipc-contract, type-only |
| `ElectronApi`                     | TypeReExport | `shared/types/ipcContract.ts`                                   | 421  | barrel, ipc-contract, type-only |
