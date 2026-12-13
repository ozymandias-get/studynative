import { GithubIcon as HugeGithubIcon } from '@hugeicons/core-free-icons'

import { AppIcon } from './AppIcon'
import type { IconProps } from './iconProps'

export const GithubIcon = ({ className = 'w-5 h-5', style }: IconProps) => (
  <AppIcon icon={HugeGithubIcon} size={20} className={className} style={style} />
)
