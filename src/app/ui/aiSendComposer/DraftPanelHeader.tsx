import { cn } from '@shared/lib/uiUtils'
import { Button, IconButton, WithTooltip } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import {
  ArrowDown01Icon,
  ArrowTurnBackwardIcon,
  Loading03Icon,
  SparklesIcon
} from '@hugeicons/core-free-icons'
import { memo } from 'react'
import { useTranslation } from 'react-i18next'

import DraftOverflowMenu from './DraftOverflowMenu'
import type { SendFeedback } from './types'

interface DraftPanelHeaderProps {
  /** İkon rozetinin tonu: hata/kısmi teslimatta uyarı rengi, değilse seçim rengi. */
  feedback: SendFeedback
  isSending: boolean
  totalItems: number
  itemIds: string[]
  onClearAll: () => void
  /** Paneli kapatır; odak geri yükleme kararı çağırandadır (fareyle dışarı tıklama odağı çalmaz). */
  onClose: () => void
  firstPage?: number | null
  onJumpToFirstPage?: () => void
}

/**
 * Panelin A katmanı — başlık: ikon rozeti + ad + sayı rozeti tek hizada okunur.
 *
 * `relative z-[2]` açılan taşma menüsünü, alttaki kaydırılabilir gövdenin
 * üstünde tutar. Yalnızca sunumdur: gönderim durumu ve kapanış kararı
 * çağırandan prop olarak gelir, burada hiçbir state tutulmaz.
 */
function DraftPanelHeader({
  feedback,
  isSending,
  totalItems,
  itemIds,
  onClearAll,
  onClose,
  firstPage = null,
  onJumpToFirstPage
}: DraftPanelHeaderProps) {
  const { t } = useTranslation()

  return (
    <header className="border-border relative z-[2] flex h-10 shrink-0 items-center gap-2 rounded-t-2xl border-b px-3.5">
      <span
        style={
          feedback !== 'error' && feedback !== 'incomplete'
            ? {
                color: 'var(--selection-color-source, var(--accent))',
                backgroundColor:
                  'color-mix(in oklch, var(--selection-color-source, var(--accent)) 15%, transparent)'
              }
            : undefined
        }
        className={cn(
          'flex size-6 shrink-0 items-center justify-center rounded-full transition-colors',
          feedback === 'error'
            ? 'border-danger/30 bg-danger/12 text-danger border'
            : feedback === 'incomplete'
              ? 'border-warning/30 bg-warning/12 text-warning border'
              : 'bg-default text-accent'
        )}
        aria-hidden
      >
        {isSending ? (
          <AppIcon icon={Loading03Icon} size={14} className="animate-spin" />
        ) : (
          <AppIcon icon={SparklesIcon} size={14} />
        )}
      </span>
      <p className="text-sn-12 text-foreground tracking-sn-tight shrink-0 font-semibold">
        {t('ai_draft_badge')}
      </p>
      <span
        style={
          totalItems > 0
            ? {
                color: 'var(--selection-color-source, var(--accent))',
                backgroundColor:
                  'color-mix(in oklch, var(--selection-color-source, var(--accent)) 14%, transparent)'
              }
            : undefined
        }
        className={cn(
          'text-sn-10 shrink-0 rounded-full px-2 py-0.5 font-semibold tabular-nums transition-colors',
          totalItems > 0 ? 'bg-default text-accent' : 'text-muted bg-surface'
        )}
      >
        {t('ai_draft_content_count', { count: totalItems })}
      </span>
      <span className="flex-1" />
      {firstPage !== null && onJumpToFirstPage && (
        <WithTooltip label={t('ai_draft_jump_first_page', { page: firstPage })}>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={onJumpToFirstPage}
            aria-label={t('ai_draft_jump_first_page', { page: firstPage })}
            data-testid="ai-draft-panel-jump-first-page"
            className="text-sn-11 border-border/80 bg-surface-secondary text-muted hover:border-border-secondary hover:bg-surface-tertiary hover:text-foreground h-7 shrink-0 gap-1 rounded-full border px-2.5 font-medium tabular-nums transition-colors"
          >
            <AppIcon icon={ArrowTurnBackwardIcon} size={12} />
            <span>{t('ai_draft_first_page_short', { page: firstPage })}</span>
          </Button>
        </WithTooltip>
      )}
      <DraftOverflowMenu
        onClearAll={onClearAll}
        totalItems={totalItems}
        itemIds={itemIds}
        disabled={isSending}
      />
      <WithTooltip label={t('ai_draft_close')}>
        <IconButton
          type="button"
          variant="ghost"
          size="compact"
          onClick={onClose}
          aria-label={t('ai_draft_close')}
          aria-expanded
          aria-controls="ai-draft-dock-body"
          className="text-muted hover:text-foreground"
        >
          <AppIcon icon={ArrowDown01Icon} size={14} />
        </IconButton>
      </WithTooltip>
    </header>
  )
}

export default memo(DraftPanelHeader)
