import {
  Cancel01Icon,
  Delete02Icon,
  Download01Icon,
  GithubIcon as HugeGithubIcon,
  LinkSquare02Icon,
  RefreshIcon as HugeRefreshIcon,
  Tick02Icon
} from '@hugeicons/core-free-icons'

import { AppIcon, TokenHugeIcon } from './AppIcon'
import type { IconProps } from './iconProps'

export const CloseIcon = (props: IconProps) => <TokenHugeIcon icon={Cancel01Icon} {...props} />

export const CheckIcon = (props: IconProps) => <TokenHugeIcon icon={Tick02Icon} {...props} />

export const TrashIcon = (props: IconProps) => <TokenHugeIcon icon={Delete02Icon} {...props} />

export const RefreshIcon = (props: IconProps) => <TokenHugeIcon icon={HugeRefreshIcon} {...props} />

export const DownloadIcon = (props: IconProps) => <TokenHugeIcon icon={Download01Icon} {...props} />

export const GithubIcon = ({ className = 'w-5 h-5', style }: IconProps) => (
  <AppIcon icon={HugeGithubIcon} size={20} className={className} style={style} />
)

export const ExternalLinkIcon = (props: IconProps) => (
  <TokenHugeIcon icon={LinkSquare02Icon} {...props} />
)
