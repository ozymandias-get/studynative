import { cn } from '@shared/lib/uiUtils'
import { Button, IconButton, WithTooltip } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { Radio } from '@heroui/react'
import {
  ArrowDown02Icon,
  ArrowUp02Icon,
  Delete02Icon,
  DragDropVerticalIcon,
  PinIcon,
  Tick02Icon
} from '@hugeicons/core-free-icons'
import { type DragEvent, memo } from 'react'

interface PromptItemProps {
  prompt: { id: string; text: string }
  isSelected: boolean
  onSelect: (id: string) => void
  onDelete: (id: string) => void
  /** Moves this custom prompt to the top of the list. */
  onPin?: (id: string) => void
  /** Enables pointer drag reordering and shows the grip. */
  draggable?: boolean
  /** Pointer drag handlers owned by the parent list. */
  onDragStart?: () => void
  onDragOver?: (event: DragEvent<HTMLDivElement>) => void
  onDragLeave?: (event: DragEvent<HTMLDivElement>) => void
  onDrop?: (event: DragEvent<HTMLDivElement>) => void
  onDragEnd?: () => void
  isDragging?: boolean
  isDragOver?: boolean
  /** Explicit ordering controls (keyboard + assistive) kept alongside drag. */
  onMoveUp?: () => void
  onMoveDown?: () => void
  canMoveUp?: boolean
  canMoveDown?: boolean
  t: (key: string) => string
}

function PromptItem({
  prompt,
  isSelected,
  onSelect,
  onDelete,
  onPin,
  draggable: isDraggable = false,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
  isDragging = false,
  isDragOver = false,
  onMoveUp,
  onMoveDown,
  canMoveUp = false,
  canMoveDown = false,
  t
}: PromptItemProps) {
  return (
    // The container only carries pointer drag; selection, pin, delete and the
    // Move up/down buttons remain the keyboard and assistive paths.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      draggable={isDraggable}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      aria-roledescription={isDraggable ? 'sortable' : undefined}
      className={cn(
        'group motion-normal ease-standard relative flex w-full items-start rounded-lg border transition-colors',
        isSelected
          ? 'border-accent/35 bg-accent/5'
          : 'border-border/80 bg-surface hover:bg-surface-secondary hover:border-border-secondary',
        isDraggable && 'cursor-grab active:cursor-grabbing',
        isDragging && 'opacity-45',
        isDragOver && 'ring-accent/60 ring-2'
      )}
    >
      {isSelected && (
        <span
          aria-hidden
          className="bg-accent absolute start-0 top-2 bottom-2 w-0.5 rounded-full"
        />
      )}
      <Button
        type="button"
        variant="ghost"
        aria-pressed={isSelected}
        onClick={() => onSelect(prompt.id)}
        className={cn(
          'h-auto w-full min-w-0 items-start justify-start gap-3 rounded-lg px-3 py-2.5 text-left whitespace-normal',
          onMoveUp || onMoveDown ? 'pe-28' : 'pe-16'
        )}
      >
        {isDraggable && (
          <AppIcon
            icon={DragDropVerticalIcon}
            size={16}
            className="text-muted/50 group-hover:text-muted m-0 -ms-1 mt-0.5 shrink-0 cursor-grab active:cursor-grabbing"
          />
        )}

        <Radio.Control
          className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors ${
            isSelected
              ? 'border-accent bg-accent text-accent-foreground'
              : 'border-border/80 bg-surface-secondary'
          }`}
        >
          <Radio.Indicator>
            {isSelected && <AppIcon icon={Tick02Icon} size={12} className="m-0" />}
          </Radio.Indicator>
        </Radio.Control>

        <span className="min-w-0 flex-1">
          <span
            className={`text-sn-13 line-clamp-2 leading-snug ${isSelected ? 'text-foreground font-medium' : 'text-muted'}`}
          >
            {prompt.text}
          </span>
        </span>
      </Button>

      <div className="absolute end-2 top-2 flex items-center gap-1">
        {(onMoveUp || onMoveDown) && (
          <>
            <WithTooltip label={t('move_up')}>
              <IconButton
                type="button"
                size="compact"
                variant="ghost"
                disabled={!canMoveUp}
                onClick={() => onMoveUp?.()}
                className="text-muted hover:text-foreground -mt-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 focus-visible:opacity-100 motion-reduce:opacity-100"
                aria-label={t('move_up')}
              >
                <AppIcon icon={ArrowUp02Icon} size={14} />
              </IconButton>
            </WithTooltip>
            <WithTooltip label={t('move_down')}>
              <IconButton
                type="button"
                size="compact"
                variant="ghost"
                disabled={!canMoveDown}
                onClick={() => onMoveDown?.()}
                className="text-muted hover:text-foreground -mt-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 focus-visible:opacity-100 motion-reduce:opacity-100"
                aria-label={t('move_down')}
              >
                <AppIcon icon={ArrowDown02Icon} size={14} />
              </IconButton>
            </WithTooltip>
          </>
        )}

        {onPin && (
          <WithTooltip label={t('pin_to_top')}>
            <IconButton
              type="button"
              size="compact"
              variant="ghost"
              onClick={() => onPin(prompt.id)}
              className="text-muted hover:text-accent -mt-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 focus-visible:opacity-100 motion-reduce:opacity-100"
              aria-label={t('pin_to_top')}
            >
              <AppIcon icon={PinIcon} size={14} />
            </IconButton>
          </WithTooltip>
        )}

        <WithTooltip label={t('delete')}>
          <IconButton
            type="button"
            size="compact"
            variant="ghost"
            onClick={() => onDelete(prompt.id)}
            className="text-muted hover:bg-danger/10 hover:text-danger -me-1 -mt-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 focus-visible:opacity-100 motion-reduce:opacity-100"
            aria-label={t('delete')}
          >
            <AppIcon icon={Delete02Icon} size={14} />
          </IconButton>
        </WithTooltip>
      </div>
    </div>
  )
}

export default memo(PromptItem)
