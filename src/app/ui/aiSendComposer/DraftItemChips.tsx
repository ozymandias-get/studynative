import { formatSourcePages } from '@app/providers/ai/pdfSource'
import type { AiDraftItem } from '@app/providers/ai/types'
import { cn } from '@shared/lib/uiUtils'
import { Button, IconButton, WithTooltip } from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import { Cancel01Icon, Image02Icon, Loading03Icon, TextFontIcon } from '@hugeicons/core-free-icons'
import { memo, useCallback, useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

interface DraftItemChipsProps {
  items: AiDraftItem[]
  onRemoveItem?: (id: string) => void
  /** Gönderim sürerken kuyruğu değiştirmeyi kapatır (snapshot zaten alınmıştır). */
  disabled?: boolean
}

/** Son öğe silindiğinde odak bu düzenleme yüzeyine döner. */
const NOTE_FIELD_ID = 'ai-draft-note'

/** Chip ve önizlemenin paylaştığı sayfa etiketi: kaynak sayfalar, yoksa tek sayfa. */
function draftItemPageLabel(item: AiDraftItem): string | null {
  if (item.source) return formatSourcePages(item.source)
  if (item.type === 'image' && item.page) return String(item.page)
  return null
}

/**
 * Taslak içerikleri — yatay kaydırılabilen kompakt chip şeridi + isteğe bağlı
 * tek öğe önizlemesi.
 *
 * Varsayılan görünüm değişmedi: tür + sıra + kaynak sayfa. Bir chip'e
 * tıklamak (veya Enter/Space) **yalnızca o öğenin** hafif önizlemesini açar;
 * aynı anda tek önizleme vardır ve varsayılan olarak kapalıdır. Görsel
 * önizlemesi kuyruğun ürettiği `blobUrl`'i tercih eder; blob henüz yoksa
 * bellekteki `dataUrl` doğrudan `src` olarak kullanılır — base64 dönüşümü,
 * yeniden encode veya yeni bir kopya üretilmez.
 */
function DraftItemChips({
  items,
  onRemoveItem,
  disabled: isDisabled = false
}: DraftItemChipsProps) {
  const { t } = useTranslation()
  const [previewId, setPreviewId] = useState<string | null>(null)
  const previewPanelId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const stripRef = useRef<HTMLDivElement>(null)
  const triggersRef = useRef(new Map<string, HTMLButtonElement>())
  const [scrollEdges, setScrollEdges] = useState({ left: false, right: false })
  const previewItem = items.find((item) => item.id === previewId) ?? null

  const focusTrigger = (id: string) => {
    // Öğe kaldırıldığında/kapatıldığında odak kaybolmaz: bir sonraki chip'in
    // gerçek düğmesine döner.
    triggersRef.current.get(id)?.focus()
  }

  const handleTogglePreview = (id: string) => {
    setPreviewId((current) => (current === id ? null : id))
  }

  const handleRemove = (id: string) => {
    if (!onRemoveItem) return
    const index = items.findIndex((item) => item.id === id)
    const nextId = items[index + 1]?.id ?? items[index - 1]?.id ?? null
    if (previewId === id) setPreviewId(null)
    onRemoveItem(id)
    if (nextId) focusTrigger(nextId)
    // Son öğe silindi: odak boşluğa düşmesin, panelin not alanına dönsün.
    else document.getElementById(NOTE_FIELD_ID)?.focus()
  }

  const handleClosePreview = () => {
    const id = previewId
    setPreviewId(null)
    if (id) triggersRef.current.get(id)?.focus()
  }

  const updateScrollHint = useCallback(() => {
    const el = stripRef.current
    if (!el) return
    // Her iki kenar ayrı raporlanır: liste ortasında iki ipucu da görünür,
    // başında yalnızca sağ, sonunda yalnızca sol kalır.
    const next = {
      left: el.scrollLeft > 1,
      right: el.scrollWidth - el.clientWidth - el.scrollLeft > 1
    }
    setScrollEdges((current) =>
      current.left === next.left && current.right === next.right ? current : next
    )
  }, [])

  // Yatay şeritte gizli içerik varsa kenarda hafif bir gradyan gösterilir;
  // kaydırma çubuğu gizli kaldığı için keşfedilebilirlik korunur.
  useEffect(() => {
    updateScrollHint()
    const el = stripRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(updateScrollHint)
    observer.observe(el)
    return () => observer.disconnect()
  }, [items, updateScrollHint])

  // Scrollbar is hidden, so a plain vertical mouse wheel scrolls the chip strip
  // horizontally when there is overflow. Native non-passive listener lets it
  // consume the wheel event instead of also scrolling the draft body.
  useEffect(() => {
    const el = stripRef.current
    if (!el) return
    const handleWheel = (event: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return
      event.preventDefault()
      const isRtl = window.getComputedStyle(el).direction === 'rtl'
      el.scrollLeft += isRtl ? -event.deltaY : event.deltaY
    }
    el.addEventListener('wheel', handleWheel, { passive: false })
    return () => el.removeEventListener('wheel', handleWheel)
  }, [items.length])

  // Önizleme açıkken öğe başka bir işlemle (temizleme, dış kuyruk güncellemesi)
  // kaldırılabilir. `previewId` bayat bırakılırsa "geri al" aynı öğeyi geri
  // getirdiğinde önizleme kendiliğinden açılırdı; kimlik burada bırakılır.
  useEffect(() => {
    if (!previewId) return
    if (items.some((item) => item.id === previewId)) return
    setPreviewId(null)
    // Odak, silinen chip'te kaldıysa boşluğa düşmesin. Kullanıcı başka bir
    // yerdeyse odağı çalma.
    if (document.activeElement === document.body) {
      document.getElementById(NOTE_FIELD_ID)?.focus()
    }
  }, [items, previewId])

  // Escape — odak chip şeridinin içindeyken önizlemeyi kapatır ve odağı
  // açan chip'e geri verir. Odak not alanındaysa tetiklenmez.
  //
  // Capture fazı ve `stopPropagation`: önizleme açıkken Escape **en içteki
  // katmana** aittir. Aksi halde aynı tuş Focus Mode / AI Sender gibi üst
  // katmanların belge dinleyicilerine de ulaşıp iki katmanı birden kapatırdı.
  useEffect(() => {
    if (!previewId) return
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (!rootRef.current?.contains(document.activeElement)) return
      event.preventDefault()
      event.stopPropagation()
      const id = previewId
      setPreviewId(null)
      triggersRef.current.get(id)?.focus()
    }
    document.addEventListener('keydown', handleEscape, true)
    return () => document.removeEventListener('keydown', handleEscape, true)
  }, [previewId])

  if (items.length === 0) {
    return (
      <p
        // Dar panelde tek satıra sığmayan açıklama `truncate` ile kesiliyordu;
        // boş taslakta bu satır tek yönlendirme olduğu için tamamı okunmalı.
        className="text-sn-11 text-muted border-border bg-surface-secondary mx-3 mt-2.5 mb-0.5 rounded-lg border border-dashed px-3 py-1.5 text-center leading-relaxed"
        data-testid="ai-draft-empty"
      >
        {t('ai_draft_empty_hint')}
      </p>
    )
  }

  return (
    <div ref={rootRef}>
      <div className="relative">
        <div
          ref={stripRef}
          data-testid="ai-draft-chip-strip"
          onScroll={updateScrollHint}
          className="scrollbar-hidden overflow-x-auto overflow-y-hidden px-3 pt-2.5 pb-0.5"
        >
          <ul className="flex w-max items-center gap-2" aria-label={t('ai_send_panel_title')}>
            {items.map((item, index) => (
              <DraftItemChip
                key={item.id}
                item={item}
                order={index + 1}
                onRemove={isDisabled ? undefined : handleRemove}
                isPreviewOpen={previewId === item.id}
                previewControlsId={previewPanelId}
                onTogglePreview={() => handleTogglePreview(item.id)}
                registerTrigger={(node) => {
                  if (node) triggersRef.current.set(item.id, node)
                  else triggersRef.current.delete(item.id)
                }}
              />
            ))}
          </ul>
        </div>
        {scrollEdges.left && (
          <span
            aria-hidden
            data-testid="ai-draft-scroll-left"
            className="from-surface pointer-events-none absolute inset-y-0 start-0 w-8 bg-gradient-to-r to-transparent rtl:bg-gradient-to-l"
          />
        )}
        {scrollEdges.right && (
          <span
            aria-hidden
            data-testid="ai-draft-scroll-right"
            className="from-surface pointer-events-none absolute inset-y-0 end-0 w-8 bg-gradient-to-l to-transparent rtl:bg-gradient-to-r"
          />
        )}
      </div>

      {previewItem && (
        <DraftItemPreview id={previewPanelId} item={previewItem} onClose={handleClosePreview} />
      )}
    </div>
  )
}

/** Tek chip: "1 · Metin · 13/59" + önizleme + kaldırma. */
function DraftItemChip({
  item,
  order,
  onRemove,
  isPreviewOpen,
  previewControlsId,
  onTogglePreview,
  registerTrigger
}: {
  item: AiDraftItem
  order: number
  onRemove?: (id: string) => void
  isPreviewOpen: boolean
  previewControlsId: string
  onTogglePreview: () => void
  registerTrigger: (node: HTMLButtonElement | null) => void
}) {
  const { t } = useTranslation()

  const pageLabel = draftItemPageLabel(item)
  const kindLabel = item.type === 'text' ? t('ai_draft_item_text') : t('ai_draft_item_image')
  const docName = item.source?.docName

  // Sıra numarası görsel olarak da okunur; ekran okuyucuya ayrıca "1." diye
  // duyurulur (chip içindeki görsel sıra, metin olarak da tekrarlanmaz).
  const parts = [kindLabel, pageLabel ? t('ai_draft_page_of', { page: pageLabel }) : null]
  const accessibleName = [t('ai_draft_item_position', { index: order }), ...parts]
    .filter(Boolean)
    .join(', ')

  const tooltipLabel = docName ? `${accessibleName} · ${docName}` : accessibleName
  const previewLabel = t(isPreviewOpen ? 'ai_draft_preview_hide' : 'ai_draft_preview_show')
  const removeLabel = `${t('ai_send_remove_item')} — ${accessibleName}`

  return (
    <li
      className={cn(
        'group motion-normal flex h-8 shrink-0 items-center gap-1 rounded-lg border ps-1 pe-0.5 transition-[background-color,border-color]',
        isPreviewOpen
          ? 'border-accent/50 bg-accent/10 text-foreground'
          : 'border-border bg-surface-secondary hover:bg-surface-tertiary'
      )}
      data-testid="ai-draft-item"
    >
      <WithTooltip
        label={tooltipLabel}
        contentClassName="max-w-[min(22rem,80vw)] whitespace-normal break-words"
      >
        <Button
          ref={registerTrigger}
          type="button"
          variant="ghost"
          size="xs"
          onClick={onTogglePreview}
          aria-label={`${previewLabel} — ${accessibleName}`}
          aria-expanded={isPreviewOpen}
          aria-controls={isPreviewOpen ? previewControlsId : undefined}
          className="flex h-full min-w-0 items-center gap-2 rounded-md px-1 text-start"
        >
          <span
            className="text-muted text-sn-10 bg-surface flex size-4 shrink-0 items-center justify-center rounded-md font-semibold tabular-nums"
            aria-hidden
          >
            {order}
          </span>
          <span
            style={{ color: 'var(--accent)' }}
            className="text-accent flex size-3.5 shrink-0 items-center justify-center"
            aria-hidden
          >
            {item.type === 'text' ? (
              <AppIcon icon={TextFontIcon} size={14} />
            ) : (
              <AppIcon icon={Image02Icon} size={14} />
            )}
          </span>
          <span className="text-sn-11 text-foreground shrink-0 font-medium">{kindLabel}</span>
          {pageLabel && (
            <span className="text-muted text-sn-10 shrink-0 font-mono tabular-nums">
              · {pageLabel}
            </span>
          )}
        </Button>
      </WithTooltip>
      {onRemove && (
        <WithTooltip label={removeLabel}>
          <IconButton
            type="button"
            variant="ghost"
            size="compact"
            onClick={() => onRemove(item.id)}
            aria-label={removeLabel}
            className={cn(
              // Görsel kutu 24px kalır (chip yüksekliği büyümez), ancak görünmez
              // `after` alanı dikeyde 32px'e ve sağa doğru genişletir: dokunmatik
              // hedef büyür, yanlışlıkla önizleme açma riski artmaz.
              'text-muted/70 hover:bg-danger/12 hover:text-danger relative size-6 shrink-0 rounded-md p-1 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 after:absolute after:-inset-y-1 after:start-0 after:end-0 after:content-[""] focus-visible:opacity-100 motion-reduce:opacity-100 pointer-coarse:opacity-100'
            )}
          >
            <AppIcon icon={Cancel01Icon} size={12} />
          </IconButton>
        </WithTooltip>
      )}
    </li>
  )
}

/** Açık tek öğenin hafif önizlemesi: metin veya mevcut blob önizlemesi. */
function DraftItemPreview({
  id,
  item,
  onClose
}: {
  id: string
  item: AiDraftItem
  onClose: () => void
}) {
  const { t } = useTranslation()
  const imageSrc = item.type === 'image' ? item.blobUrl || item.dataUrl || null : null
  /**
   * Yükleme durumu **kaynağa bağlı** tutulur. A öğesinden B'ye geçildiğinde
   * aynı bileşen örneği kullanılsa bile B, A'nın `ready` durumunu bir kare
   * bile devralmaz: kaynak eşleşmiyorsa durum yeniden `loading`dir.
   */
  const [imageStatus, setImageStatus] = useState<{
    src: string | null
    status: 'loading' | 'ready' | 'failed'
  }>(() => ({ src: imageSrc, status: imageSrc ? 'loading' : 'failed' }))
  const imageState: 'loading' | 'ready' | 'failed' =
    imageStatus.src !== imageSrc ? (imageSrc ? 'loading' : 'failed') : imageStatus.status

  const pageLabel = draftItemPageLabel(item)
  const docName = item.source?.docName
  const previewCloseLabel = `${t('ai_draft_preview_hide')} — ${
    item.type === 'text' ? t('ai_draft_item_text') : t('ai_draft_item_image')
  }`

  return (
    <div
      id={id}
      data-testid="ai-draft-preview"
      className="border-border bg-surface-secondary/70 mx-3 mt-1 mb-1 flex flex-col gap-2 rounded-xl border p-3"
    >
      <div className="flex min-w-0 items-center gap-2">
        <span className="text-sn-10 text-muted tracking-sn-label shrink-0 font-semibold uppercase">
          {item.type === 'text' ? t('ai_draft_item_text') : t('ai_draft_item_image')}
        </span>
        {pageLabel && (
          <span className="text-sn-10 text-muted shrink-0 font-mono tabular-nums">
            · {pageLabel}
          </span>
        )}
        {docName && (
          <span className="text-sn-10 text-muted ms-auto max-w-[60%] truncate">{docName}</span>
        )}
        <WithTooltip label={previewCloseLabel}>
          <IconButton
            type="button"
            variant="ghost"
            size="compact"
            onClick={onClose}
            aria-label={previewCloseLabel}
            className={cn(
              'text-muted hover:text-foreground size-6 shrink-0 rounded-md p-1',
              docName ? '' : 'ms-auto'
            )}
          >
            <AppIcon icon={Cancel01Icon} size={12} />
          </IconButton>
        </WithTooltip>
      </div>

      {item.type === 'text' ? (
        <p className="custom-scrollbar text-sn-12 text-foreground max-h-[min(8rem,24dvh)] overflow-y-auto overscroll-contain pe-1 leading-relaxed break-words whitespace-pre-wrap">
          {item.text}
        </p>
      ) : (
        <>
          {imageState === 'loading' && (
            <p className="text-sn-11 text-muted flex items-center gap-1.5">
              <AppIcon icon={Loading03Icon} size={14} className="shrink-0 animate-spin" />
              {t('ai_draft_preview_preparing')}
            </p>
          )}
          {imageState === 'failed' && (
            <p className="text-sn-11 text-muted">{t('ai_draft_preview_unavailable')}</p>
          )}
          {imageSrc && (
            <img
              src={imageSrc}
              alt=""
              onLoad={() => setImageStatus({ src: imageSrc, status: 'ready' })}
              onError={() => setImageStatus({ src: imageSrc, status: 'failed' })}
              className={cn(
                'border-border max-h-[min(10rem,28dvh)] w-fit max-w-full rounded-lg border object-contain',
                imageState !== 'ready' && 'hidden'
              )}
            />
          )}
        </>
      )}
    </div>
  )
}

export default memo(DraftItemChips)
