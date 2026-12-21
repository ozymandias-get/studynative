# SYMBOL INDEX

TypeScript Compiler API (AST) ile cikarilan public ve internal top-level semboller, class methodlari, re-exportlar ve CommonJS export bicimleri. Tam kayit: `manifest.json` (`symbols`). Sorgu: `npm run agent:query -- symbol <ad>`.

Toplam sembol: **3251** (public: **2256**, internal: **995**)

## Tur dagilimi

| Kind          | Adet |
| ------------- | ---- |
| Function      | 1796 |
| Component     | 258  |
| Interface     | 248  |
| Constant      | 247  |
| ReExport      | 185  |
| Hook          | 152  |
| Type          | 126  |
| Method        | 71   |
| TypeReExport  | 67   |
| DefaultExport | 56   |
| Class         | 14   |
| Context       | 8    |
| StarReExport  | 8    |
| Provider      | 5    |
| Service       | 5    |
| Store         | 5    |

## Modul dagilimi

| Module      | Sembol |
| ----------- | ------ |
| `undefined` | 3251   |

## Public barrel ve giris noktasi sembolleri

### `src/features/ai/index.ts`

- `MAX_ALIVE_TABS_MAX` — ReExport (line 10) -> `src/features/ai/hooks/useAiLifecycleSettings.ts:29`
- `MAX_ALIVE_TABS_MIN` — ReExport (line 11) -> `src/features/ai/hooks/useAiLifecycleSettings.ts:28`
- `SLEEP_TIMEOUT_OPTIONS` — ReExport (line 12) -> `src/features/ai/hooks/useAiLifecycleSettings.ts:18`
- `useAiLifecycleSettings` — ReExport (line 13) -> `src/features/ai/hooks/useAiLifecycleSettings.ts:84`
- `useAiSender` — ReExport (line 15) -> `src/features/ai/hooks/useAiSender.ts:79`
- `usePrompts` — ReExport (line 16) -> `src/features/ai/hooks/usePrompts.ts:44`
- `QuickPresetItem` — TypeReExport (line 18, type-only) -> `src/features/ai/hooks/useQuickAiPresets.ts:109`
- `QuickPresetKey` — TypeReExport (line 19, type-only) -> `src/features/ai/hooks/useQuickAiPresets.ts:18`
- `useQuickAiPresets` — ReExport (line 20) -> `src/features/ai/hooks/useQuickAiPresets.ts:120`
- `createRecentAiWorkEntry` — ReExport (line 22) -> `src/features/ai/lib/recentWork.ts:47`
- `recordRecentAiWork` — ReExport (line 22) -> `src/features/ai/lib/recentWork.ts:173`
- `replaceRecentAiWork` — ReExport (line 22) -> `src/features/ai/lib/recentWork.ts:182`
- `normalizeExecutionResult` — ReExport (line 23) -> `src/features/ai/lib/send/scriptExecution.ts:53`
- `canConsumeDraftForSendResult` — ReExport (line 25) -> `src/features/ai/lib/send/sendResultSemantics.ts:54`
- `isUnsafeSendStage` — ReExport (line 26) -> `src/features/ai/lib/send/sendResultSemantics.ts:32`
- `isVerifiedSubmitOutcome` — ReExport (line 27) -> `src/features/ai/lib/send/sendResultSemantics.ts:37`
- `readSendResultError` — ReExport (line 28) -> `src/features/ai/lib/send/sendResultSemantics.ts:21`
- `SendResultLike` — TypeReExport (line 29, type-only) -> `src/features/ai/lib/send/sendResultSemantics.ts:13`
- `nowMs` — ReExport (line 36) -> `src/features/ai/lib/send/sendDiagnostics.ts:15`
- `roundMs` — ReExport (line 36) -> `src/features/ai/lib/send/sendDiagnostics.ts:21`
- `STAGED_SEND_MODES` — ReExport (line 37) -> `src/features/ai/lib/sendUtils.ts:20`
- `resolveAutoSend` — ReExport (line 37) -> `src/features/ai/lib/sendUtils.ts:26`
- `AiSendOptions` — TypeReExport (line 38, type-only) -> `src/features/ai/model/types.ts:219`
- `AiSendResult` — TypeReExport (line 38, type-only) -> `src/features/ai/model/types.ts:242`
- `SendStage` — TypeReExport (line 38, type-only) -> `src/features/ai/model/types.ts:185`
- `enqueueSelectorRepair` — ReExport (line 46) -> `src/features/ai/lib/selectorRepair/repairQueue.ts:27`

### `src/features/ai/aiViewSurface.ts`

- `AiViewSurface` — ReExport (line 8) -> `src/features/ai/ui/AiViewSurface.tsx:302`

### `src/features/ai/viewState.ts`

- `AiViewSurfaceState` — TypeReExport (line 9, type-only) -> `src/features/ai/hooks/useAiViewSurfaceState.ts:22`
- `useAiViewSurfaceState` — ReExport (line 10) -> `src/features/ai/hooks/useAiViewSurfaceState.ts:58`

### `src/features/pdf/index.ts`

- `installPdfRenderErrorGuard` — ReExport (line 50) -> `src/features/pdf/errors/pdfRenderErrors.ts:58`
- `useDriveViewRetirement` — ReExport (line 51) -> `src/features/pdf/hooks/useDriveViewRetirement.ts:17`
- `usePdfOpenActions` — ReExport (line 52) -> `src/features/pdf/hooks/usePdfOpenActions.ts:29`
- `usePdfSelection` — ReExport (line 53) -> `src/features/pdf/hooks/usePdfSelection.ts:10`
- `resetReadingProgressStore` — ReExport (line 55) -> `src/features/pdf/hooks/useReadingProgressPersistence.ts:290`
- `useReadingProgressPersistence` — ReExport (line 56) -> `src/features/pdf/hooks/useReadingProgressPersistence.ts:324`
- `useShellOpenPdf` — ReExport (line 58) -> `src/features/pdf/hooks/useShellOpenPdf.ts:19`
- `jumpToActivePdfPage` — ReExport (line 59) -> `src/features/pdf/lib/pdfPageJumpRegistry.ts:24`
- `registerPdfPageJump` — ReExport (line 59) -> `src/features/pdf/lib/pdfPageJumpRegistry.ts:15`
- `isSamePdfPath` — ReExport (line 60) -> `src/features/pdf/lib/pdfPathIdentity.ts:15`
- `usePdfTabStore` — ReExport (line 61) -> `src/features/pdf/store/usePdfTabStore.ts:29`
- `computeSelectionMenuAnchor` — ReExport (line 63) -> `src/features/pdf/text/selectionPage.ts:156`
- `DEFAULT_SELECTION_MENU_SIZE` — ReExport (line 64) -> `src/features/pdf/text/selectionPage.ts:134`
- `findLastTextLineRect` — ReExport (line 65) -> `src/features/pdf/text/selectionPage.ts:68`
- `hasUsableRect` — ReExport (line 66) -> `src/features/pdf/text/selectionPage.ts:233`
- `toMenuBounds` — ReExport (line 67) -> `src/features/pdf/text/selectionPage.ts:223`
- `viewportFallbackAnchor` — ReExport (line 68) -> `src/features/pdf/text/selectionPage.ts:213`
- `ReadingProgressUpdate` — TypeReExport (line 70, type-only) -> `src/features/pdf/hooks/types.ts:13`
- `ResumePdfResult` — TypeReExport (line 70, type-only) -> `src/features/pdf/hooks/types.ts:11`
- `AI_DRAFT_DRIVE_SLOT_ID` — ReExport (line 72) -> `src/features/pdf/ui/components/PdfDraftSlot.tsx:16`
- `AI_DRAFT_SLOT_ID` — ReExport (line 73) -> `src/features/pdf/ui/components/PdfDraftSlot.tsx:6`
- `PdfDraftSlot` — ReExport (line 74) -> `src/features/pdf/ui/components/PdfDraftSlot.tsx:56`
- `SelectionMenuFeedback` — TypeReExport (line 76, type-only) -> `src/features/pdf/ui/components/PdfInlineDraftComposer.tsx:35`
- `PdfInlineDraftComposer` — ReExport (line 77) -> `src/features/pdf/ui/components/PdfInlineDraftComposer.tsx:591`

### `src/features/pdf/viewer.ts`

- `PdfTabStrip` — ReExport (line 8) -> `src/features/pdf/ui/components/PdfTabStrip.tsx:317`
- `PdfViewer` — ReExport (line 9) -> `src/features/pdf/ui/components/PdfViewer.tsx:132`

### `src/features/pdf/types.ts`

- `PdfReadingProgressProps` — TypeReExport (line 7, type-only) -> `src/features/pdf/hooks/types.ts:25`
- `PdfTab` — TypeReExport (line 8, type-only) -> `src/features/pdf/hooks/types.ts:33`
- `ReadingProgressUpdate` — TypeReExport (line 9, type-only) -> `src/features/pdf/hooks/types.ts:13`
- `ResumePdfResult` — TypeReExport (line 10, type-only) -> `src/features/pdf/hooks/types.ts:11`

### `src/features/settings/index.ts`

- `SettingsModal` — ReExport (line 1) -> `src/features/settings/ui/SettingsModal.tsx:147`

### `src/features/screenshot/index.ts`

- `useScreenshot` — ReExport (line 18) -> `src/features/screenshot/hooks/useScreenshot.ts:13`
- `CaptureRect` — TypeReExport (line 19, type-only) -> `src/features/screenshot/types.ts:2`

### `src/features/screenshot/tool.ts`

- `ScreenshotTool` — ReExport (line 15) -> `src/features/screenshot/ui/ScreenshotTool.tsx:405`

### `src/features/onboarding/index.ts`

- `LanguageSelectionDialog` — ReExport (line 1) -> `src/features/onboarding/ui/LanguageSelectionDialog.tsx:196`

### `src/app/providers/ai-context/index.ts`

- `Tab` — TypeReExport (line 1, type-only) -> `src/app/providers/ai/types.ts:41`
- `AiProvider` — ReExport (line 2) -> `src/app/providers/ai-context/AiProvider.tsx:236`
- `* from './contexts'` — StarReExport (line 3) -> `src/app/providers/ai-context/contexts.ts:?`
- `* from './hooks'` — StarReExport (line 4) -> `src/app/providers/ai-context/hooks.ts:?`

### `src/shared/hooks/index.ts`

- `useAiSurfaceMount` — ReExport (line 11) -> `src/shared/hooks/useAiViewMount.ts:3`
- `useConfirmDialog` — ReExport (line 12) -> `src/shared/hooks/useConfirmDialog.ts:28`
- `useContextMenuPosition` — ReExport (line 13) -> `src/shared/hooks/useContextMenuPosition.ts:11`
- `trapTabFocusInContainer` — ReExport (line 15) -> `src/shared/hooks/useDialogBehavior.ts:88`
- `useDialogBehavior` — ReExport (line 16) -> `src/shared/hooks/useDialogBehavior.ts:229`
- `useIsAnyAiViewOccluded` — ReExport (line 17) -> `src/shared/hooks/useDialogBehavior.ts:185`
- `useIsAnyDialogOpen` — ReExport (line 18) -> `src/shared/hooks/useDialogBehavior.ts:180`
- `useIsAnyPdfViewOccluded` — ReExport (line 19) -> `src/shared/hooks/useDialogBehavior.ts:190`
- `useNativeViewOcclusion` — ReExport (line 20) -> `src/shared/hooks/useDialogBehavior.ts:206`
- `useLocalStorage` — ReExport (line 22) -> `src/shared/hooks/useLocalStorage.ts:193`
- `useLocalStorageBoolean` — ReExport (line 22) -> `src/shared/hooks/useLocalStorage.ts:237`
- `useLocalStorageString` — ReExport (line 22) -> `src/shared/hooks/useLocalStorage.ts:203`
- `usePanelResize` — ReExport (line 23) -> `src/shared/hooks/usePanelResize.ts:151`
- `useTabOverflowMenu` — ReExport (line 24) -> `src/shared/hooks/useTabOverflowMenu.ts:12`
- `TAB_DRAG_ID_ATTR` — ReExport (line 25) -> `src/shared/hooks/useTabStripReorder.ts:15`
- `useTabStripReorder` — ReExport (line 25) -> `src/shared/hooks/useTabStripReorder.ts:35`
- `useTabStripRoving` — ReExport (line 26) -> `src/shared/hooks/useTabStripRoving.ts:21`

### `src/shared/ui/components/primitives/index.ts`

- `Button` — ReExport (line 1) -> `src/shared/ui/components/primitives/button.tsx:90`
- `EmptyState` — ReExport (line 2) -> `src/shared/ui/components/primitives/EmptyState.tsx:15`
- `IconButton` — ReExport (line 3) -> `src/shared/ui/components/primitives/icon-button.tsx:13`
- `IconBadge` — ReExport (line 4) -> `src/shared/ui/components/primitives/IconBadge.tsx:40`
- `InlineSpinner` — ReExport (line 5) -> `src/shared/ui/components/primitives/InlineSpinner.tsx:21`
- `ListItemCard` — ReExport (line 6) -> `src/shared/ui/components/primitives/ListItemCard.tsx:74`
- `SettingsRowIcon` — ReExport (line 7) -> `src/shared/ui/components/primitives/SettingsRow.tsx:9`
- `SettingsSection` — ReExport (line 8) -> `src/shared/ui/components/primitives/SettingsSection.tsx:100`
- `SettingsTabIcon` — ReExport (line 9) -> `src/shared/ui/components/primitives/SettingsTabIcon.tsx:29`
- `SettingsTabIntro` — ReExport (line 10) -> `src/shared/ui/components/primitives/SettingsTabIntro.tsx:38`
- `TabContextMenuShell` — ReExport (line 11) -> `src/shared/ui/components/primitives/TabContextMenuShell.tsx:32`
- `TabOverflowMenuShell` — ReExport (line 12) -> `src/shared/ui/components/primitives/TabOverflowMenuShell.tsx:45`
- `TabPill` — ReExport (line 13) -> `src/shared/ui/components/primitives/TabPill.tsx:29`
- `TabPillContainer` — ReExport (line 13) -> `src/shared/ui/components/primitives/TabPill.tsx:90`
- `TabPillIcon` — ReExport (line 13) -> `src/shared/ui/components/primitives/TabPill.tsx:53`
- `TabPillLabel` — ReExport (line 13) -> `src/shared/ui/components/primitives/TabPill.tsx:72`
- `TabStripHomeButton` — ReExport (line 14) -> `src/shared/ui/components/primitives/TabStripHomeButton.tsx:17`
- `ToolbarButton` — ReExport (line 15) -> `src/shared/ui/components/primitives/ToolbarButton.tsx:41`
- `ToolbarGroup` — ReExport (line 16) -> `src/shared/ui/components/primitives/ToolbarGroup.tsx:9`
- `Kbd` — ReExport (line 18) -> `src/shared/ui/components/primitives/tooltip.tsx:492`
- `Tooltip` — ReExport (line 19) -> `src/shared/ui/components/primitives/tooltip.tsx:350`
- `TooltipContent` — ReExport (line 20) -> `src/shared/ui/components/primitives/tooltip.tsx:285`
- `TooltipProvider` — ReExport (line 21) -> `src/shared/ui/components/primitives/tooltip.tsx:127`
- `TooltipTrigger` — ReExport (line 22) -> `src/shared/ui/components/primitives/tooltip.tsx:155`
- `WithTooltip` — ReExport (line 23) -> `src/shared/ui/components/primitives/tooltip.tsx:434`

### `shared/types/index.ts`

- `AiPlatform` — TypeReExport (line 18, type-only) -> `shared/types/ai.ts:20`
- `AiRegistry` — TypeReExport (line 19, type-only) -> `shared/types/ai.ts:41`
- `AiRegistryResponse` — TypeReExport (line 20, type-only) -> `shared/types/ai.ts:43`
- `ClearAiModelDataInput` — TypeReExport (line 21, type-only) -> `shared/types/ai.ts:57`
- `CustomAiInput` — TypeReExport (line 22, type-only) -> `shared/types/ai.ts:49`
- `CustomAiResult` — TypeReExport (line 23, type-only) -> `shared/types/ai.ts:55`
- `AiSelectorConfig` — TypeReExport (line 26, type-only) -> `shared/types/automation.ts:44`
- `AutomationConfig` — TypeReExport (line 27, type-only) -> `shared/types/automation.ts:75`
- `AutomationElementFingerprint` — TypeReExport (line 28, type-only) -> `shared/types/automation.ts:?`
- `AutomationExecutionDiagnostics` — TypeReExport (line 29, type-only) -> `shared/types/automation.ts:206`
- `AutomationExecutionResult` — TypeReExport (line 30, type-only) -> `shared/types/automation.ts:252`
- `AutomationHostDescriptor` — TypeReExport (line 31, type-only) -> `shared/types/automation.ts:19`
- `AutomationLookupStrategy` — TypeReExport (line 32, type-only) -> `shared/types/automation.ts:77`
- `AutomationSelectorDiagnostics` — TypeReExport (line 33, type-only) -> `shared/types/automation.ts:156`
- `ConfidenceLevel` — TypeReExport (line 34, type-only) -> `shared/types/automation.ts:89`
- `SelectorHealth` — TypeReExport (line 35, type-only) -> `shared/types/automation.ts:17`
- `SelectorLastRepair` — TypeReExport (line 36, type-only) -> `shared/types/automation.ts:144`
- `SelectorRepairCandidate` — TypeReExport (line 37, type-only) -> `shared/types/automation.ts:99`
- `SelectorRepairIntent` — TypeReExport (line 38, type-only) -> `shared/types/automation.ts:137`
- `SelectorRepairKind` — TypeReExport (line 39, type-only) -> `shared/types/automation.ts:92`
- `SelectorRepairReason` — TypeReExport (line 40, type-only) -> `shared/types/automation.ts:193`
- `SelectorRepairState` — TypeReExport (line 41, type-only) -> `shared/types/automation.ts:131`
- `SubmitMode` — TypeReExport (line 42, type-only) -> `shared/types/automation.ts:5`
- `CacheCleanupResult` — TypeReExport (line 44, type-only) -> `shared/types/electronApi.ts:64`
- `ChromeExtensionCookie` — TypeReExport (line 46, type-only) -> `shared/types/nativeMessaging.ts:123`
- `NativeMessagingConnectionStatus` — TypeReExport (line 47, type-only) -> `shared/types/nativeMessaging.ts:4`
- `NativeMessagingExtensionInfo` — TypeReExport (line 48, type-only) -> `shared/types/nativeMessaging.ts:26`
- `NativeMessagingExtensionInstallResult` — TypeReExport (line 49, type-only) -> `shared/types/nativeMessaging.ts:141`
- `NativeMessagingExtensionProfile` — TypeReExport (line 50, type-only) -> `shared/types/nativeMessaging.ts:14`
- `NativeMessagingProfileRemovalResult` — TypeReExport (line 51, type-only) -> `shared/types/nativeMessaging.ts:108`
- `NativeMessagingProfileRenameResult` — TypeReExport (line 52, type-only) -> `shared/types/nativeMessaging.ts:118`
- `PdfActionPoint` — TypeReExport (line 55, type-only) -> `shared/types/pdf.ts:61`
- `PdfFile` — TypeReExport (line 56, type-only) -> `shared/types/pdf.ts:9`
- `PdfSelection` — TypeReExport (line 57, type-only) -> `shared/types/pdf.ts:6`
- `PdfSelectOptions` — TypeReExport (line 58, type-only) -> `shared/types/pdf.ts:5`
- `SelectionPosition` — TypeReExport (line 59, type-only) -> `shared/types/pdf.ts:24`
- `ShellIntegrationStatus` — TypeReExport (line 61, type-only) -> `shared/types/shellIntegration.ts:10`
- `UpdateCheckResult` — TypeReExport (line 62, type-only) -> `shared/types/system.ts:5`

### `shared/selectorRepair/index.ts`

- `SelectorRepairEvidence` — TypeReExport (line 32, type-only) -> `shared/selectorRepair/evidenceTypes.ts:23`
- `MAX_REPAIR_CANDIDATE_COUNT` — ReExport (line 34) -> `shared/selectorRepair/policyThresholds.ts:40`
- `MIN_AUTO_REPAIR_SCORE_GAP` — ReExport (line 35) -> `shared/selectorRepair/policyThresholds.ts:29`
- `REPAIR_FLAP_WINDOW_MS` — ReExport (line 36) -> `shared/selectorRepair/policyThresholds.ts:37`
- `REPAIR_SCORE_BONUS_INTERACTIVE` — ReExport (line 37) -> `shared/selectorRepair/policyThresholds.ts:62`
- `REPAIR_SCORE_BONUS_MAX` — ReExport (line 38) -> `shared/selectorRepair/policyThresholds.ts:63`
- `REPAIR_SCORE_BONUS_STABLE_SELECTOR` — ReExport (line 39) -> `shared/selectorRepair/policyThresholds.ts:61`
- `SELF_HEAL_PROMOTION_SUCCESS_THRESHOLD` — ReExport (line 40) -> `shared/selectorRepair/policyThresholds.ts:17`
- `advanceRepairCandidate` — ReExport (line 43) -> `shared/selectorRepair/repairCandidate.ts:103`
- `buildRepairCandidateId` — ReExport (line 44) -> `shared/selectorRepair/repairCandidate.ts:24`
- `getRepairCandidate` — ReExport (line 45) -> `shared/selectorRepair/repairCandidate.ts:143`
- `isSameRepairCandidate` — ReExport (line 46) -> `shared/selectorRepair/repairCandidate.ts:55`
- `classifyRepairEligibility` — ReExport (line 49) -> `shared/selectorRepair/repairEvidence.ts:22`
- `compareRepairEvidence` — ReExport (line 50) -> `shared/selectorRepair/repairEvidence.ts:85`
- `isUsableRepairEvidence` — ReExport (line 51) -> `shared/selectorRepair/repairEvidence.ts:64`
- `buildPromotedSelectors` — ReExport (line 54) -> `shared/selectorRepair/selectorPromotion.ts:78`
- `isPromotionEligible` — ReExport (line 55) -> `shared/selectorRepair/selectorPromotion.ts:22`
- `isRepairFlapping` — ReExport (line 56) -> `shared/selectorRepair/selectorPromotion.ts:39`
- `getLocatorSelectorKeys` — ReExport (line 59) -> `shared/selectorRepair/selectorValidation.ts:51`
- `isInternalMarkerSelector` — ReExport (line 60) -> `shared/selectorRepair/selectorValidation.ts:29`
- `isPersistableSelector` — ReExport (line 61) -> `shared/selectorRepair/selectorValidation.ts:42`
- `AUTOMATION_LOOKUP_STRATEGIES` — ReExport (line 64) -> `shared/selectorRepair/strategyVocabulary.ts:11`
- `CONFIDENCE_LEVELS` — ReExport (line 65) -> `shared/selectorRepair/strategyVocabulary.ts:24`
- `isConfidenceLevel` — ReExport (line 66) -> `shared/selectorRepair/strategyVocabulary.ts:63`
- `isLookupStrategy` — ReExport (line 67) -> `shared/selectorRepair/strategyVocabulary.ts:53`
- `isProviderDerivedStrategy` — ReExport (line 68) -> `shared/selectorRepair/strategyVocabulary.ts:85`
- `isRecoveryStrategy` — ReExport (line 69) -> `shared/selectorRepair/strategyVocabulary.ts:72`
- `normalizeConfidenceLevel` — ReExport (line 70) -> `shared/selectorRepair/strategyVocabulary.ts:67`
- `normalizeLookupStrategy` — ReExport (line 71) -> `shared/selectorRepair/strategyVocabulary.ts:59`
- `RECOVERY_LOOKUP_STRATEGIES` — ReExport (line 72) -> `shared/selectorRepair/strategyVocabulary.ts:44`

### `shared/selectorDiscovery/index.ts`

- `DISCOVERY_BUTTON_MIN_SCORE` — ReExport (line 8) -> `shared/selectorDiscovery/policy.ts:28`
- `DISCOVERY_INPUT_MIN_SCORE` — ReExport (line 9) -> `shared/selectorDiscovery/policy.ts:25`
- `DISCOVERY_MIN_SCORE_GAP` — ReExport (line 10) -> `shared/selectorDiscovery/policy.ts:31`
- `DISCOVERY_PAIR_MIN_SCORE` — ReExport (line 11) -> `shared/selectorDiscovery/policy.ts:34`
- `discoveryRepairConfidence` — ReExport (line 12) -> `shared/selectorDiscovery/policy.ts:203`
- `evaluateDiscoveryResult` — ReExport (line 13) -> `shared/selectorDiscovery/policy.ts:119`
- `isBehavioralEvidenceStrong` — ReExport (line 14) -> `shared/selectorDiscovery/policy.ts:99`
- `isDifferentialEvidenceUsable` — ReExport (line 15) -> `shared/selectorDiscovery/policy.ts:78`
- `DiscoveryVerdict` — TypeReExport (line 18, type-only) -> `shared/selectorDiscovery/types.ts:179`
- `SelectorDiscoveryRequestOptions` — TypeReExport (line 19, type-only) -> `shared/selectorDiscovery/types.ts:28`
- `SelectorDiscoveryResult` — TypeReExport (line 20, type-only) -> `shared/selectorDiscovery/types.ts:163`

## Unsupported / cozulemeyen semboller

Statik olarak cozulemeyen sembol veya re-export bildirimi yok.
