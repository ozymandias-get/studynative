/**
 * JavaScript mirror of the CSS motion scale in `src/shared/styles/index.css`.
 *
 * WAAPI timing options cannot read `var(--duration-*)` or `var(--ease-*)`, so
 * the few JavaScript-driven presentations keep their numbers here. The values
 * are the CSS tokens, not a second scale: two scales that drift apart make the
 * same interaction feel different depending on which one drove it.
 *
 * This is presentation timing only. Functional waits (focus defers, overlay
 * focus transfer, toast lifetimes) have their own constants and must not be
 * shortened "for animation".
 */
export const DURATION = {
  normal: 0.15
} as const

/** `--ease-standard` in the cubic-bezier form WAAPI accepts. */
export const EASING = {
  standard: 'cubic-bezier(0.2, 0.8, 0.2, 1)'
} as const
