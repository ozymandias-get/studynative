import { SettingsSection } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { InformationCircleIcon, Tick02Icon } from '@hugeicons/core-free-icons'
import type { ReactNode } from 'react'

/** Risk/mitigation list heading: caps title plus a hairline rule. */
function NoticeListHeading({ title, titleClassName }: { title: string; titleClassName: string }) {
  return (
    <div className="text-muted flex items-center gap-2">
      <span
        className={`text-sn-10 tracking-sn-label shrink-0 font-semibold uppercase ${titleClassName}`}
      >
        {title}
      </span>
      <span aria-hidden className="bg-border h-px flex-1" />
    </div>
  )
}

/** One notice row: round marker plus the item text. */
function NoticeListItem({ marker, children }: { marker: ReactNode; children: ReactNode }) {
  return (
    <li className="flex items-start gap-2.5">
      {marker}
      <span className="text-sn-12 text-muted leading-relaxed">{children}</span>
    </li>
  )
}

interface SiteSessionRiskNoticeProps {
  t: (key: string) => string
  riskItems: string[]
  mitigationItems: string[]
  /** Render without a Section card when another section already groups it. */
  embedded?: boolean
}

function SiteSessionRiskNotice({
  t,
  riskItems,
  mitigationItems,
  embedded: isEmbedded = false
}: SiteSessionRiskNoticeProps) {
  const content = (
    <>
      <div className="border-border bg-surface-secondary flex flex-col gap-5 rounded-xl border p-4">
        <div className="flex flex-col gap-2.5">
          <NoticeListHeading title={t('ws_risk_list_title')} titleClassName="text-warning" />

          <ol className="flex flex-col gap-2">
            {riskItems.map((item, index) => (
              <NoticeListItem
                key={`risk-${item}`}
                marker={
                  <span
                    aria-hidden
                    className="text-sn-11 bg-warning/15 text-warning flex size-5 shrink-0 items-center justify-center rounded-full font-semibold"
                  >
                    {index + 1}
                  </span>
                }
              >
                {item}
              </NoticeListItem>
            ))}
          </ol>
        </div>

        <div className="flex flex-col gap-2.5">
          <NoticeListHeading title={t('ws_mitigation_title')} titleClassName="text-success" />

          <ul className="flex flex-col gap-2">
            {mitigationItems.map((item) => (
              <NoticeListItem
                key={`mitigation-${item}`}
                marker={
                  <span
                    aria-hidden
                    className="bg-success/15 text-success flex size-5 shrink-0 items-center justify-center rounded-full"
                  >
                    <AppIcon icon={Tick02Icon} className="h-3 w-3" />
                  </span>
                }
              >
                {item}
              </NoticeListItem>
            ))}
          </ul>
        </div>

        <p className="text-sn-12 text-muted leading-relaxed">
          <span className="text-foreground font-semibold">{t('gcli_note')}</span>{' '}
          {t('ws_official_warning')}
        </p>
      </div>
    </>
  )

  if (isEmbedded) return content

  return (
    <SettingsSection
      icon={<AppIcon icon={InformationCircleIcon} className="h-4 w-4" strokeWidth={1.5} />}
      title={t('ws_warning_title')}
      detail={t('ws_warning_intro')}
    >
      {content}
    </SettingsSection>
  )
}

export default SiteSessionRiskNotice
