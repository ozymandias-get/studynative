import {
  Cancel01Icon,
  Delete02Icon,
  Download01Icon,
  LinkSquare02Icon,
  Loading03Icon,
  RefreshIcon as HugeRefreshIcon,
  Tick02Icon
} from '@hugeicons/core-free-icons'

import { TokenHugeIcon } from './AppIcon'
import { type IconProps, resolveIconClasses } from './iconProps'

export const CloseIcon = (props: IconProps) => <TokenHugeIcon icon={Cancel01Icon} {...props} />

export const XIcon = (props: IconProps) => <TokenHugeIcon icon={Cancel01Icon} {...props} />

export const CheckIcon = (props: IconProps) => <TokenHugeIcon icon={Tick02Icon} {...props} />

export const TrashIcon = (props: IconProps) => <TokenHugeIcon icon={Delete02Icon} {...props} />

export const RefreshIcon = (props: IconProps) => <TokenHugeIcon icon={HugeRefreshIcon} {...props} />

export const DownloadIcon = (props: IconProps) => <TokenHugeIcon icon={Download01Icon} {...props} />

export const ExternalLinkIcon = (props: IconProps) => (
  <TokenHugeIcon icon={LinkSquare02Icon} {...props} />
)

export const LoaderIcon = ({ size = 'default', className }: IconProps) => (
  <span className={`${resolveIconClasses(size, className)} flex items-center justify-center`}>
    <span className="flex animate-spin items-center justify-center">
      <TokenHugeIcon icon={Loading03Icon} size={size} className="h-full w-full" strokeWidth={2} />
    </span>
  </span>
)
