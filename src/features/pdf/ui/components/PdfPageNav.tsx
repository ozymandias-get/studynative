import { Input } from '@app/components/ui/input'
import { cn } from '@shared/lib/uiUtils'
import {
  Button,
  IconButton,
  ToolbarGroup,
  Tooltip,
  TooltipContent,
  TooltipTrigger
} from '@shared/ui/components/primitives'
import { AppIcon } from '@ui/components/Icons'

import {
  ArrowDown01Icon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  ArrowUp01Icon
} from '@hugeicons/core-free-icons'
import { memo, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

/** Page position + navigation the toolbar and the page-nav control share identically. */
export interface PdfPageNavigationProps {
  currentPage: number
  totalPages: number
  onPreviousPage: () => void
  onNextPage: () => void
  onJumpToPage: (page: number) => void
}

interface PdfPageNavProps extends PdfPageNavigationProps {
  /** Stable identity of the open document, used to cancel a pending page edit. */
  documentId?: string | null
}

/** Only digits, so `12abc` is rejected instead of being read as page 12. */
const PAGE_INPUT_PATTERN = /^\d+$/

function PdfPageNav({
  currentPage,
  totalPages,
  documentId,
  onPreviousPage,
  onNextPage,
  onJumpToPage
}: PdfPageNavProps) {
  const { t } = useTranslation()
  const [isEditingPage, setIsEditingPage] = useState(false)
  const [pageInputValue, setPageInputValue] = useState('')
  const [isPageInvalid, setIsPageInvalid] = useState(false)
  const [shouldShowRevertNotice, setShouldShowRevertNotice] = useState(false)
  const [isErrorBelow, setIsErrorBelow] = useState(false)
  const [isRevertNoticeBelow, setIsRevertNoticeBelow] = useState(false)
  const isPageEditActiveRef = useRef(false)
  const pageInputRef = useRef<HTMLInputElement>(null)
  const pageButtonRef = useRef<HTMLButtonElement>(null)
  const pageEditorRef = useRef<HTMLSpanElement>(null)
  const pageDisplayRef = useRef<HTMLSpanElement>(null)
  // Escape dismisses the editor and must not drop keyboard focus on <body>.
  const restoreFocusRef = useRef(false)
  const pageErrorId = useId()
  const revertNoticeId = useId()
  const documentIdRef = useRef(documentId)
  const revertNoticeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!isEditingPage) return
    pageInputRef.current?.focus()
    pageInputRef.current?.select()
  }, [isEditingPage])

  // The display button replaces the input after Escape; focus it once it is
  // actually mounted.
  useEffect(() => {
    if (isEditingPage || !restoreFocusRef.current) return
    restoreFocusRef.current = false
    pageButtonRef.current?.focus()
  }, [isEditingPage])

  const clearRevertNotice = useCallback(() => {
    if (revertNoticeTimeoutRef.current) {
      clearTimeout(revertNoticeTimeoutRef.current)
      revertNoticeTimeoutRef.current = null
    }
    setShouldShowRevertNotice(false)
  }, [])

  const announceRevert = useCallback(() => {
    clearRevertNotice()
    setShouldShowRevertNotice(true)
    revertNoticeTimeoutRef.current = setTimeout(() => {
      revertNoticeTimeoutRef.current = null
      setShouldShowRevertNotice(false)
    }, 4000)
  }, [clearRevertNotice])

  useEffect(
    () => () => {
      if (revertNoticeTimeoutRef.current) clearTimeout(revertNoticeTimeoutRef.current)
    },
    []
  )

  useLayoutEffect(() => {
    if (!isPageInvalid) return
    const placeError = () => {
      const rect = pageEditorRef.current?.getBoundingClientRect()
      // Near the top edge there is no room above the toolbar; flip below it.
      setIsErrorBelow(Boolean(rect && rect.top < 96))
    }
    placeError()
    window.addEventListener('resize', placeError)
    return () => window.removeEventListener('resize', placeError)
  }, [isPageInvalid])

  useLayoutEffect(() => {
    if (!shouldShowRevertNotice) return
    const placeNotice = () => {
      const rect = pageDisplayRef.current?.getBoundingClientRect()
      setIsRevertNoticeBelow(Boolean(rect && rect.top < 96))
    }
    placeNotice()
    window.addEventListener('resize', placeNotice)
    return () => window.removeEventListener('resize', placeNotice)
  }, [shouldShowRevertNotice])

  const startPageInput = useCallback(() => {
    clearRevertNotice()
    setPageInputValue(String(currentPage))
    setIsPageInvalid(false)
    isPageEditActiveRef.current = true
    setIsEditingPage(true)
  }, [clearRevertNotice, currentPage])

  const cancelPageInput = useCallback(() => {
    isPageEditActiveRef.current = false
    setIsPageInvalid(false)
    setIsEditingPage(false)
    setPageInputValue('')
  }, [])

  // A different document must never inherit the previous document's open page
  // editor or draft value. `currentPage` is deliberately not a dependency: a
  // page change inside the same document should not close the editor.
  useEffect(() => {
    if (documentIdRef.current === documentId) return
    documentIdRef.current = documentId
    cancelPageInput()
    clearRevertNotice()
  }, [cancelPageInput, clearRevertNotice, documentId])

  const readPageInput = useCallback((): number | null => {
    if (!Number.isFinite(totalPages) || totalPages <= 0) return null
    const trimmed = pageInputValue.trim()
    const page = PAGE_INPUT_PATTERN.test(trimmed) ? Number(trimmed) : Number.NaN
    return !Number.isFinite(page) || page < 1 || page > totalPages ? null : page
  }, [pageInputValue, totalPages])

  // The page the steppers act on: the typed value while it parses, else the
  // live page. Read once per render for the stepper buttons and `stepPage`.
  const stepBasePage = readPageInput() ?? currentPage

  /**
   * ArrowUp/ArrowDown and the tiny stepper buttons move one page without
   * leaving the editor; the typed value stays in the box so a user can keep
   * stepping from where they are.
   */
  const stepPage = useCallback(
    (delta: number) => {
      if (!Number.isFinite(totalPages) || totalPages <= 0) return
      if (!Number.isFinite(stepBasePage) || !Number.isFinite(delta)) return
      const next = Math.min(Math.trunc(totalPages), Math.max(1, stepBasePage + delta))
      if (!Number.isFinite(next)) return
      setIsPageInvalid(false)
      setPageInputValue(String(next))
      onJumpToPage(next)
    },
    [onJumpToPage, stepBasePage, totalPages]
  )

  /** Enter: invalid input stays open with a visible, announced error. */
  const submitPageInput = useCallback(() => {
    if (!isPageEditActiveRef.current) return
    const page = readPageInput()

    if (page === null) {
      setIsPageInvalid(true)
      return
    }

    clearRevertNotice()
    isPageEditActiveRef.current = false
    setIsPageInvalid(false)
    onJumpToPage(page)
    // The input unmounts below; without this flag focus would fall to the body,
    // unlike Escape which already hands it back to the page button.
    restoreFocusRef.current = true
    setIsEditingPage(false)
  }, [clearRevertNotice, onJumpToPage, readPageInput])

  /**
   * Blur: the user moved on. Commit a valid value, but never leave an empty
   * invalid field behind with no focus — revert instead. Enter keeps the field
   * open so the error can be read and corrected; blur closes it, so it shows a
   * short message naming the page that was kept. Both paths now explain the
   * rejection instead of one silently discarding the input.
   */
  const handleBlur = useCallback(() => {
    if (!isPageEditActiveRef.current) return
    const page = readPageInput()
    if (page === null) {
      cancelPageInput()
      announceRevert()
      return
    }
    clearRevertNotice()
    isPageEditActiveRef.current = false
    setIsPageInvalid(false)
    onJumpToPage(page)
    setIsEditingPage(false)
  }, [announceRevert, cancelPageInput, clearRevertNotice, onJumpToPage, readPageInput])

  const totalPageDigits = Math.max(1, String(Math.max(1, totalPages)).length)
  const inputWidth = `calc(${totalPageDigits + 2}ch + 4.25rem)`
  const displayWidth = `calc(${totalPageDigits * 2 + 3}ch + 1.5rem)`
  const previousTooltip =
    currentPage <= 1 ? `${t('prev_page')} — ${t('first_page_reached')}` : t('prev_page')
  const nextTooltip =
    currentPage >= totalPages ? `${t('next_page')} — ${t('last_page_reached')}` : t('next_page')

  return (
    <ToolbarGroup className="border-border/80 bg-surface-secondary/70">
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            tabIndex={currentPage <= 1 ? 0 : undefined}
            className="inline-flex items-center justify-center"
          >
            <IconButton
              variant="ghost"
              size="compact"
              onClick={onPreviousPage}
              disabled={currentPage <= 1}
              className="text-muted hover:bg-surface-tertiary/70 hover:text-foreground"
              aria-label={t('prev_page')}
            >
              <AppIcon icon={ArrowLeft01Icon} size={14} />
            </IconButton>
          </span>
        </TooltipTrigger>
        <TooltipContent>{previousTooltip}</TooltipContent>
      </Tooltip>

      {isEditingPage ? (
        <span ref={pageEditorRef} className="relative inline-flex">
          <Input
            ref={pageInputRef}
            type="text"
            inputMode="numeric"
            size="sm"
            value={pageInputValue}
            onChange={(e) => {
              // Keep the raw text. Filtering it here silently turned a pasted
              // "12abc" into page 12, which is exactly what PAGE_INPUT_PATTERN
              // exists to reject.
              setPageInputValue(e.target.value)
              if (isPageInvalid) setIsPageInvalid(false)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                submitPageInput()
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                stepPage(1)
              } else if (e.key === 'ArrowDown') {
                e.preventDefault()
                stepPage(-1)
              } else if (e.key === 'Escape') {
                restoreFocusRef.current = true
                cancelPageInput()
              }
            }}
            onBlur={handleBlur}
            aria-label={t('page')}
            aria-invalid={isPageInvalid || undefined}
            aria-describedby={isPageInvalid ? pageErrorId : undefined}
            className="text-sn-12 @max-[430px]:text-sn-10 border-border bg-surface h-7 rounded-md py-0.5 pr-14 pl-1.5 text-center font-medium tabular-nums"
            style={{
              width: inputWidth,
              minWidth: '6rem'
            }}
          />
          <span className="absolute top-1/2 right-1 flex -translate-y-1/2 items-center gap-0.5">
            {([-1, 1] as const).map((delta) => (
              <button
                key={delta}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => stepPage(delta)}
                disabled={delta > 0 ? stepBasePage >= totalPages : stepBasePage <= 1}
                aria-label={t(delta > 0 ? 'page_step_up' : 'page_step_down')}
                className="text-muted hover:text-foreground hover:bg-default focus-visible:ring-focus flex size-5 items-center justify-center rounded-md focus-visible:ring-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-30"
              >
                {delta > 0 ? (
                  <AppIcon icon={ArrowUp01Icon} size={10} />
                ) : (
                  <AppIcon icon={ArrowDown01Icon} size={10} />
                )}
              </button>
            ))}
          </span>
          {isPageInvalid && (
            <span
              id={pageErrorId}
              role="alert"
              className={cn(
                'border-danger/30 text-danger text-sn-11 z-dropdown bg-overlay shadow-overlay absolute end-0 w-max max-w-64 rounded-md border px-2 py-1 text-center',
                isErrorBelow ? 'top-full mt-2' : 'bottom-full mb-2'
              )}
            >
              {t('page_input_range', { max: String(totalPages) })}
            </span>
          )}
        </span>
      ) : (
        <span ref={pageDisplayRef} className="relative inline-flex">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                ref={pageButtonRef}
                type="button"
                variant="ghost"
                size="xs"
                onClick={startPageInput}
                aria-label={`${t('go_to_page')}: ${currentPage} / ${totalPages}`}
                aria-describedby={shouldShowRevertNotice ? revertNoticeId : undefined}
                style={{
                  width: displayWidth,
                  minWidth: '6rem'
                }}
                className="text-sn-12 text-foreground @max-[430px]:text-sn-10 hover:bg-surface-tertiary/70 data-[hovered=true]:bg-surface-tertiary/70 h-7 cursor-text rounded-md border-0 bg-transparent px-2 text-center font-medium tabular-nums [--button-bg-hover:transparent] [--button-bg-pressed:transparent] active:scale-100 data-[pressed=true]:scale-100"
              >
                {currentPage} <span className="text-muted/70 mx-0.5">/</span>{' '}
                <span className="text-muted">{totalPages}</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>{t('go_to_page')}</TooltipContent>
          </Tooltip>
          {shouldShowRevertNotice && (
            <span
              id={revertNoticeId}
              role="alert"
              className={cn(
                'border-danger/30 text-danger text-sn-11 z-dropdown bg-overlay shadow-overlay absolute end-0 w-max max-w-64 rounded-md border px-2 py-1 text-center',
                isRevertNoticeBelow ? 'top-full mt-2' : 'bottom-full mb-2'
              )}
            >
              {t('page_input_reverted', {
                page: String(currentPage),
                max: String(totalPages)
              })}
            </span>
          )}
        </span>
      )}

      <Tooltip>
        <TooltipTrigger asChild>
          <span
            tabIndex={currentPage >= totalPages ? 0 : undefined}
            className="inline-flex items-center justify-center"
          >
            <IconButton
              variant="ghost"
              size="compact"
              onClick={onNextPage}
              disabled={currentPage >= totalPages}
              className="text-muted hover:bg-surface-tertiary/70 hover:text-foreground"
              aria-label={t('next_page')}
            >
              <AppIcon icon={ArrowRight01Icon} size={14} />
            </IconButton>
          </span>
        </TooltipTrigger>
        <TooltipContent>{nextTooltip}</TooltipContent>
      </Tooltip>
    </ToolbarGroup>
  )
}

export default memo(PdfPageNav)
