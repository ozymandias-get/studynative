import type { BrandIconProps } from '../brandIconProps'
import { BrandImageIcon } from '../BrandImageIcon'
import iconUrl from './assets/genspark.png'

export default function AiBrandIcon(props: BrandIconProps) {
  return <BrandImageIcon src={iconUrl} {...props} />
}
