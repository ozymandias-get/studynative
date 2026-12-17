import { BrandImageIcon } from '../BrandImageIcon'
import type { IconProps } from '../iconProps'
import iconUrl from './assets/replika.png'

export default function AiBrandIcon(props: IconProps) {
  return <BrandImageIcon src={iconUrl} {...props} />
}
