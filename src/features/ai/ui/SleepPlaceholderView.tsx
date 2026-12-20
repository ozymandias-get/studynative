import { BlurFade } from '@app/components/ui/blur-fade'
import { AppIcon, getAiIcon } from '@ui/components/Icons'

import { Moon02Icon } from '@hugeicons/core-free-icons'
import { memo } from 'react'

interface SleepPlaceholderViewProps {
  onWakeUp: () => void
  t: (key: string) => string
  /** Name of the AI platform whose session is asleep. */
  aiName?: string
  /** Registry icon key for that platform. */
  iconKey?: string
}

function SleepPlaceholderViewImpl({ onWakeUp, t, aiName, iconKey }: SleepPlaceholderViewProps) {
  const icon = iconKey ? getAiIcon(iconKey) : null
  return (
    <div className="bg-surface flex flex-1 items-center justify-center overflow-hidden p-6">
      <BlurFade duration={0.35} className="w-full max-w-sm">
        <div className="border-border bg-surface-secondary shadow-overlay motion-normal hover:border-border-secondary hover:bg-surface-tertiary flex flex-col items-center rounded-2xl border px-8 py-7 text-center transition-colors">
          {aiName && (
            <span className="text-sn-11 text-muted mb-4 flex max-w-full items-center gap-1.5">
              <span className="border-border bg-default flex size-5 shrink-0 items-center justify-center rounded-md border">
                {icon || <span className="text-sn-10 font-bold uppercase">{aiName.charAt(0)}</span>}
              </span>
              <span className="min-w-0 truncate">{aiName}</span>
            </span>
          )}
          <span className="border-border bg-default mb-4 flex size-14 items-center justify-center rounded-full border">
            <AppIcon icon={Moon02Icon} size={28} className="text-foreground" />
          </span>
          <h3 className="text-sn-16 text-foreground block font-semibold">
            {t('ai_session.sleep_title')}
          </h3>
          <p className="text-sn-12 text-muted mt-1 block max-w-xs leading-relaxed">
            {t('ai_session.sleep_description')}
          </p>
          <button
            type="button"
            onClick={onWakeUp}
            className="text-sn-12 motion-normal focus-visible:ring-focus border-border bg-default text-foreground hover:bg-default-hover mt-4 inline-flex cursor-pointer items-center rounded-full border px-4 py-1.5 font-semibold transition-colors focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset active:scale-[0.98] motion-reduce:transform-none"
          >
            {t('ai_session.wake_action')}
          </button>
        </div>
      </BlurFade>
    </div>
  )
}

const SleepPlaceholderView = memo(SleepPlaceholderViewImpl)
SleepPlaceholderView.displayName = 'SleepPlaceholderView'

export default SleepPlaceholderView
