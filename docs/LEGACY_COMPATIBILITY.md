# Legacy Compatibility Inventory

This file is the central inventory for backward-compatibility code that keeps
older user profiles or removed features safe. Every entry records whether it
protects user data (keep) or is a temporary migration (retire when the upgrade
window closes).

| Area                                | Location                                                                    | Why it stays                                                                                                           | Removal target                                                      |
| ----------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Encrypted API chat config           | `electron/core/cacheRegistry.ts` (`api_chat_config.json`)                   | Protects a user's encrypted API keys from cache sweeps; the feature is gone but the file is never rewritten.           | Permanent data protection until an explicit export migration ships. |
| Legacy site platforms               | `electron/features/ai/customPlatformStore.ts` (`filterLegacySitePlatforms`) | Hides old plain-website entries without rewriting the user's custom platform file.                                     | v8+ together with a migration that preserves entries.               |
| Legacy single reading-history entry | `src/features/pdf/hooks/readingHistoryRepository.ts`                        | Reads the old single-object format and migrates it to the array format on the next write.                              | v8+ after the upgrade window.                                       |
| Legacy storage cleanup              | `src/app/effects/AppEffects.tsx` (`LEGACY_STORAGE_CLEANUP_KEY`)             | Removes removed-feature keys once per profile.                                                                         | v8+ once no profiles can upgrade from older versions.               |
| AI tabs storage key                 | `src/shared/constants/storageKeys.ts` (`AI_TABS` = `pinnedAiTabs`)          | Preserves every existing profile's open AI tabs and strip order.                                                       | Rename only with a read-migrate-write migration.                    |
| Retired settings tab ids            | `src/features/settings/ui/modal/settingsTabDefinitions.tsx`                 | Removed in v7.6.5 after verification that no internal caller, persisted setting, or deep-link source uses the old ids. | Removed.                                                            |
