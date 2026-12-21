import { STORAGE_KEYS } from '@shared/constants/storageKeys'

import { normalizeConversationUrl } from './conversationUrl'
import { createJsonListStorage } from './jsonListStorage'

export const PINNED_AI_PROJECT_LIMIT = 50

export interface PinnedAiProject {
  /** Stable identity: one pin per AI site + URL pair. */
  id: string
  modelId: string
  /** Name the user chose for the pin. */
  name: string
  /** URL the pin opens. */
  url: string
  /** Epoch milliseconds of the first save. */
  createdAt: number
}

const MAX_NAME_LENGTH = 80
const MAX_VALID_TIMESTAMP = 8_640_000_000_000_000

/** Storage is user-writable; reject dates no formatter/sort can represent. */
export function isValidPinnedCreatedAt(value: number): boolean {
  return Number.isFinite(value) && value >= 0 && value <= MAX_VALID_TIMESTAMP
}

function normalizeName(rawName: string): string | null {
  const name = rawName.replaceAll(/\s+/g, ' ').trim()
  if (!name) return null
  const codePoints = [...name]
  return codePoints.length > MAX_NAME_LENGTH
    ? `${codePoints.slice(0, MAX_NAME_LENGTH - 1).join('')}…`
    : name
}

function createPinnedProjectId(modelId: string, url: string): string {
  // Encode modelId so a crafted id cannot contain the `::` separator and shadow
  // another model's pin for the same URL.
  return `${encodeURIComponent(modelId)}::${url}`
}

export function createPinnedAiProject(
  modelId: string,
  rawName: string,
  rawUrl: string,
  createdAt: number = Date.now()
): PinnedAiProject | null {
  if (typeof modelId !== 'string' || !modelId) return null
  const name = normalizeName(rawName)
  const url = normalizeConversationUrl(rawUrl)
  if (!name || !url) return null
  const safeCreatedAt = isValidPinnedCreatedAt(createdAt) ? createdAt : Date.now()
  return {
    id: createPinnedProjectId(modelId, url),
    modelId,
    name,
    url,
    createdAt: safeCreatedAt
  }
}

export function sanitizePinnedAiProjects(value: unknown): PinnedAiProject[] {
  if (!Array.isArray(value)) return []

  const byId = new Map<string, PinnedAiProject>()
  for (const candidate of value) {
    if (!candidate || typeof candidate !== 'object') continue
    const row = candidate as Partial<PinnedAiProject>
    if (typeof row.modelId !== 'string' || typeof row.name !== 'string') continue
    if (typeof row.url !== 'string') continue
    const createdAt =
      typeof row.createdAt === 'number' && isValidPinnedCreatedAt(row.createdAt)
        ? row.createdAt
        : Date.now()
    const project = createPinnedAiProject(row.modelId, row.name, row.url, createdAt)
    if (!project) continue
    const existing = byId.get(project.id)
    if (!existing || existing.createdAt < project.createdAt) {
      byId.set(project.id, project)
    }
  }

  return [...byId.values()]
    .sort((left, right) => right.createdAt - left.createdAt)
    .slice(0, PINNED_AI_PROJECT_LIMIT)
}

const pinnedProjectsStorage = createJsonListStorage<PinnedAiProject>({
  key: STORAGE_KEYS.PINNED_AI_PROJECTS,
  parseFailureMessage: '[PinnedProjects] Failed to parse saved pinned AI projects:',
  writeFailureMessage: '[PinnedProjects] Failed to save pinned AI projects:',
  writeFailureToastKey: 'toast_pinned_projects_save_failed',
  toastFailureLogMessage: '[PinnedProjects] Could not show the save failure toast:',
  sanitize: sanitizePinnedAiProjects
})

export function readPinnedAiProjects(): PinnedAiProject[] {
  return pinnedProjectsStorage.read()
}

function writePinnedAiProjects(projects: PinnedAiProject[]): boolean {
  return pinnedProjectsStorage.write(projects)
}

/**
 * Saves a new pin. Re-pinning the same URL updates its name instead of adding a
 * duplicate, while keeping its original position and creation time.
 */
export function savePinnedAiProject(project: PinnedAiProject): boolean {
  const current = readPinnedAiProjects()
  const hasExistingProject = current.some((item) => item.id === project.id)
  const next = hasExistingProject
    ? current.map((item) =>
        item.id === project.id
          ? { ...item, name: project.name, modelId: project.modelId, url: project.url }
          : item
      )
    : [project, ...current].slice(0, PINNED_AI_PROJECT_LIMIT)
  return writePinnedAiProjects(next)
}

export function removePinnedAiProject(id: string): boolean {
  return writePinnedAiProjects(readPinnedAiProjects().filter((project) => project.id !== id))
}

export function restorePinnedAiProject(project: PinnedAiProject): boolean {
  return writePinnedAiProjects(sanitizePinnedAiProjects([project, ...readPinnedAiProjects()]))
}
