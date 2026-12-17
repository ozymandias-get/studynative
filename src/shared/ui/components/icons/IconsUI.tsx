import {
  Globe02Icon,
  GridViewIcon,
  HighlighterIcon,
  InformationCircleIcon,
  LanguageCircleIcon,
  Settings02Icon
} from '@hugeicons/core-free-icons'
import { memo } from 'react'

import { TokenHugeIcon } from './AppIcon'
import type { IconProps } from './iconProps'

/**
 * Draw the two shipping flags as vectors instead of relying on regional
 * indicator emoji, which Windows renders as bare two-letter country codes.
 * Unknown future languages fall back to an intentional uppercase code tile.
 */
export const LanguageFlag = memo(function LanguageFlag({ code }: { code: string }) {
  const normalized = code.toLowerCase()
  if (normalized === 'tr') {
    return (
      <svg
        viewBox="0 0 32 22"
        aria-hidden
        focusable="false"
        className="h-auto w-full rounded-[2px]"
      >
        <rect width="32" height="22" fill="#E30A17" />
        <circle cx="12.5" cy="11" r="5.3" fill="#FFFFFF" />
        <circle cx="14.1" cy="11" r="4.3" fill="#E30A17" />
        <polygon points="21,8.2 23.66,9.99 22.65,13.1 19.35,13.1 18.34,9.99" fill="#FFFFFF" />
      </svg>
    )
  }
  if (normalized === 'en' || normalized === 'gb') {
    return (
      <svg
        viewBox="0 0 32 22"
        aria-hidden
        focusable="false"
        className="h-auto w-full rounded-[2px]"
      >
        <rect width="32" height="22" fill="#012169" />
        <path d="M0 0L32 22M32 0L0 22" stroke="#FFFFFF" strokeWidth="4" />
        <path d="M0 0L32 22M32 0L0 22" stroke="#C8102E" strokeWidth="2" />
        <path d="M16 0V22M0 11H32" stroke="#FFFFFF" strokeWidth="6" />
        <path d="M16 0V22M0 11H32" stroke="#C8102E" strokeWidth="3" />
      </svg>
    )
  }
  return (
    <span className="text-sn-11 text-muted font-semibold uppercase">{normalized.slice(0, 2)}</span>
  )
})

export const SettingsIcon = (props: IconProps) => <TokenHugeIcon icon={Settings02Icon} {...props} />

export const InfoIcon = (props: IconProps) => (
  <TokenHugeIcon icon={InformationCircleIcon} size="default" variant="subtle" {...props} />
)

export const GridIcon = (props: IconProps) => (
  <TokenHugeIcon icon={GridViewIcon} size="default" variant="subtle" {...props} />
)

export const GlobeIcon = (props: IconProps) => (
  <TokenHugeIcon icon={Globe02Icon} size="default" variant="subtle" {...props} />
)

export const LanguageIcon = (props: IconProps) => (
  <TokenHugeIcon icon={LanguageCircleIcon} size="default" variant="subtle" {...props} />
)

export const SelectionIcon = (props: IconProps) => (
  <TokenHugeIcon icon={HighlighterIcon} size="default" {...props} />
)
