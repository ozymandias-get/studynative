import { BlurFade } from '@app/components/ui/blur-fade'
import { AppIcon } from '@ui/components/Icons'

import { Moon02Icon } from '@hugeicons/core-free-icons'
import { memo } from 'react'

interface SleepPlaceholderViewProps {
  onWakeUp: () => void
  t: (key: string) => string
}

function SleepPlaceholderViewImpl({ onWakeUp, t }: SleepPlaceholderViewProps) {
  return (
    <button
      type="button"
      onClick={onWakeUp}
      aria-label={t('ai_session.wake_action')}
      className="group focus-visible:ring-focus bg-surface flex flex-1 cursor-pointer flex-col items-center justify-center select-none focus-visible:ring-2 focus-visible:outline-none"
    >
      <BlurFade duration={0.35}>
        <span className="border-border bg-surface shadow-overlay flex max-w-sm flex-col items-center rounded-2xl border px-8 py-7 text-center transition-colors">
          <span className="border-border bg-default relative mb-4 flex size-14 items-center justify-center rounded-full border">
            <span
              aria-hidden
              className="bg-default absolute inset-0 rounded-full motion-safe:animate-ping"
            />
            <AppIcon icon={Moon02Icon} size={28} className="text-foreground relative" />
          </span>
          <span className="text-sn-16 text-foreground block font-semibold">
            {t('ai_session.sleep_title')}
          </span>
          <span className="text-sn-12 text-muted mt-1 block max-w-xs leading-relaxed">
            {t('ai_session.sleep_description')}
          </span>
          <span className="text-sn-12 motion-normal border-border bg-default text-foreground group-hover:bg-default-hover mt-4 inline-flex items-center rounded-full border px-4 py-1.5 font-semibold transition-colors">
            {t('ai_session.wake_action')}
          </span>
        </span>
      </BlurFade>
    </button>
  )
}

const SleepPlaceholderView = memo(SleepPlaceholderViewImpl)
SleepPlaceholderView.displayName = 'SleepPlaceholderView'

export default SleepPlaceholderView
