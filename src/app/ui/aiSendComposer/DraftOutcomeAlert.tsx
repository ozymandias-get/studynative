import { cn } from '@shared/lib/uiUtils'
import { AppIcon } from '@ui/components/Icons'

import { Alert02Icon, AlertCircleIcon } from '@hugeicons/core-free-icons'
import { memo, type RefObject } from 'react'

import type { SendFeedback } from './types'

interface DraftOutcomeAlertProps {
  /** Ton: `incomplete` uyarı, öteki (hata) tehlike rengi. */
  feedback: SendFeedback
  /** Gösterilecek sonuç metni (zaten çevrilmiş hata iletisi). */
  message: string
  /** Çağıranın kaydırma-odaklama effect'inin tuttuğu açıklama düğümü. */
  alertRef: RefObject<HTMLDivElement | null>
}

/**
 * Hata/kısmi teslimat açıklaması — kaydırılabilir içerik alanının üstünde,
 * tek `role="alert"` yüzeyi.
 *
 * Görünürlük koşulu (sonuç kapatıldı mı, feedback hata/kısmi mi, ileti var mı)
 * çağıranda kalır; bu bileşen yalnızca o koşulda mount edilir ve aynı DOM'u
 * boyar. Ton seçiminden başka mantığı yoktur.
 */
function DraftOutcomeAlert({ feedback, message, alertRef }: DraftOutcomeAlertProps) {
  const isIncomplete = feedback === 'incomplete'
  return (
    <div
      ref={alertRef}
      role="alert"
      className={cn(
        'mx-3 mb-2 flex items-start gap-2 rounded-xl border px-3 py-2',
        isIncomplete ? 'border-warning/25 bg-warning/10' : 'border-danger/25 bg-danger/10'
      )}
    >
      <AppIcon
        icon={isIncomplete ? Alert02Icon : AlertCircleIcon}
        size={14}
        aria-hidden
        className={cn('mt-0.5 shrink-0', isIncomplete ? 'text-warning' : 'text-danger')}
      />
      <p
        className={cn(
          'text-sn-11 min-w-0 flex-1 leading-snug font-medium break-words',
          isIncomplete ? 'text-warning' : 'text-danger'
        )}
      >
        {message}
      </p>
    </div>
  )
}

export default memo(DraftOutcomeAlert)
