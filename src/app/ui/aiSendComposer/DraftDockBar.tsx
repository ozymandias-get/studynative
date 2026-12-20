import { cn } from '@shared/lib/uiUtils'
import { Button, InlineSpinner, WithTooltip } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import {
  Alert02Icon,
  AlertCircleIcon,
  ArrowTurnBackwardIcon,
  ArrowUp01Icon,
  File02Icon,
  Loading03Icon,
  RotateLeft01Icon,
  SentIcon,
  SparklesIcon
} from '@hugeicons/core-free-icons'
import { memo, type Ref, useId } from 'react'
import { useTranslation } from 'react-i18next'

import {
  DRAFT_SEND_INTENT_KEYS,
  isDraftSendIntentActionable,
  resolveDraftSendIntent
} from './draftSendIntent'
import type { SendFeedback } from './types'

interface DraftDockBarProps {
  itemCount: number
  autoSend: boolean
  isSending: boolean
  feedback: SendFeedback
  isOpen: boolean
  onToggle: () => void
  /** Hap üzerinden doğrudan gönderim; panel açılmadan aynı yolu kullanır. */
  onSend: () => void
  /**
   * Dock kapalıyken de anlaşılır olması gereken durum (gönderiliyor / sonuç).
   * Boş string ise gösterilmez; hapın içinde kısa bir rozet olarak durur.
   */
  statusLabel?: string
  statusTone?: 'neutral' | 'warning' | 'error'
  /**
   * Aktif talimatların kısa adları (hızlı işlem, ek not). Tek bir kompakt
   * göstergeye sığar; uzun etiketler satırı doldurmaz, tamamı tooltip'te okunur.
   */
  instructionLabels?: string[]
  /** First source page in the draft queue, used for quick return navigation. */
  firstPage?: number | null
  onJumpToFirstPage?: () => void
  badgeRef?: Ref<HTMLButtonElement>
}

/**
 * Kapalı dock — PDF yüzeyinin altında duran yüzen hap.
 *
 * Ekranı kaplayan bir şerit değil, kartın en küçük hali: cam yüzey, yuvarlak
 * kenar, ikon rozeti + ad + sayı + durum. PDF'in alt kenarından `p-3/p-4` içeri
 * boşlukla ayrıldığı için sayfanın alt kenarı her zaman görünür kalır.
 *
 * **Kuyruk doluyken gönder düğmesi de burada durur.** Açmak, yazmak, göndermek
 * üç ayrı adımdı; "gönder" tek tık uzaktayken paneli açmak gereksiz bir ara
 * adımıydı. Düğme yalnızca `itemCount > 0` iken görünür, panel açıldığında yoktur
 * (aynı eylem orada zaten var) ve kapandığında da kaybolmaz — gönderim sırasında
 * yerini korur, genişlik zıplamaz.
 *
 * Hiyerarşi: **ad + sayı → tek belirgin eylem**. Durum rozeti ancak bir sonuç
 * varken görünür ve `role="status"` ile duyurulur; renk tek başına anlam taşımaz.
 */
function DraftDockBar({
  itemCount,
  autoSend: isAutoSend,
  isSending,
  feedback,
  isOpen,
  onToggle,
  onSend,
  statusLabel,
  statusTone = 'neutral',
  instructionLabels = [],
  firstPage = null,
  onJumpToFirstPage,
  badgeRef
}: DraftDockBarProps) {
  const { t } = useTranslation()

  const intent = resolveDraftSendIntent({ autoSend: isAutoSend, feedback, isSubmitting: isSending })
  const sendLabel = t(DRAFT_SEND_INTENT_KEYS[intent])
  // Kısmi uygulama ve süren gönderim: iki durumda da yeni bir iş başlatılamaz.
  const canSend = itemCount > 0 && isDraftSendIntentActionable(intent)
  const instructionLabel = instructionLabels.join(' · ')
  const instructionsId = useId()
  const itemCountLabel = t('ai_draft_content_count', { count: itemCount })
  const badgeLabel = [
    isOpen ? t('ai_draft_close') : t('ai_draft_open'),
    itemCountLabel,
    statusLabel
  ]
    .filter(Boolean)
    .join(' — ')
  const badgeTooltip = [instructionLabel, statusLabel].filter(Boolean).join(' · ')

  const sendIcon = intent === 'retry' ? RotateLeft01Icon : SentIcon
  // Dar hapta durum metni ikona iner; ikon her genişlikte görünür kalır ve
  // metin `sr-only` olarak duyurulmaya devam eder (kritik hata kaybolmaz).
  const statusIcon =
    statusTone === 'error'
      ? AlertCircleIcon
      : statusTone === 'warning'
        ? Alert02Icon
        : Loading03Icon

  const toneClasses =
    statusTone === 'error'
      ? 'border border-danger/30 bg-danger/12 text-danger'
      : statusTone === 'warning'
        ? 'border border-warning/30 bg-warning/12 text-warning'
        : 'bg-default text-accent'

  return (
    <div
      data-testid="ai-draft-dock-bar"
      className="motion-normal border-border bg-surface shadow-overlay flex h-10 max-w-full items-center gap-1 rounded-full border p-1 transition-colors"
    >
      <WithTooltip label={badgeTooltip}>
        <Button
          ref={badgeRef}
          type="button"
          variant="ghost"
          size="xs"
          onClick={onToggle}
          aria-expanded={isOpen}
          aria-controls="ai-draft-dock-body"
          aria-label={badgeLabel}
          aria-describedby={instructionLabel ? instructionsId : undefined}
          data-testid="ai-draft-badge"
          className="group h-full min-w-0 flex-1 justify-start gap-2 rounded-full pr-2.5 pl-1 text-left"
        >
          <span
            style={
              statusTone === 'neutral'
                ? {
                    color: 'var(--selection-color-source, var(--accent))',
                    backgroundColor:
                      'color-mix(in oklch, var(--selection-color-source, var(--accent)) 15%, transparent)'
                  }
                : undefined
            }
            className={cn(
              'flex size-6 shrink-0 items-center justify-center rounded-full transition-colors',
              toneClasses
            )}
            aria-hidden
          >
            {isSending ? (
              <AppIcon icon={Loading03Icon} size={14} className="animate-spin" />
            ) : (
              <AppIcon icon={SparklesIcon} size={14} />
            )}
          </span>

          <span
            data-testid="ai-draft-dock-title"
            className="text-sn-12 text-foreground tracking-sn-tight shrink-0 font-semibold @max-[20rem]:hidden"
          >
            {t('ai_draft_badge')}
          </span>

          <span
            style={
              itemCount > 0
                ? {
                    color: 'var(--selection-color-source, var(--accent))',
                    backgroundColor:
                      'color-mix(in oklch, var(--selection-color-source, var(--accent)) 14%, transparent)'
                  }
                : undefined
            }
            className={cn(
              'text-sn-10 shrink-0 rounded-full px-2 py-0.5 font-semibold tabular-nums transition-colors @max-[15rem]:hidden',
              itemCount > 0 ? 'text-accent bg-default' : 'text-muted bg-default'
            )}
          >
            {t('ai_draft_content_count', { count: itemCount })}
          </span>

          {instructionLabel && (
            <span
              id={instructionsId}
              data-testid="ai-draft-instruction-hint"
              className="text-muted/70 flex size-4 shrink-0 items-center justify-center @max-[22rem]:hidden"
            >
              <AppIcon icon={File02Icon} size={12} />
              <span className="sr-only">{instructionLabel}</span>
            </span>
          )}

          {statusLabel && (
            <span
              role="status"
              aria-live="polite"
              className="flex min-w-0 shrink items-center gap-1"
            >
              <AppIcon
                icon={statusIcon}
                size={14}
                className={cn(
                  'shrink-0 @min-[24rem]:hidden',
                  statusTone === 'neutral' && isSending && 'animate-spin',
                  statusTone === 'error' && 'text-danger',
                  statusTone === 'warning' && 'text-warning',
                  statusTone === 'neutral' && 'text-muted'
                )}
              />
              <span
                className={cn(
                  'text-sn-11 max-w-[12rem] truncate font-medium @max-[24rem]:sr-only',
                  statusTone === 'error' && 'text-danger',
                  statusTone === 'warning' && 'text-warning',
                  statusTone === 'neutral' && 'text-muted'
                )}
              >
                {statusLabel}
              </span>
            </span>
          )}

          <AppIcon
            icon={ArrowUp01Icon}
            size={14}
            className="text-muted/70 group-hover:text-foreground ml-0.5 shrink-0 transition-transform group-hover:-translate-y-px"
          />
        </Button>
      </WithTooltip>

      {/* İki düğme kardeş, iç içe değil: `<button>` içine `<button>` geçersiz HTML'dir
          ve ekran okuyucular tıklama hedefini kaybeder. */}
      {firstPage !== null && onJumpToFirstPage && (
        <WithTooltip label={t('ai_draft_jump_first_page', { page: firstPage })}>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={onJumpToFirstPage}
            aria-label={t('ai_draft_jump_first_page', { page: firstPage })}
            data-testid="ai-draft-jump-first-page"
            className="text-sn-11 border-border/80 bg-surface-secondary text-muted hover:border-border-secondary hover:bg-surface-tertiary hover:text-foreground h-8 shrink-0 gap-1 rounded-full border px-2.5 font-medium tabular-nums transition-colors @max-[20rem]:px-2 @max-[14rem]:hidden"
          >
            <AppIcon icon={ArrowTurnBackwardIcon} size={12} />
            <span className="@max-[20rem]:sr-only">
              {t('ai_draft_first_page_short', { page: firstPage })}
            </span>
          </Button>
        </WithTooltip>
      )}

      {itemCount > 0 && (
        <WithTooltip label={sendLabel}>
          <Button
            type="button"
            onClick={onSend}
            disabled={!canSend}
            size="sm"
            aria-label={sendLabel}
            data-testid="ai-draft-pill-send"
            className={cn(
              'text-sn-11 h-8 shrink-0 gap-1.5 rounded-full px-3.5 font-semibold transition-[background-color,color,box-shadow]',
              canSend
                ? 'bg-foreground text-background hover:bg-foreground/90'
                : 'bg-surface-tertiary text-muted hover:bg-surface-tertiary border-0 opacity-100 shadow-none'
            )}
          >
            {intent === 'sending' ? (
              <InlineSpinner size="sm" />
            ) : (
              <AppIcon icon={sendIcon} size={14} />
            )}
            {/* Dar panelde etiket ikona iner; `aria-label` erişilebilir adı her
                genişlikte korur, gönderim dar PDF panelinde de ulaşılabilir kalır. */}
            <span className="@max-[24rem]:hidden">{sendLabel}</span>
          </Button>
        </WithTooltip>
      )}
    </div>
  )
}

export default memo(DraftDockBar)
