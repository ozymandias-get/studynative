import type { BrandIconProps } from '../brandIconProps'
import { BrandImageIcon } from '../BrandImageIcon'
import iconUrl from './assets/t3chat.png'

export default function AiBrandIcon(props: BrandIconProps) {
  return <BrandImageIcon src={iconUrl} {...props} />
}
