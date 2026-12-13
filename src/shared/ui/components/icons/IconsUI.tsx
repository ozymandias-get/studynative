import {
  Globe02Icon,
  GridViewIcon,
  HighlighterIcon,
  InformationCircleIcon,
  LanguageCircleIcon,
  Settings02Icon
} from '@hugeicons/core-free-icons'

import { TokenHugeIcon } from './AppIcon'
import type { IconProps } from './iconProps'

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
