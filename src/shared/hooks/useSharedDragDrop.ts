import { Logger } from '@shared/lib/logger'

import { type DragEvent, useCallback, useMemo, useRef, useState } from 'react'

interface DragDropReturn {
  isDragOver: boolean
  dragHandlers: {
    onDragEnter: (e: DragEvent) => void
    onDragOver: (e: DragEvent) => void
    onDragLeave: (e: DragEvent) => void
    onDrop: (e: DragEvent) => void
  }
}

function hasFileType(e: DragEvent): boolean {
  const types = e.dataTransfer?.types
  return Boolean(types && [...types].includes('Files'))
}

/**
 * Handles external file drag & drop and forwards the first dropped PDF file.
 */
export function useSharedDragDrop(onFileReceived: (file: File) => void): DragDropReturn {
  const [isDragOver, setIsDragOver] = useState(false)
  const dragCounterRef = useRef(0)

  const handleDragEnter = useCallback((e: DragEvent) => {
    if (!hasFileType(e)) return
    e.preventDefault()
    e.stopPropagation()

    dragCounterRef.current++
    setIsDragOver(true)
  }, [])

  const handleDragOver = useCallback((e: DragEvent) => {
    if (!hasFileType(e)) return
    e.preventDefault()
    e.stopPropagation()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
  }, [])

  const handleDragLeave = useCallback((e: DragEvent) => {
    const types = e.dataTransfer?.types
    // A non-file drag can still fire dragleave between file dragenter/leave
    // events. It never incremented the counter, so it must not decrement it.
    if (types && types.length > 0 && ![...types].includes('Files')) return
    e.preventDefault()
    e.stopPropagation()

    // Every dragenter on the container or one of its children incremented the
    // counter, so every dragleave has to decrement it. Skipping the decrement
    // for moves between children leaks increments and leaves isDragOver stuck.
    if (dragCounterRef.current <= 0) return
    dragCounterRef.current--

    if (dragCounterRef.current <= 0) {
      dragCounterRef.current = 0
      setIsDragOver(false)
    }
  }, [])

  const handleDrop = useCallback(
    (e: DragEvent) => {
      if (!hasFileType(e)) return
      e.preventDefault()
      e.stopPropagation()

      dragCounterRef.current = 0
      setIsDragOver(false)

      const files = [...e.dataTransfer.files]
      const pdfFile = files.find((file) => file.name.toLowerCase().endsWith('.pdf'))

      if (!pdfFile) return

      try {
        // The path is resolved at the platform boundary: Electron 32 removed
        // the non-standard `File.path`, and `shared/` may not reach `webUtils`.
        // This hook only selects the file; the consumer decides whether it has
        // a usable path.
        onFileReceived(pdfFile)
      } catch (error) {
        Logger.error('[DragDrop] Error processing drop:', error)
      }
    },
    [onFileReceived]
  )

  const dragHandlers = useMemo(
    () => ({
      onDragEnter: handleDragEnter,
      onDragOver: handleDragOver,
      onDragLeave: handleDragLeave,
      onDrop: handleDrop
    }),
    [handleDragEnter, handleDragOver, handleDragLeave, handleDrop]
  )

  return {
    isDragOver,
    dragHandlers
  }
}
