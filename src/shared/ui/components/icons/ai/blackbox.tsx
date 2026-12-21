import type { BrandIconProps } from '../brandIconProps'
import { BrandImageIcon } from '../BrandImageIcon'
import iconUrl from './assets/blackbox.png'

export default function AiBrandIcon(props: BrandIconProps) {
  return <BrandImageIcon src={iconUrl} {...props} />
}
