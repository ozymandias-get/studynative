import type { QuickPresetKey } from '@features/ai'
import { usePrompts, useQuickAiPresets } from '@features/ai'

import { cn } from '@shared/lib/uiUtils'
import { Tooltip, TooltipContent, TooltipTrigger } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { ListBox, Select } from '@heroui/react'
import { File02Icon, FlashIcon, Tick02Icon } from '@hugeicons/core-free-icons'
import { type CSSProperties, memo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

interface DraftPromptSectionProps {
  /** Seçili hızlı işlemin anahtarı (yoksa `null`). */
  quickActionKey: QuickPresetKey | null
  onQuickActionChange: (key: QuickPresetKey | null) => void
  /** Gönderim sürerken seçimler kilitlidir: snapshot zaten alınmıştır. */
  disabled?: boolean
}

/** Listbox option keys must be non-empty, so "no selection" gets its own sentinel. */
const NONE_VALUE = '__none__'

/**
 * İki seçicinin paylaştığı tek tetikleyici ölçüsü.
 *
 * `SelectTrigger` zaten `w-fit` + `whitespace-nowrap` + `line-clamp-1` ile
 * içeriğe göre boyutlanır; burada `py` sıfırlanarak araç satırındaki 32px
 * yükseklikle hizalanır.
 *
 * `min-w-0` + `shrink` **zorunludur**: intrinsic genişlikleri korunan iki
 * seçici dar PDF panelinde satır genişliğini aşıyor ve
 * `[data-testid="ai-draft-composer"]` içindeki `overflow-hidden` onları
 * kırpıyordu (gerçek Electron'da ölçüldü: 320px dock'ta "Prompt seçilmedi"
 * rozetindeki chevron görünmüyordu). Esneme, metni `line-clamp-1` ile kısaltır.
 */
const TRIGGER_CLASS =
  'h-7 min-h-7 min-w-0 max-w-full shrink items-center gap-1.5 rounded-full border border-border bg-surface-secondary py-0 ps-2.5 pe-7 text-sn-11 font-medium shadow-none transition-colors hover:bg-surface-tertiary'

/** Accent tint both triggers wear while a value is selected. */
const SELECTED_TRIGGER_STYLE: CSSProperties = {
  borderColor: 'color-mix(in oklch, var(--selection-color-source, var(--accent)) 40%, transparent)',
  backgroundColor:
    'color-mix(in oklch, var(--selection-color-source, var(--accent)) 10%, transparent)'
}

/**
 * Kayıtlı prompt için kısa, güvenli bir görüntüleme etiketi.
 *
 * Prompt veri modelinde `name` alanı yok ve bu görev için değiştirilmiyor; bu
 * yüzden ilk anlamlı satırdan türetilmiş, kontrollü uzunlukta bir özet üretilir.
 * Tam metin yalnızca menü içinde okunabilir.
 */
function toPromptLabel(text: string): string {
  const flat = toPromptFullLabel(text)
  return flat.length > 42 ? `${flat.slice(0, 42)}…` : flat
}

function toPromptFullLabel(text: string): string {
  const firstLine = text
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line.length > 0)
  return (firstLine ?? text).replaceAll(/\s+/g, ' ').trim()
}

/**
 * İki seçicinin paylaştığı popover kabuğu. HeroUI listeyi portal'a taşır;
 * `data-draft-portal` dock'un dış-tık korumasına bu yüzeyin composer'a ait
 * olduğunu söyler, `data-escape-owned` da Escape sahipliğini aynı yere verir.
 */
function DraftSelectPopover({
  portal,
  className,
  children
}: {
  portal: 'quick-action' | 'prompt'
  className: string
  children: ReactNode
}) {
  return (
    <Select.Popover
      data-escape-owned=""
      placement="bottom start"
      offset={4}
      data-draft-portal={portal}
      className={className}
    >
      {children}
    </Select.Popover>
  )
}

/** "Seçim yok" satırı; iki seçicide de aynı sentinel anahtarı taşır. */
function NoneOption({ label }: { label: string }) {
  return (
    <ListBox.Item id={NONE_VALUE} textValue={label}>
      <span className="text-sn-12 text-muted">{label}</span>
      <ListBox.ItemIndicator />
    </ListBox.Item>
  )
}

/**
 * Hızlı işlem + kayıtlı prompt seçicileri — composer'ın araç satırı.
 *
 * Bunlar artık paneli boydan boya kaplayan iki form kutusu değil; içeriğe göre
 * kendi genişliğini alan, aynı yükseklikte iki kompakt tetikleyicidir.
 * Uzun metin `truncate` ile kontrollü kısalır, tamamı menüde okunur.
 *
 *  1. **Hızlı işlem** (`useQuickAiPresets`) — bu gönderimin kısa talimatı.
 *     Not alanına yazılmaz; ayrı state'te tutulur ve yalnızca gönderim
 *     sırasında `composeDraftInstruction` ile talimata dönüşür.
 *  2. **Kayıtlı prompt** (`usePrompts`) — kullanıcının şablonu. Seçim buradan
 *     okunur, metni gönderimde **pipeline tarafından bir kez** eklenir.
 *
 * Kullanıcı ikisini birlikte seçebilir; ikisi sessizce birbirini geçersiz
 * kılmaz, ikisi de kompozisyonda ayrı parçalar olarak sırayla birleşir.
 */
function DraftPromptSection({
  quickActionKey,
  onQuickActionChange,
  disabled: isDisabled = false
}: DraftPromptSectionProps) {
  const { t } = useTranslation()
  const { presets } = useQuickAiPresets()
  const { allPrompts, selectedPromptId, selectPrompt, clearSelection } = usePrompts()

  // `usePrompts.selectPrompt` aynı id'yi tekrar seçmekte toggle uygular (seçimi
  // kaldırır). Kontrollü bir select'te bu, "zaten seçili olanı seç" davranışını
  // istemeden seçimi sildi. Bu yüzden seçim kaldırma açıkça `clearSelection`
  // ile yapılır **ve** aynı id yeniden gelirse hiçbir şey yapılmaz — kayıtlı
  // prompt'un yanlışlıkla kaybolması, içeriğin kaybolmasından farksızdır.
  const handlePromptChange = (value: string) => {
    if (value === NONE_VALUE) {
      clearSelection()
      return
    }
    if (value === selectedPromptId) return
    selectPrompt(value)
  }

  const selectedPreset = presets.find((preset) => preset.key === quickActionKey)
  const selectedPrompt = allPrompts.find((prompt) => prompt.id === selectedPromptId)
  const quickActionLabel = selectedPreset
    ? selectedPreset.label
    : t('ai_draft_quick_action_placeholder')
  const promptLabel = selectedPrompt
    ? toPromptLabel(selectedPrompt.text)
    : t('ai_draft_prompt_placeholder')
  const promptTooltipLabel = selectedPrompt ? toPromptFullLabel(selectedPrompt.text) : promptLabel

  return (
    <div className="flex min-w-0 shrink items-center gap-1.5">
      <Select
        selectedKey={quickActionKey ?? NONE_VALUE}
        isDisabled={isDisabled}
        onSelectionChange={(key) =>
          onQuickActionChange(key === NONE_VALUE ? null : (key as QuickPresetKey))
        }
        aria-label={t('ai_draft_quick_action_label')}
      >
        <Tooltip>
          <TooltipTrigger className="min-w-0 shrink">
            <Select.Trigger
              id="ai-draft-quick-action"
              style={quickActionKey ? SELECTED_TRIGGER_STYLE : undefined}
              className={cn(
                TRIGGER_CLASS,
                'max-w-[10.5rem]',
                quickActionKey ? 'text-foreground font-semibold' : 'text-muted'
              )}
            >
              {selectedPreset ? (
                <AppIcon
                  icon={selectedPreset.icon}
                  size={14}
                  style={{ color: 'var(--selection-color-source, var(--accent))' }}
                  className="text-accent shrink-0"
                />
              ) : (
                <AppIcon icon={FlashIcon} size={14} className="shrink-0" />
              )}
              <Select.Value>{quickActionLabel}</Select.Value>
              <Select.Indicator />
            </Select.Trigger>
          </TooltipTrigger>
          <TooltipContent>{quickActionLabel}</TooltipContent>
        </Tooltip>
        <DraftSelectPopover portal="quick-action" className="max-w-[min(18rem,90vw)] min-w-[11rem]">
          <ListBox>
            <NoneOption label={t('ai_draft_quick_action_none')} />
            {presets.map((preset) => (
              <ListBox.Item
                key={preset.key}
                id={preset.key}
                textValue={preset.label}
                className="text-sn-12"
              >
                <span className="flex items-center gap-1.5">
                  <AppIcon icon={preset.icon} size={14} className="text-muted shrink-0" />
                  <span className="truncate">{preset.label}</span>
                  {preset.isCustomized && (
                    <AppIcon icon={Tick02Icon} size={12} className="text-accent shrink-0" />
                  )}
                </span>
                <ListBox.ItemIndicator />
              </ListBox.Item>
            ))}
          </ListBox>
        </DraftSelectPopover>
      </Select>

      <Select
        selectedKey={selectedPromptId ?? NONE_VALUE}
        isDisabled={isDisabled}
        onSelectionChange={(key) => handlePromptChange(String(key))}
        aria-label={t('ai_draft_prompt_label')}
      >
        <Tooltip>
          <TooltipTrigger className="min-w-0 shrink">
            <Select.Trigger
              id="ai-draft-prompt"
              style={selectedPromptId ? SELECTED_TRIGGER_STYLE : undefined}
              className={cn(
                TRIGGER_CLASS,
                'max-w-[16rem]',
                selectedPromptId ? 'text-foreground font-semibold' : 'text-muted'
              )}
            >
              <AppIcon
                icon={File02Icon}
                size={14}
                style={
                  selectedPromptId
                    ? { color: 'var(--selection-color-source, var(--accent))' }
                    : undefined
                }
                className="text-muted shrink-0"
              />
              {/* Tetikleyici yalnızca kısa etiketi taşır; tam prompt tooltip ve menüde okunur. */}
              <Select.Value className="text-sn-11 min-w-0 truncate">{promptLabel}</Select.Value>
              <Select.Indicator />
            </Select.Trigger>
          </TooltipTrigger>
          <TooltipContent>{promptTooltipLabel}</TooltipContent>
        </Tooltip>
        <DraftSelectPopover
          portal="prompt"
          className="max-h-[min(18rem,60vh)] w-[21rem] max-w-[min(24rem,92vw)]"
        >
          <ListBox>
            <NoneOption label={t('ai_draft_no_prompt')} />
            {allPrompts.map((prompt) => (
              <ListBox.Item
                key={prompt.id}
                id={prompt.id}
                textValue={toPromptLabel(prompt.text)}
                className="text-sn-12"
              >
                {/* Menüde kısa etiket + tam metin; dar dropdown'da iki satırlık
                    kırpılmış prompt gösterilmez. */}
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="truncate font-medium">{toPromptLabel(prompt.text)}</span>
                  <span className="text-sn-10 text-muted line-clamp-2 break-words whitespace-normal">
                    {prompt.text}
                  </span>
                </span>
                <ListBox.ItemIndicator />
              </ListBox.Item>
            ))}
          </ListBox>
        </DraftSelectPopover>
      </Select>
    </div>
  )
}

export default memo(DraftPromptSection)
