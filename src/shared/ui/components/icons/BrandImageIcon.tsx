import type { BrandIconProps } from './brandIconProps'

interface BrandImageIconProps extends BrandIconProps {
  /** Bundled raster asset URL for the brand mark. */
  src: string
}

/**
 * Raster brand mark contract: decorative, non-draggable and sized through the
 * shared icon props. The AI catalogue icons that ship as raster assets only
 * differ in their imported URL, so they all render through this component.
 */
export function BrandImageIcon({ src, className = 'w-5 h-5', style }: BrandImageIconProps) {
  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      draggable={false}
      className={className}
      style={style}
    />
  )
}
