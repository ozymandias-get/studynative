import type { AiPlatform } from '@shared-core/types'

import { IconButton, SettingsRowIcon, WithTooltip } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { ArrowRight01Icon, GridViewIcon, StarIcon } from '@hugeicons/core-free-icons'
import { memo, type ReactNode } from 'react'

import { getAiPlatformIcon, getAiPlatformLabel } from '../shared/aiPlatformPresentation'
import SettingsToggleSwitch from '../shared/SettingsToggleSwitch'

/**
 * Lowercases without changing UTF-16 length, so match indices stay aligned
 * with the original text. `İ` lowercases to `i` + combining dot (2 units);
 * keeping it as `i` avoids shifting every later highlight.
 */
function foldSearchText(value: string): string {
  let folded = ''
  for (const char of value) {
    if (char === '\u0130') {
      folded += 'i'
      continue
    }
    const lower = char.toLowerCase()
    folded += lower.length === char.length ? lower : char
  }
  return folded
}

/** Wraps every case-insensitive occurrence of `query` in a highlight mark. */
export function highlightMatch(text: string, query: string): ReactNode {
  const needle = query.trim()
  if (!needle) return text
  const haystack = foldSearchText(text)
  const target = foldSearchText(needle)
  let cursor = 0
  let index = haystack.indexOf(target)
  if (index === -1) return text

  const parts: ReactNode[] = []
  let key = 0
  while (index !== -1) {
    if (index > cursor) parts.push(text.slice(cursor, index))
    parts.push(
      <mark key={key} className="text-foreground bg-warning/25 rounded-sm">
        {text.slice(index, index + target.length)}
      </mark>
    )
    key += 1
    cursor = index + target.length
    index = haystack.indexOf(target, cursor)
  }
  if (cursor < text.length) parts.push(text.slice(cursor))
  return parts
}

function hostnameOf(url: string | undefined): string | null {
  if (!url) return null
  try {
    return new URL(url).hostname
  } catch {
    return null
  }
}

interface AiModelRowProps {
  modelKey: string
  site: AiPlatform
  isEnabled: boolean
  isLastModel: boolean
  isFavorite: boolean
  canFavorite: boolean
  searchQuery: string
  t: (key: string) => string
  onToggle: (key: string) => void
  onToggleFavorite: (key: string) => void
  isExpanded?: boolean
  onToggleExpanded?: (key: string) => void
}

/**
 * Lightweight AI-Home-style platform card.
 *
 * Uses a flat native group + button overlay instead of an Accordion/Panel tree
 * so large catalogues render and scroll without layout or animation stutter.
 */
const AiModelRow = memo(function AiModelRow({
  modelKey,
  site,
  isEnabled,
  isLastModel,
  isFavorite,
  canFavorite,
  searchQuery,
  t,
  onToggle,
  onToggleFavorite,
  isExpanded = false,
  onToggleExpanded
}: AiModelRowProps) {
  const isCustom = site.isCustom
  const hostname = hostnameOf(site.url)
  const platformLabel = getAiPlatformLabel(site, modelKey, t)
  const isDisclosureEnabled = Boolean(onToggleExpanded)
  const favoriteLabel = `${t(isFavorite ? 'remove_favorite_model' : 'add_favorite_model')} — ${platformLabel}`

  return (
    <div
      role="group"
      aria-label={platformLabel}
      className={`group/row relative flex items-center justify-between gap-2.5 rounded-2xl border px-3.5 py-2.5 transition-colors ${
        isExpanded
          ? 'border-border-secondary bg-surface-secondary/70'
          : isDisclosureEnabled
            ? 'border-border/80 bg-surface hover:border-border-secondary hover:bg-surface-secondary/60'
            : 'border-border/80 bg-surface'
      }`}
    >
      {isDisclosureEnabled && (
        <button
          type="button"
          aria-expanded={isExpanded}
          aria-controls={`ai-platform-details-${modelKey}`}
          aria-label={`${t(isExpanded ? 'ai_platform_collapse' : 'ai_platform_expand')} — ${platformLabel}`}
          onClick={() => onToggleExpanded?.(modelKey)}
          className="focus-visible:ring-focus absolute inset-0 z-0 h-full w-full cursor-pointer rounded-2xl hover:bg-transparent focus-visible:ring-2 focus-visible:outline-none"
        />
      )}

      <div className="pointer-events-none relative z-10 flex min-w-0 items-center gap-3">
        <SettingsRowIcon className="size-9 rounded-xl">
          {getAiPlatformIcon(
            site,
            modelKey,
            <AppIcon icon={GridViewIcon} className="h-5 w-5" strokeWidth={1.5} />
          )}
        </SettingsRowIcon>

        <div className="min-w-0 space-y-0.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="text-sn-13 text-foreground truncate font-semibold">
              {highlightMatch(platformLabel, searchQuery)}
            </span>
            {isCustom && (
              <span className="text-accent border-accent/20 bg-surface-secondary text-sn-10 shrink-0 rounded-md border px-1.5 py-0.5 font-semibold uppercase">
                {t('custom_badge')}
              </span>
            )}
          </div>
          <div className="text-sn-11 flex min-w-0 items-center gap-1.5">
            <span
              aria-hidden
              className={`size-1.5 shrink-0 rounded-full ${
                isEnabled ? 'bg-success' : 'bg-muted/40'
              }`}
            />
            <span className="sr-only">{isEnabled ? t('model_active') : t('model_inactive')}</span>
            {hostname && (
              // The span mirrors the row disclosure click without adding a Tab stop.
              // eslint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events
              <span
                dir="ltr"
                tabIndex={-1}
                onClick={(event) => {
                  if (!isDisclosureEnabled) return
                  event.stopPropagation()
                  onToggleExpanded?.(modelKey)
                }}
                className={`text-muted pointer-events-auto min-w-0 truncate ${
                  isDisclosureEnabled ? 'cursor-pointer' : ''
                }`}
              >
                {hostname}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="pointer-events-none relative z-10 flex shrink-0 items-center gap-1">
        {canFavorite && (
          <WithTooltip label={favoriteLabel}>
            <IconButton
              type="button"
              size="compact"
              variant="ghost"
              aria-pressed={isFavorite}
              aria-label={favoriteLabel}
              className={`pointer-events-auto ${isFavorite ? 'text-warning' : 'text-muted'}`}
              onClick={(event) => {
                event.preventDefault()
                event.stopPropagation()
                onToggleFavorite(modelKey)
              }}
            >
              <AppIcon
                icon={StarIcon}
                size={16}
                className={isFavorite ? 'fill-current' : undefined}
              />
            </IconButton>
          </WithTooltip>
        )}

        {isLastModel ? (
          <WithTooltip label={t('ai_last_model_protection')}>
            <SettingsToggleSwitch
              aria-label={platformLabel}
              checked={isEnabled}
              onChange={() => !isLastModel && onToggle(modelKey)}
              disabled
              className="pointer-events-auto"
            />
          </WithTooltip>
        ) : (
          <SettingsToggleSwitch
            aria-label={platformLabel}
            checked={isEnabled}
            onChange={() => onToggle(modelKey)}
            className="pointer-events-auto"
          />
        )}

        {isDisclosureEnabled && (
          <AppIcon
            icon={ArrowRight01Icon}
            size={14}
            aria-hidden="true"
            className={`text-muted group-hover/row:text-foreground pointer-events-none ms-0.5 shrink-0 transition-transform motion-reduce:transition-none rtl:rotate-180 ${
              isExpanded ? 'rotate-90 rtl:rotate-90' : ''
            }`}
          />
        )}
      </div>
    </div>
  )
})

export default AiModelRow
