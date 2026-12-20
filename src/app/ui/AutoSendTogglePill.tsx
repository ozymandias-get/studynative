import { Switch } from '@app/components/ui/switch'
import { cn } from '@shared/lib/uiUtils'
import { WithTooltip } from '@shared/ui/components/primitives'

import { memo } from 'react'
import { useTranslation } from 'react-i18next'

interface AutoSendTogglePillProps {
  autoSend: boolean
  onToggleAutoSend?: () => void
  disabled?: boolean
}

/**
 * Standalone auto-send toggle pill rendered in the PDF toolbar so users can
 * switch between direct AI send and prompt-paste staging without opening the
 * draft composer.
 */
function AutoSendTogglePill({
  autoSend: isAutoSend,
  onToggleAutoSend,
  disabled: isDisabled = false
}: AutoSendTogglePillProps) {
  const { t } = useTranslation()
  const stateLabel = isAutoSend ? t('ai_send_auto_on') : t('ai_send_auto_off')
  const tooltipLabel = `${t('ai_send_mode_auto')}: ${stateLabel}`

  return (
    <div
      data-testid="ai-auto-send-pill"
      className="motion-normal border-border bg-surface flex h-7 shrink-0 items-center rounded-md border px-2 transition-colors"
    >
      <label
        className={cn(
          'flex shrink-0 items-center gap-2 select-none',
          isDisabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
        )}
      >
        <WithTooltip label={tooltipLabel}>
          <span className="flex shrink-0 items-center gap-2">
            <Switch
              size="sm"
              checked={!!isAutoSend}
              onCheckedChange={() => onToggleAutoSend?.()}
              disabled={isDisabled}
              aria-label={isAutoSend ? t('auto_send_on') : t('auto_send_off')}
            />
            <span className="text-sn-11 text-muted font-medium @max-[34rem]:hidden">
              {t('ai_send_mode_auto')}
            </span>
            <span
              className={cn(
                'text-sn-10 shrink-0 rounded-full px-1.5 py-0.5 font-semibold transition-colors',
                isAutoSend ? 'bg-accent/15 text-accent' : 'text-muted bg-default/60'
              )}
            >
              {stateLabel}
            </span>
          </span>
        </WithTooltip>
      </label>
    </div>
  )
}

export default memo(AutoSendTogglePill)
