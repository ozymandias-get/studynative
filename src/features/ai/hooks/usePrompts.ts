import { type Prompt } from '@shared/constants/prompts'
import { STORAGE_KEYS } from '@shared/constants/storageKeys'
import { useLocalStorage, useLocalStorageString } from '@shared/hooks/useLocalStorage'

import { useCallback, useEffect, useMemo } from 'react'

let promptIdCounter = 0

function createCustomPromptId(): string {
  const randomPart =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `${Date.now().toString(36)}-${(promptIdCounter += 1).toString(36)}`
  return `custom_${randomPart}`
}

function normalizeCustomPrompts(raw: unknown): Prompt[] {
  if (!Array.isArray(raw)) return []
  return raw.filter((candidate): candidate is Prompt => {
    if (candidate === null || typeof candidate !== 'object') return false
    const prompt = candidate as { id?: unknown; text?: unknown }
    return typeof prompt.id === 'string' && typeof prompt.text === 'string'
  })
}

interface UsePromptsReturn {
  allPrompts: Prompt[]
  activePromptText: string | null
  selectedPromptId: string | null
  addPrompt: (text: string) => Prompt | null
  deletePrompt: (id: string) => void
  selectPrompt: (id: string) => void
  clearSelection: () => void
  /** Reorders custom prompts to match the given id order (drag or Move buttons). */
  reorderPrompts: (orderedIds: string[]) => void
  /** Moves one custom prompt to the front of the list. */
  pinPrompt: (id: string) => void
}

/**
 * Hook for managing prompts system
 * Centralizes logic for fetching, adding, deleting and selecting prompts.
 */
export function usePrompts(): UsePromptsReturn {
  const [customPrompts, setCustomPrompts] = useLocalStorage<Prompt[]>(
    STORAGE_KEYS.CUSTOM_PROMPTS,
    []
  )
  const [selectedPromptId, setSelectedPromptId] = useLocalStorageString(
    STORAGE_KEYS.SELECTED_PROMPT_ID,
    ''
  )

  const allPrompts = useMemo<Prompt[]>(() => normalizeCustomPrompts(customPrompts), [customPrompts])

  const activePromptText = useMemo<string | null>(() => {
    if (!selectedPromptId) return null
    const prompt = allPrompts.find((p) => p.id === selectedPromptId)
    return prompt?.text || null
  }, [selectedPromptId, allPrompts])

  /**
   * A persisted id that no longer resolves to a prompt must not stay attached:
   * the composer would keep showing an instruction the send never uses. Custom
   * prompts are never language-scoped, so a broken selection is simply cleared.
   */
  useEffect(() => {
    if (!selectedPromptId) return
    if (allPrompts.some((prompt) => prompt.id === selectedPromptId)) return
    setSelectedPromptId('')
  }, [allPrompts, selectedPromptId, setSelectedPromptId])

  const addPrompt = useCallback(
    (text: string) => {
      const trimmed = text.trim()
      if (!trimmed) return null
      const newPrompt: Prompt = {
        id: createCustomPromptId(),
        text: trimmed
      }
      setCustomPrompts((prev) => [newPrompt, ...normalizeCustomPrompts(prev)])
      setSelectedPromptId(newPrompt.id)
      return newPrompt
    },
    [setCustomPrompts, setSelectedPromptId]
  )

  const deletePrompt = useCallback(
    (id: string) => {
      setCustomPrompts((prev) => normalizeCustomPrompts(prev).filter((p) => p.id !== id))
      if (selectedPromptId === id) {
        setSelectedPromptId('')
      }
    },
    [setCustomPrompts, selectedPromptId, setSelectedPromptId]
  )

  const selectPrompt = useCallback(
    (id: string) => {
      if (selectedPromptId === id) {
        setSelectedPromptId('')
      } else {
        setSelectedPromptId(id)
      }
    },
    [selectedPromptId, setSelectedPromptId]
  )

  const clearSelection = useCallback(() => {
    setSelectedPromptId('')
  }, [setSelectedPromptId])

  const reorderPrompts = useCallback(
    (orderedIds: string[]) => {
      setCustomPrompts((previous) => {
        const previousPrompts = normalizeCustomPrompts(previous)
        const byId = new Map(previousPrompts.map((prompt) => [prompt.id, prompt]))
        const ordered: Prompt[] = []
        const placedIds = new Set<string>()
        for (const id of orderedIds) {
          if (placedIds.has(id)) continue
          const prompt = byId.get(id)
          if (!prompt) continue
          placedIds.add(id)
          ordered.push(prompt)
        }
        const missing = previousPrompts.filter((prompt) => !placedIds.has(prompt.id))
        return [...ordered, ...missing]
      })
    },
    [setCustomPrompts]
  )

  const pinPrompt = useCallback(
    (id: string) => {
      setCustomPrompts((previous) => {
        const previousPrompts = normalizeCustomPrompts(previous)
        const target = previousPrompts.find((prompt) => prompt.id === id)
        if (!target) return previousPrompts
        return [target, ...previousPrompts.filter((prompt) => prompt.id !== id)]
      })
    },
    [setCustomPrompts]
  )

  return {
    allPrompts,
    activePromptText,
    selectedPromptId: selectedPromptId || null,

    addPrompt,
    deletePrompt,
    selectPrompt,
    clearSelection,
    reorderPrompts,
    pinPrompt
  }
}
