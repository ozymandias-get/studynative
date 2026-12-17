import { cn } from '@shared/lib/uiUtils'

import { TextArea } from '@heroui/react'
import * as React from 'react'

type HeroTextAreaProps = React.ComponentProps<typeof TextArea>

interface TextareaProps extends Omit<HeroTextAreaProps, 'size'> {
  size?: 'default' | 'sm'
}

/**
 * Multi-line field. Same surface contract as `Input`: HeroUI's field tokens,
 * compact density, and a single focus ring.
 */
const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { className, size = 'default', ...props },
  ref
) {
  return (
    <TextArea
      ref={ref}
      className={cn(
        'min-h-16 w-full resize-none rounded-lg px-2.5 py-2',
        size === 'sm' ? 'text-sn-12' : 'text-sn-14 max-md:text-sn-16',
        className
      )}
      {...props}
    />
  )
})

export { Textarea }
