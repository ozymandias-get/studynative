import { SITE_SESSION_PROTOCOL_VERSION } from '@shared-core/constants/siteSessionProtocol'
import type { NativeMessagingExtensionProfile } from '@shared-core/types'

import { Input } from '@app/components/ui/input'
import { Button, IconButton, WithTooltip } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import {
  Cancel01Icon,
  Delete02Icon,
  LaptopIcon,
  PencilEdit01Icon,
  Tick02Icon
} from '@hugeicons/core-free-icons'
import { memo, useEffect, useRef } from 'react'

type Translate = (key: string, options?: Record<string, string>) => string
const PROFILE_NAME_MAX_LENGTH = 60

function isProfileOutdated(profile: NativeMessagingExtensionProfile): boolean {
  return profile.protocolVersion !== null && profile.protocolVersion < SITE_SESSION_PROTOCOL_VERSION
}

/**
 * The single readiness predicate. Text and lamp both derive from it, so an
 * outdated extension can never be described as "update required" while the dot
 * paints green.
 */
function isProfileReady(profile: NativeMessagingExtensionProfile): boolean {
  return profile.connected && profile.paired && !isProfileOutdated(profile)
}

function profileStateKey(profile: NativeMessagingExtensionProfile): string {
  if (!profile.connected) return 'ws_profile_disconnected'
  if (isProfileOutdated(profile)) return 'ws_profile_outdated'
  if (!profile.paired) return 'ws_profile_pairing'
  return 'ws_profile_connected'
}

/** The name shown for a profile: its own custom name or its permanent number. */
function profileDisplayName(
  profile: NativeMessagingExtensionProfile,
  index: number,
  t: Translate
): string {
  if (profile.customName) return profile.customName
  // A stale main process may still answer without the number while the
  // renderer is updated. Never render "undefined"; the list order is the best
  // available fallback until the app restarts with the new main process.
  const number =
    typeof profile.profileNumber === 'number' && profile.profileNumber > 0
      ? profile.profileNumber
      : index + 1
  return t('ws_profile_auto_name', { number: String(number) })
}

/**
 * One readiness signal instead of a protocol log: green means the profile can
 * be used right now, amber means connected but still pairing (or an outdated
 * extension), grey means no bridge at all.
 */
function profileLampTone(profile: NativeMessagingExtensionProfile): string {
  if (isProfileReady(profile)) {
    return 'bg-success ring-2 ring-success/25'
  }
  if (profile.connected) {
    return 'bg-warning ring-2 ring-warning/25'
  }
  return 'bg-default-hover'
}

interface ExtensionProfileRowProps {
  profile: NativeMessagingExtensionProfile
  index: number
  t: Translate
  selected: boolean
  renaming: boolean
  renameValue: string
  actionPending: boolean
  onRenameValueChange: (value: string) => void
  onStartRename: (profile: NativeMessagingExtensionProfile) => void
  onCancelRename: () => void
  onSaveRename: (profile: NativeMessagingExtensionProfile, value?: string) => void
  onRemove: (profile: NativeMessagingExtensionProfile) => void
  onSelect: (profileId: string) => void
}

/**
 * One Chrome profile row: readiness lamp, name (or inline rename field), state
 * text and actions. Presentation only — every decision callback stays with
 * the selector that owns the mutations and the pending-action guard.
 */
function ExtensionProfileRow({
  profile,
  index,
  t,
  selected: isSelected,
  renaming: isRenaming,
  renameValue,
  actionPending: isProfileActionPending,
  onRenameValueChange,
  onStartRename,
  onCancelRename,
  onSaveRename,
  onRemove,
  onSelect
}: ExtensionProfileRowProps) {
  const displayName = profileDisplayName(profile, index, t)
  const renameInputRef = useRef<HTMLInputElement>(null)
  const hasRenameChange = renameValue.trim() !== (profile.customName ?? '').trim()

  useEffect(() => {
    if (isRenaming) renameInputRef.current?.focus()
  }, [isRenaming])

  return (
    <div
      role="listitem"
      data-escape-owned={isRenaming ? '' : undefined}
      className={`border-border flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 ${
        isSelected ? 'bg-surface-secondary border-accent/30' : 'bg-transparent'
      }`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <span
          aria-hidden="true"
          className={`size-2.5 shrink-0 rounded-full transition-shadow ${profileLampTone(profile)}`}
        />
        <AppIcon icon={LaptopIcon} size={16} className="text-muted shrink-0" />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {isRenaming ? (
              <>
                <Input
                  ref={renameInputRef}
                  data-escape-owned={isRenaming ? '' : undefined}
                  size="sm"
                  value={renameValue}
                  maxLength={PROFILE_NAME_MAX_LENGTH}
                  aria-label={t('ws_profile_rename_label')}
                  placeholder={displayName}
                  onChange={(event) => onRenameValueChange(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      if (event.nativeEvent.isComposing) return
                      event.preventDefault()
                      if (hasRenameChange) onSaveRename(profile)
                      return
                    }
                    if (event.key === 'Escape') {
                      event.preventDefault()
                      event.stopPropagation()
                      onCancelRename()
                    }
                  }}
                  className="max-w-56"
                />
                <span className="text-sn-10 text-muted tabular-nums">
                  {renameValue.length}/{PROFILE_NAME_MAX_LENGTH}
                </span>
              </>
            ) : (
              <span className="text-sn-13 text-foreground truncate font-semibold">
                {displayName}
              </span>
            )}
            {isSelected && (
              <span className="bg-default text-accent border-accent/20 text-sn-10 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-semibold">
                <AppIcon icon={Tick02Icon} size={12} />
                {t('ws_profile_selected')}
              </span>
            )}
          </div>
          <span className="text-sn-11 text-muted">{t(profileStateKey(profile))}</span>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {isRenaming ? (
          <>
            <WithTooltip label={t('ws_profile_rename_save')}>
              <IconButton
                type="button"
                variant="ghost"
                size="compact"
                onClick={() => onSaveRename(profile)}
                disabled={isProfileActionPending || !hasRenameChange}
                aria-label={t('ws_profile_rename_save')}
              >
                <AppIcon icon={Tick02Icon} size={14} />
              </IconButton>
            </WithTooltip>
            {profile.customName ? (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => {
                  onSaveRename(profile, '')
                }}
                disabled={isProfileActionPending}
                className="focus-visible:ring-focus focus-visible:ring-2 focus-visible:outline-none"
              >
                <span className="text-sn-11">{t('ws_profile_rename_clear')}</span>
              </Button>
            ) : null}
            <WithTooltip label={t('ws_profile_rename_cancel')}>
              <IconButton
                type="button"
                variant="ghost"
                size="compact"
                onClick={onCancelRename}
                disabled={isProfileActionPending}
                aria-label={t('ws_profile_rename_cancel')}
              >
                <AppIcon icon={Cancel01Icon} size={14} />
              </IconButton>
            </WithTooltip>
          </>
        ) : (
          <>
            <WithTooltip label={t('ws_profile_rename_btn')}>
              <IconButton
                type="button"
                variant="ghost"
                size="compact"
                onClick={() => onStartRename(profile)}
                disabled={isProfileActionPending}
                aria-label={`${t('ws_profile_rename_btn')} ${displayName}`}
              >
                <AppIcon icon={PencilEdit01Icon} size={14} />
              </IconButton>
            </WithTooltip>
            <WithTooltip label={t('ws_profile_remove_btn')}>
              <IconButton
                type="button"
                variant="ghost"
                size="compact"
                onClick={() => void onRemove(profile)}
                disabled={isProfileActionPending}
                aria-label={`${t('ws_profile_remove_btn')} ${displayName}`}
              >
                <AppIcon icon={Delete02Icon} size={14} />
              </IconButton>
            </WithTooltip>
            <Button
              type="button"
              variant={isSelected ? 'outline' : 'secondary'}
              size="xs"
              onClick={() => onSelect(profile.id)}
              disabled={isSelected || isProfileActionPending}
              className="shrink-0"
            >
              <span className="text-sn-11 font-semibold">
                {isSelected ? t('ws_profile_selected') : t('ws_profile_select_btn')}
              </span>
            </Button>
          </>
        )}
      </div>
    </div>
  )
}

export default memo(ExtensionProfileRow)
