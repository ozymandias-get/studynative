import fs from 'fs'
import path from 'path'

import {
  getPendingLogEntries,
  getTotalLogCount,
  redactSensitive
} from '../../src/shared/lib/logger.js'

let diskLogPath: string | null = null
// Absolute count of entries already flushed (see getTotalLogCount). Raw
// buffer indices would shift every time the ring buffer trims itself,
// permanently stalling disk logging once the buffer saturates.
let lastFlushedCount = 0
let flushIntervalTimer: ReturnType<typeof setInterval> | null = null
let cleanupIntervalTimer: ReturnType<typeof setInterval> | null = null
const FLUSH_INTERVAL_MS = 30_000
const CLEANUP_INTERVAL_MS = 3_600_000
const LOG_RETENTION_DAYS = 7
const MAX_LOG_FILE_BYTES = 10 * 1024 * 1024 // 10 MB per daily log file
let lastWriteFailureLogAt = 0

function reportWriteFailure(scope: string, error: unknown): void {
  const now = Date.now()
  if (now - lastWriteFailureLogAt < 60_000) return
  lastWriteFailureLogAt = now
  console.warn(`[DiskLogger] Log ${scope} failed:`, error)
}

export function initLogger(options?: { userDataPath?: string; logToDisk?: boolean }): void {
  if (options?.logToDisk === false) return
  if (!options?.userDataPath) return

  const logDir = path.join(options.userDataPath, 'logs')
  diskLogPath = logDir

  startFlushInterval()
  startCleanupInterval()
}

function startFlushInterval(): void {
  stopFlushInterval()
  flushIntervalTimer = setInterval(() => {
    flushToDisk().catch((error) => {
      console.warn('[DiskLogger] Scheduled log flush failed:', error)
    })
  }, FLUSH_INTERVAL_MS)
  if (
    flushIntervalTimer &&
    typeof flushIntervalTimer === 'object' &&
    'unref' in flushIntervalTimer
  ) {
    flushIntervalTimer.unref()
  }
}

function stopFlushInterval(): void {
  if (flushIntervalTimer) {
    clearInterval(flushIntervalTimer)
    flushIntervalTimer = null
  }
}

function startCleanupInterval(): void {
  stopCleanupInterval()
  cleanupIntervalTimer = setInterval(() => {
    void cleanOldLogs()
  }, CLEANUP_INTERVAL_MS)
  if (
    cleanupIntervalTimer &&
    typeof cleanupIntervalTimer === 'object' &&
    'unref' in cleanupIntervalTimer
  ) {
    cleanupIntervalTimer.unref()
  }
}

function stopCleanupInterval(): void {
  if (cleanupIntervalTimer) {
    clearInterval(cleanupIntervalTimer)
    cleanupIntervalTimer = null
  }
}

export function stopDiskLogger(): void {
  stopFlushInterval()
  stopCleanupInterval()
}

let isFlushPending = false
let inFlightFlush: Promise<void> | null = null

async function flushOnce(): Promise<void> {
  // `lastFlushedCount` is an absolute count (see getTotalLogCount), and
  // `getPendingLogEntries` takes the same absolute index. No await sits between
  // the two reads below, so `total` is exactly the point the returned entries
  // end at: anything logged during the write stays pending for the next flush.
  const total = getTotalLogCount()
  const entries = getPendingLogEntries(lastFlushedCount)
  if (entries.length === 0) return

  try {
    const logDir = diskLogPath!
    await fs.promises.mkdir(logDir, { recursive: true })

    const dateStr = new Date().toISOString().slice(0, 10)
    const logFile = path.join(logDir, `studynative-${dateStr}.log`)

    const sanitize =
      typeof redactSensitive === 'function' ? redactSensitive : (text: string) => text
    const lines = entries.map(
      (e) => `[${e.timestamp}] [${e.level.toUpperCase()}] ${sanitize(String(e.message))}`
    )
    const payload = lines.join('\n') + '\n'
    const payloadBytes = Buffer.byteLength(payload, 'utf-8')

    let existingBytes = 0
    try {
      const stat = await fs.promises.stat(logFile)
      existingBytes = typeof stat?.size === 'number' ? stat.size : 0
    } catch {
      // Missing file: this is the first write of the day.
    }

    if (existingBytes + payloadBytes > MAX_LOG_FILE_BYTES) {
      // Rotate atomically: keep the newest bounded tail of the existing day's
      // log plus the new entries, write it to a temporary sibling and rename
      // it over the daily log. Unlike truncating first, a failed write cannot
      // destroy the day's existing log entries.
      let existingBuffer = Buffer.alloc(0)
      try {
        const existingData = await fs.promises.readFile(logFile)
        existingBuffer = Buffer.isBuffer(existingData) ? existingData : Buffer.from(existingData)
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
      const combined = Buffer.concat([existingBuffer, Buffer.from(payload, 'utf-8')])
      let start = Math.max(0, combined.length - MAX_LOG_FILE_BYTES)
      // Do not start in the middle of a UTF-8 code point.
      while (start < combined.length && (combined[start] & 0xc0) === 0x80) {
        start += 1
      }
      const boundedPayload = combined.subarray(start)
      const tempFile = `${logFile}.${process.pid}.${Date.now()}.tmp`
      try {
        await fs.promises.writeFile(tempFile, boundedPayload)
        await fs.promises.rename(tempFile, logFile)
      } catch (error) {
        await fs.promises.unlink(tempFile).catch((cleanupError: NodeJS.ErrnoException) => {
          if (cleanupError.code !== 'ENOENT') {
            console.warn('[DiskLogger] Failed to remove rotated log temp file:', cleanupError)
          }
        })
        throw error
      }
    } else {
      await fs.promises.appendFile(logFile, payload, 'utf-8')
    }

    lastFlushedCount = total
  } catch (error) {
    // Write failure is non-critical; retry with the same window next flush.
    reportWriteFailure('write', error)
  }
}

/**
 * Writes every pending entry and resolves only when the caller's entries are
 * on disk.
 *
 * A call that arrives while a flush is running joins that flush and marks a
 * follow-up pass, so shutdown cannot observe "done" before the entries it
 * asked about were written. The old version returned immediately in that
 * case and left the follow-up on a `setImmediate`, which quit could outrun.
 */
export function flushToDisk(): Promise<void> {
  if (!diskLogPath) return Promise.resolve()
  if (inFlightFlush) {
    isFlushPending = true
    return inFlightFlush
  }

  const run = (async () => {
    try {
      do {
        isFlushPending = false
        await flushOnce()
      } while (isFlushPending)
    } finally {
      inFlightFlush = null
    }
  })()
  inFlightFlush = run
  return run
}

async function cleanOldLogs(): Promise<void> {
  if (!diskLogPath) return
  const logDir = diskLogPath

  try {
    try {
      await fs.promises.access(logDir)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        reportWriteFailure('cleanup', error)
      }
      return
    }

    const now = Date.now()
    const retentionMs = LOG_RETENTION_DAYS * 24 * 60 * 60 * 1000
    const currentLogFile = `studynative-${new Date(now).toISOString().slice(0, 10)}.log`
    const files = await fs.promises.readdir(logDir)

    await Promise.all(
      files.map(async (file) => {
        if (!file.startsWith('studynative-') || !file.endsWith('.log')) return
        if (file === currentLogFile) return
        const filePath = path.join(logDir, file)
        try {
          const stat = await fs.promises.lstat(filePath)
          if (!stat.isFile() || stat.isSymbolicLink()) return
          const age = now - stat.mtimeMs
          // Negative age means the wall clock moved backwards; refusing to
          // treat future-dated logs as expired keeps retention stable.
          if (Number.isFinite(age) && age >= 0 && age > retentionMs) {
            await fs.promises.unlink(filePath)
          }
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
            reportWriteFailure('cleanup', error)
          }
        }
      })
    )
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      reportWriteFailure('cleanup', error)
    }
  }
}
