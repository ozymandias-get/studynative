import crypto from 'crypto'
import { promises as fs } from 'fs'
import path from 'path'

import { createSerialQueue } from '../../shared/lib/keyedSerialQueue.js'
import { Logger } from './logger.js'

const PROHIBITED_CONFIG_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

export type ConfigLoadStatus = 'ok' | 'empty' | 'corrupt' | 'error'

function cloneConfig<T>(value: T): T {
  try {
    return structuredClone(value)
  } catch {
    return JSON.parse(JSON.stringify(value)) as T
  }
}

/**
 * SECURITY: Parse JSON with prototype pollution protection.
 * Strips __proto__, constructor, and prototype keys during parsing
 * to prevent pollution attacks via malicious config files.
 */
function tryParseConfig<T>(raw: string): { ok: true; value: T } | { ok: false } {
  try {
    const parsed = JSON.parse(raw, (key: string, val: unknown) => {
      if (PROHIBITED_CONFIG_KEYS.has(key)) {
        return undefined
      }
      return val
    })
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { ok: true, value: parsed as T }
    }
    return { ok: false }
  } catch {
    Logger.warn('[ConfigManager] Corrupted JSON, resetting to defaults')
    return { ok: false }
  }
}

/**
 * Generic JSON configuration manager for persistence
 * Uses a single operation queue to prevent race conditions between read and write operations.
 */
export class ConfigManager<T extends object> {
  private filePath: string
  private cache: T | null = null
  private fileEnsured = false
  private lastLoadStatus: ConfigLoadStatus = 'ok'
  /**
   * Single operation queue that serializes all read and write operations.
   * This prevents race conditions where a read and write could interleave.
   */
  private operationQueue = createSerialQueue()

  constructor(filePath: string) {
    this.filePath = filePath
  }

  private async ensureFile(): Promise<void> {
    if (this.fileEnsured) return
    try {
      await fs.access(this.filePath)
      this.fileEnsured = true
      return
    } catch (error) {
      // Only a missing file may be created. A permission or I/O error is not
      // proof that the user has no config: writing `{}` over the file would
      // discard it.
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }

    const dir = path.dirname(this.filePath)
    await fs.mkdir(dir, { recursive: true })

    // `wx` keeps two instances from truncating each other's new file. The
    // loser of that race simply finds a file that already exists.
    try {
      await fs.writeFile(this.filePath, JSON.stringify({}, null, 2), {
        encoding: 'utf8',
        flag: 'wx'
      })
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    }
    this.fileEnsured = true
  }

  /** Last load anomaly observed while reading the config file. */
  public getLastLoadStatus(): ConfigLoadStatus {
    return this.lastLoadStatus
  }

  private async preserveCorruptFile(): Promise<void> {
    try {
      const backupPath = `${this.filePath}.corrupt-${Date.now()}-${crypto.randomUUID()}`
      await fs.copyFile(this.filePath, backupPath)
    } catch (error) {
      Logger.warn('[ConfigManager] Corrupted config file could not be backed up:', error)
    }
  }

  private async readRawConfigUnlocked(): Promise<{ ok: true; value: T } | { ok: false }> {
    const data = await fs.readFile(this.filePath, 'utf8')
    if (!data.trim()) {
      this.lastLoadStatus = 'empty'
      Logger.warn('[ConfigManager] Config file is empty; using defaults:', this.filePath)
      return { ok: false }
    }
    const parsed = tryParseConfig<T>(data)
    if (!parsed.ok) {
      this.lastLoadStatus = 'corrupt'
      await this.preserveCorruptFile()
      return { ok: false }
    }
    this.lastLoadStatus = 'ok'
    return { ok: true, value: parsed.value }
  }

  public async read(shouldForce: boolean = false): Promise<T> {
    return this.operationQueue.run(async () => {
      if (this.cache && !shouldForce) return cloneConfig(this.cache)
      if (shouldForce) {
        this.fileEnsured = false
      }
      try {
        await this.ensureFile()
        const loaded = await this.readRawConfigUnlocked()
        if (loaded.ok) {
          this.cache = cloneConfig(loaded.value)
          return cloneConfig(this.cache)
        }
        this.cache = (this.cache || {}) as T
        return cloneConfig(this.cache)
      } catch (error) {
        this.fileEnsured = false
        this.lastLoadStatus = 'error'
        Logger.error(`[ConfigManager] Failed to read ${this.filePath}:`, error)
        return cloneConfig((this.cache || {}) as T)
      }
    })
  }

  /**
   * Writes the file through a unique sibling temp file and renames it into place.
   * Both write paths use it so a partial write can never replace a good file.
   */
  private async persist(config: T): Promise<void> {
    const content = JSON.stringify(config, null, 2)
    const suffix = `${process.pid}.${Date.now()}.${crypto.randomUUID()}`
    const tempPath = `${this.filePath}.${suffix}.tmp`
    try {
      await fs.writeFile(tempPath, content, 'utf8')
      await fs.rename(tempPath, this.filePath)
    } catch (error) {
      await fs.unlink(tempPath).catch((cleanupError) => {
        if ((cleanupError as NodeJS.ErrnoException).code !== 'ENOENT') {
          Logger.warn(
            '[ConfigManager] The temporary config file could not be removed:',
            cleanupError
          )
        }
      })
      throw error
    }
    this.cache = cloneConfig(config)
    this.fileEnsured = true
    this.lastLoadStatus = 'ok'
  }

  public async write(config: T): Promise<boolean> {
    return this.operationQueue.run(async () => {
      try {
        await this.ensureFile()
        await this.persist(config)
        return true
      } catch (error) {
        this.fileEnsured = false
        Logger.error(`[ConfigManager] Failed to write ${this.filePath}:`, error)
        return false
      }
    })
  }

  public async update(updater: (current: T) => T | Promise<T>): Promise<boolean> {
    return this.operationQueue.run(async () => {
      try {
        await this.ensureFile()
        let current: T
        if (this.cache) {
          current = cloneConfig(this.cache)
        } else {
          const loaded = await this.readRawConfigUnlocked()
          current = loaded.ok ? loaded.value : ({} as T)
        }
        await this.persist(await updater(current))
        return true
      } catch (error) {
        this.fileEnsured = false
        if (this.lastLoadStatus === 'ok') this.lastLoadStatus = 'error'
        Logger.error(`[ConfigManager] Failed to update ${this.filePath}:`, error)
        return false
      }
    })
  }

  public async setItem<K extends keyof T>(key: K, val: T[K]): Promise<boolean> {
    if (PROHIBITED_CONFIG_KEYS.has(String(key))) return false
    return this.update((current) => ({
      ...current,
      [key]: val
    }))
  }

  public async deleteItem(key: keyof T): Promise<boolean> {
    if (PROHIBITED_CONFIG_KEYS.has(String(key))) return false
    return this.update((current) => {
      const next = { ...current }
      delete next[key]
      return next
    })
  }
}
