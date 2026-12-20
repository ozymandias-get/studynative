import { Button } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { AlertCircleIcon, RefreshIcon } from '@hugeicons/core-free-icons'
import { memo } from 'react'
import { useTranslation } from 'react-i18next'

interface AiErrorViewProps {
  error: string
  onRetry: () => void
  aiName?: string
}

const AiErrorView = memo(({ error, onRetry, aiName }: AiErrorViewProps) => {
  const { t } = useTranslation()

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="animate-surface-in motion-slower bg-surface z-overlay absolute inset-0 flex justify-center overflow-y-auto"
    >
      <div className="my-auto flex max-w-sm flex-col items-center gap-4 p-8 text-center">
        {/* The glyph is a quiet marker, not the message: a calmer 48px disc so
            the eye lands on the title first. */}
        <div className="bg-danger/10 flex h-12 w-12 items-center justify-center rounded-full">
          <AppIcon icon={AlertCircleIcon} size={24} className="text-danger" />
        </div>
        <h3 className="text-sn-16 text-foreground font-semibold">
          {t('ai_error_title', { name: aiName || 'AI' })}
        </h3>
        <p className="text-sn-12 text-muted max-w-full leading-relaxed break-words">{error}</p>
        <Button
          type="button"
          variant="outline"
          className="mt-2 flex items-center gap-2 rounded-full px-6 py-2"
          onClick={onRetry}
        >
          <AppIcon icon={RefreshIcon} size={16} />
          <span>{t('try_again')}</span>
        </Button>
      </div>
    </div>
  )
})

AiErrorView.displayName = 'AiErrorView'
export default AiErrorView
