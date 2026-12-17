import { usePrompts } from '@features/ai'

import { Label } from '@app/components/ui/label'
import { Textarea } from '@app/components/ui/textarea'
import { useGridDragReorder } from '@shared/hooks/useGridDragReorder'
import { Button, SettingsTabIcon, SettingsTabIntro } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { Accordion } from '@heroui/react'
import {
  Add01Icon,
  Cancel01Icon,
  FlashIcon,
  LibraryIcon,
  MagicWand01Icon,
  SparklesIcon,
  Tick02Icon
} from '@hugeicons/core-free-icons'
import {
  type FormEvent,
  memo,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useState
} from 'react'
import { useTranslation } from 'react-i18next'

import PromptItem from './prompts/PromptItem'
import QuickPresetsSection from './prompts/QuickPresetsSection'
import SettingsAccordionHeader from './shared/SettingsAccordionHeader'

interface PromptSectionHeaderProps {
  icon: ReactNode
  title: string
  description: string
  count?: number
  activeLabel?: string
}

/**
 * Shared accordion header for the two prompt sections. It renders the same
 * tile, title, counter and chevron as the AI Home accordion, with the selected
 * prompt kept as a compact status pill.
 */
const PromptSectionHeader = memo(function PromptSectionHeader({
  icon,
  title,
  description,
  count,
  activeLabel
}: PromptSectionHeaderProps) {
  return (
    <SettingsAccordionHeader
      icon={icon}
      title={title}
      detail={description}
      count={count}
      status={
        activeLabel ? (
          <span className="text-sn-10 text-accent border-accent/25 bg-accent/10 inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 font-medium">
            <span aria-hidden className="bg-accent size-1.5 rounded-full" />
            {activeLabel}
          </span>
        ) : undefined
      }
    />
  )
})

const PromptsTab = memo(() => {
  const { t } = useTranslation()
  const {
    allPrompts,
    selectedPromptId,
    addPrompt,
    deletePrompt,
    selectPrompt,
    reorderPrompts,
    pinPrompt
  } = usePrompts()
  const [newPromptText, setNewPromptText] = useState('')
  const [hasEmptyPromptError, setHasEmptyPromptError] = useState(false)
  const [isPromptExpanded, setIsPromptExpanded] = useState(false)
  const promptTextareaId = `prompt-textarea-${useId().replaceAll(/[^a-zA-Z0-9_-]/g, '')}`
  const promptErrorId = `${promptTextareaId}-error`

  const handleAddPrompt = useCallback(
    (e: FormEvent) => {
      e.preventDefault()
      if (!newPromptText.trim()) {
        setHasEmptyPromptError(true)
        return
      }
      setHasEmptyPromptError(false)
      addPrompt(newPromptText)
      setNewPromptText('')
    },
    [newPromptText, addPrompt]
  )

  const customPrompts = allPrompts
  const selectedPrompt = allPrompts.find((prompt) => prompt.id === selectedPromptId)

  useEffect(() => {
    setIsPromptExpanded(false)
  }, [selectedPromptId])

  // Master reordered custom prompts by pointer drag. The arrow buttons remain
  // as the keyboard/assistive path; both end in the same persisted order.
  const {
    draggingId: draggingPromptId,
    dragOverId: dragOverPromptId,
    handleDragStart: handlePromptDragStart,
    handleDragOver: handlePromptDragOver,
    handleDragLeave: handlePromptDragLeave,
    handleDrop: handlePromptDrop,
    handleDragEnd: handlePromptDragEnd
  } = useGridDragReorder(
    customPrompts.map((prompt) => prompt.id),
    reorderPrompts
  )

  /** Keyboard/assistive reorder step; drag ends in the same persisted order. */
  const moveCustomPrompt = useCallback(
    (index: number, direction: 1 | -1) => {
      const ids = customPrompts.map((item) => item.id)
      const target = index + direction
      if (target < 0 || target >= ids.length) return
      ;[ids[index], ids[target]] = [ids[target], ids[index]]
      reorderPrompts(ids)
    },
    [customPrompts, reorderPrompts]
  )

  return (
    <div className="space-y-4 pb-4">
      <SettingsTabIntro
        icon={
          <SettingsTabIcon>
            <AppIcon icon={MagicWand01Icon} size={20} />
          </SettingsTabIcon>
        }
        description={t('prompts_description')}
      />

      {/* HeroUI owns the open/close height, opacity and indicator rotation for
          both prompt sections. `allowsMultipleExpanded` keeps the previous
          behaviour where quick presets and the library can stay open together. */}
      <Accordion allowsMultipleExpanded hideSeparator className="flex flex-col gap-3.5">
        <Accordion.Item
          id="quick-prompts"
          className="border-border/80 bg-surface hover:border-border-secondary rounded-2xl border transition-colors"
        >
          <PromptSectionHeader
            icon={<AppIcon icon={FlashIcon} size={16} />}
            title={t('prompts_quick_title')}
            description={t('prompts_quick_desc')}
          />
          <Accordion.Panel>
            <Accordion.Body className="border-border/40 @container border-t px-4 pt-3 pb-4">
              <QuickPresetsSection />
            </Accordion.Body>
          </Accordion.Panel>
        </Accordion.Item>

        <Accordion.Item
          id="prompt-library"
          className="border-border/80 bg-surface hover:border-border-secondary rounded-2xl border transition-colors"
        >
          <PromptSectionHeader
            icon={<AppIcon icon={LibraryIcon} size={16} />}
            title={t('prompts_title')}
            description={t('prompts_library_desc')}
            count={allPrompts.length}
            activeLabel={selectedPrompt ? t('prompts_selected_badge') : undefined}
          />
          <Accordion.Panel>
            <Accordion.Body className="border-border/40 @container space-y-4 border-t px-4 pt-3 pb-4">
              <p className="text-sn-12 text-muted leading-relaxed">
                {t('prompts_auto_append_desc')}
              </p>

              {selectedPrompt && (
                <div className="border-accent/25 bg-accent/5 flex items-start gap-2.5 rounded-xl border p-3">
                  <span
                    aria-hidden
                    className="bg-accent text-accent-foreground mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full"
                  >
                    <AppIcon icon={Tick02Icon} size={12} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sn-10 text-accent tracking-sn-label font-semibold uppercase">
                      {t('active_prompt')}
                    </div>
                    <p
                      title={selectedPrompt.text}
                      className={`text-sn-12 text-foreground mt-0.5 leading-snug ${
                        isPromptExpanded ? 'break-words whitespace-pre-wrap' : 'line-clamp-2'
                      }`}
                    >
                      {selectedPrompt.text}
                    </p>
                    {selectedPrompt.text.length > 80 && (
                      <button
                        type="button"
                        onClick={() => setIsPromptExpanded((expanded) => !expanded)}
                        aria-expanded={isPromptExpanded}
                        className="text-sn-10 text-accent hover:text-foreground focus-visible:ring-focus mt-1 rounded font-medium underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:outline-none"
                      >
                        {isPromptExpanded ? t('prompts_show_less') : t('prompts_show_more')}
                      </button>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => selectPrompt(selectedPrompt.id)}
                    className="text-muted hover:text-foreground -mt-1 -mr-1 shrink-0 gap-1 px-1.5"
                  >
                    <AppIcon icon={Cancel01Icon} size={12} />
                    <span className="text-sn-11">{t('prompts_clear_selection')}</span>
                  </Button>
                </div>
              )}

              {/* Ekle — tek satır, projeye uygun minimal */}
              <form
                onSubmit={handleAddPrompt}
                className="border-border/80 bg-surface-secondary/40 focus-within:border-border-secondary focus-within:bg-surface-secondary/60 rounded-xl border p-3 transition-colors"
              >
                <div className="mb-1.5 flex items-center gap-1.5 px-1">
                  <AppIcon icon={SparklesIcon} size={12} className="text-accent" />
                  <Label
                    htmlFor={promptTextareaId}
                    className="text-sn-10 text-muted tracking-sn-label font-semibold uppercase"
                  >
                    {t('prompts_new_label')}
                  </Label>
                </div>
                <Textarea
                  id={promptTextareaId}
                  value={newPromptText}
                  onChange={(e) => {
                    const nextValue = e.target.value
                    setNewPromptText(nextValue)
                    if (hasEmptyPromptError && nextValue.trim()) setHasEmptyPromptError(false)
                  }}
                  placeholder={t('prompt_placeholder')}
                  rows={2}
                  aria-invalid={hasEmptyPromptError || undefined}
                  aria-describedby={hasEmptyPromptError ? promptErrorId : undefined}
                  className="custom-scrollbar text-sn-13 min-h-[56px] resize-none border-0 bg-transparent px-1 shadow-none focus-visible:ring-0"
                />
                {hasEmptyPromptError && (
                  <p id={promptErrorId} role="alert" className="text-danger text-sn-11 mt-1.5 px-1">
                    {t('prompt_empty_error')}
                  </p>
                )}
                <div className="border-border/70 mt-1.5 flex justify-end border-t pt-2">
                  <Button
                    type="submit"
                    variant="secondary"
                    size="sm"
                    className="h-8 gap-1.5 rounded-lg px-3.5"
                    disabled={!newPromptText.trim()}
                  >
                    <AppIcon icon={Add01Icon} size={14} />
                    <span className="text-sn-12">{t('add')}</span>
                  </Button>
                </div>
              </form>

              {/* Liste — sade, yoğunluk azaltılmış */}
              <div className="space-y-4">
                {customPrompts.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-muted flex items-center gap-2">
                      <span className="text-sn-10 tracking-sn-label shrink-0 font-semibold uppercase">
                        {t('custom_prompts')}
                      </span>
                      <span className="text-sn-10 border-border bg-default shrink-0 rounded-full border px-1.5 py-0.5 font-medium tabular-nums">
                        {customPrompts.length}
                      </span>
                      <span aria-hidden className="bg-border h-px flex-1" />
                    </div>
                    <div className="space-y-1.5" role="group" aria-label={t('custom_prompts')}>
                      {customPrompts.map((prompt, index) => (
                        <PromptItem
                          key={prompt.id}
                          prompt={prompt}
                          isSelected={selectedPromptId === prompt.id}
                          onSelect={selectPrompt}
                          onDelete={deletePrompt}
                          onPin={pinPrompt}
                          onMoveUp={() => moveCustomPrompt(index, -1)}
                          onMoveDown={() => moveCustomPrompt(index, 1)}
                          canMoveUp={index > 0}
                          canMoveDown={index < customPrompts.length - 1}
                          draggable
                          isDragging={draggingPromptId === prompt.id}
                          isDragOver={dragOverPromptId === prompt.id}
                          onDragStart={() => handlePromptDragStart(prompt.id)}
                          onDragOver={(event) => handlePromptDragOver(event, prompt.id)}
                          onDragLeave={(event) => handlePromptDragLeave(event, prompt.id)}
                          onDrop={handlePromptDrop}
                          onDragEnd={handlePromptDragEnd}
                          t={t}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {allPrompts.length === 0 && (
                  <div className="border-border/70 bg-surface-secondary/25 flex flex-col items-center rounded-2xl border border-dashed px-6 py-8 text-center">
                    <div className="border-accent/20 bg-accent/10 text-accent mb-3 flex size-10 items-center justify-center rounded-xl border">
                      <AppIcon icon={SparklesIcon} size={16} />
                    </div>
                    <p className="text-sn-13 text-foreground font-medium">{t('prompts_empty')}</p>
                    <p className="text-sn-11 text-muted mt-1 max-w-xs leading-relaxed">
                      {t('prompts_empty_desc')}
                    </p>
                  </div>
                )}
              </div>
            </Accordion.Body>
          </Accordion.Panel>
        </Accordion.Item>
      </Accordion>
    </div>
  )
})

PromptsTab.displayName = 'PromptsTab'

export default PromptsTab
