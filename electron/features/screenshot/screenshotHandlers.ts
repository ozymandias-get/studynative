import { BrowserWindow, nativeImage } from 'electron'

import { failure, success } from '../../../shared/lib/typedIpc.js'
import { APP_CONFIG } from '../../app/constants.js'
import { hasTrustedIpcSender } from '../../core/ipcSecurity.js'
import { Logger } from '../../core/logger.js'
import {
  enqueueClipboardWrite,
  writeClipboardImageUnlocked
} from '../../core/systemHandlers/clipboardApi.js'
import { registerIpcHandler } from '../../core/typedIpcMain.js'
import {
  CLIPBOARD_SCOPE_PATTERN,
  type ClipboardSnapshot,
  clipboardStillHoldsAppImage,
  clipboardStillMatches,
  discardClipboardSnapshot,
  hasBorrowCycleWrittenImage,
  isClipboardSnapshotReserved,
  markBorrowCycleWroteImage,
  reserveClipboardSnapshot,
  restoreClipboard,
  type SnapshotReservation
} from './screenshotClipboardLedger.js'

const MAX_CAPTURE_DIMENSION = 16384
const MAX_CAPTURE_AREA = 50 * 1024 * 1024 // ~50MP — prevents OOM via 16384x16384 (268MP) rect
const MAX_DATA_URL_LENGTH = 50 * 1024 * 1024 // 50 MB — prevents memory exhaustion via oversized base64 payloads

/** Minimum interval between successive screen captures (ms). */
const CAPTURE_THROTTLE_MS = 500
/** Maximum concurrent capture operations. */
const MAX_CONCURRENT_CAPTURES = 1

let lastCaptureTime = 0
let activeCaptures = 0
let hasRegisteredScreenshotHandlers = false

export function registerScreenshotHandlers() {
  if (hasRegisteredScreenshotHandlers) return
  hasRegisteredScreenshotHandlers = true
  const { IPC_CHANNELS } = APP_CONFIG

  registerIpcHandler(
    IPC_CHANNELS.CAPTURE_SCREEN,
    async (event, rect?) => {
      try {
        const now = Date.now()
        const elapsedSinceLastCapture = now - lastCaptureTime
        // A backward wall-clock jump must not lock capture out indefinitely;
        // treat a negative elapsed interval as no recent capture and re-stamp.
        const isThrottled =
          lastCaptureTime > 0 &&
          elapsedSinceLastCapture >= 0 &&
          elapsedSinceLastCapture < CAPTURE_THROTTLE_MS
        if (isThrottled || activeCaptures >= MAX_CONCURRENT_CAPTURES) {
          Logger.warn('[Screenshot] Capture rejected: rate-limited')
          return failure('internal_error', 'Capture rejected: rate-limited')
        }

        const win = BrowserWindow.fromWebContents(event.sender)
        if (!win || win.isDestroyed()) return failure('internal_error', 'Window not available')

        if (rect) {
          if (
            typeof rect.x !== 'number' ||
            typeof rect.y !== 'number' ||
            typeof rect.width !== 'number' ||
            typeof rect.height !== 'number' ||
            !Number.isFinite(rect.x) ||
            !Number.isFinite(rect.y) ||
            !Number.isFinite(rect.width) ||
            !Number.isFinite(rect.height) ||
            !Number.isInteger(rect.x) ||
            !Number.isInteger(rect.y) ||
            !Number.isInteger(rect.width) ||
            !Number.isInteger(rect.height) ||
            rect.x < 0 ||
            rect.y < 0 ||
            rect.width <= 0 ||
            rect.height <= 0 ||
            rect.width > MAX_CAPTURE_DIMENSION ||
            rect.height > MAX_CAPTURE_DIMENSION ||
            rect.width * rect.height > MAX_CAPTURE_AREA
          ) {
            Logger.warn('[Screenshot] Capture rejected: invalid or out-of-bounds rect', {
              x: rect.x,
              y: rect.y,
              width: rect.width,
              height: rect.height
            })
            return failure('internal_error', 'Invalid or out-of-bounds rect')
          }
        }

        lastCaptureTime = now
        activeCaptures++
        try {
          const image = await win.webContents.capturePage(rect)
          // `toPNG()` still compresses synchronously (NativeImage has no async
          // encoder), but it avoids the additional base64 pass `toDataURL()`
          // runs in the main process, and keeps that 33% inflation off IPC.
          return success(image.toPNG())
        } finally {
          activeCaptures--
        }
      } catch (error) {
        Logger.error('[Screenshot] Capture failed:', error)
        return failure('internal_error', error instanceof Error ? error.message : String(error))
      }
    },
    hasTrustedIpcSender,
    failure('unauthorized', 'Not authorized')
  )

  registerIpcHandler(
    IPC_CHANNELS.COPY_IMAGE,
    async (_event, dataUrl: string, scope?: string) => {
      // Declared outside the try so the finally below can unwind a snapshot that
      // was taken for a write which never landed.
      let pushedEntry: ClipboardSnapshot | null = null
      let hasWriteSucceeded = false
      const hasValidScope =
        scope === undefined || (typeof scope === 'string' && CLIPBOARD_SCOPE_PATTERN.test(scope))

      try {
        if (!dataUrl?.startsWith('data:image/')) return success(false)
        if (!hasValidScope) {
          Logger.warn('[Clipboard] Copy rejected: invalid scope')
          return success(false)
        }
        if (dataUrl.length > MAX_DATA_URL_LENGTH) {
          Logger.warn('[Clipboard] Copy rejected: data URL exceeds size limit')
          return success(false)
        }

        if (dataUrl.length > 1024 * 1024) {
          Logger.info(
            `[Clipboard] Decoding large image: ${(dataUrl.length / 1024 / 1024).toFixed(1)} MB Base64`
          )
          await new Promise<void>((resolve) => setImmediate(resolve))
        }

        let image = nativeImage.createFromDataURL(dataUrl)

        // Chromium's GURL constructor has a ~2MB limit (kMaxURLChars = 2*1024*1024).
        // High-res screenshots and full-page renders larger than 2MB cause createFromDataURL
        // to return an empty image. Fallback: decode base64 to Buffer and use createFromBuffer.
        if (image.isEmpty() && typeof nativeImage.createFromBuffer === 'function') {
          try {
            const commaIndex = dataUrl.indexOf(',')
            if (commaIndex !== -1) {
              const base64Str = dataUrl.slice(commaIndex + 1)
              const buffer = Buffer.from(base64Str, 'base64')
              if (buffer.length > 0) {
                const bufferImage = nativeImage.createFromBuffer(buffer)
                if (bufferImage && !bufferImage.isEmpty()) {
                  image = bufferImage
                }
              }
            }
          } catch (err) {
            Logger.warn('[Clipboard] Buffer fallback decoding failed:', err)
          }
        }

        if (image.isEmpty()) return success(false)

        if (typeof image.getSize === 'function') {
          const imgSize = image.getSize()
          if (
            !Number.isFinite(imgSize.width) ||
            !Number.isFinite(imgSize.height) ||
            imgSize.width <= 0 ||
            imgSize.height <= 0 ||
            imgSize.width > MAX_CAPTURE_DIMENSION ||
            imgSize.height > MAX_CAPTURE_DIMENSION ||
            imgSize.width * imgSize.height > MAX_CAPTURE_AREA
          ) {
            Logger.warn('[Clipboard] Copy rejected: decoded image exceeds pixel limits', {
              width: imgSize.width,
              height: imgSize.height
            })
            return success(false)
          }
          Logger.info(`[Clipboard] Image ready for clipboard: ${imgSize.width}x${imgSize.height}`)
        }

        // PNG dönüşümü pano sahipliğine bağlı değil; FIFO dışında hazırlanır.
        const png = image.toPNG()
        type ClipboardWriteAttempt = {
          ok: boolean
          reservation: SnapshotReservation
          lastError?: unknown
          ownershipLost?: boolean
        }

        // The reservation and first write attempt share one FIFO slice so no
        // other clipboard operation can land between reading the snapshot and
        // writing the image. Retry backoff sleeps outside the queue; each retry
        // re-enters the queue and re-verifies ownership before touching the OS.
        let writeResult: ClipboardWriteAttempt = await enqueueClipboardWrite(
          async (): Promise<ClipboardWriteAttempt> => {
            const reservation = await reserveClipboardSnapshot(scope)
            if (reservation.pushed && reservation.entry) {
              pushedEntry = reservation.entry
            }
            if (!reservation.entry) return { ok: false, reservation }
            try {
              await writeClipboardImageUnlocked({ mimeType: 'image/png', bytes: png })
              // State, yazımla aynı FIFO diliminde güncellenir; araya giren bir
              // restore eski borrow state'ini göremez.
              markBorrowCycleWroteImage(png)
              return { ok: true, reservation }
            } catch (err) {
              return { ok: false, reservation, lastError: err }
            }
          }
        )

        if (!writeResult.ok && writeResult.reservation.entry) {
          const reservation = writeResult.reservation
          const entry = reservation.entry
          if (entry) {
            for (let attempt = 1; attempt < 3; attempt++) {
              await new Promise<void>((resolve) => setTimeout(resolve, 50 * attempt))
              const retryResult: ClipboardWriteAttempt = await enqueueClipboardWrite(
                async (): Promise<ClipboardWriteAttempt> => {
                  if (!isClipboardSnapshotReserved(entry)) {
                    Logger.warn('[Clipboard] Copy retry stopped: snapshot is no longer reserved')
                    return { ok: false, reservation, ownershipLost: true }
                  }
                  const isStillOwned = hasBorrowCycleWrittenImage()
                    ? await clipboardStillHoldsAppImage()
                    : await clipboardStillMatches(entry)
                  if (!isStillOwned) {
                    Logger.warn('[Clipboard] Copy retry stopped: clipboard ownership changed')
                    return { ok: false, reservation, ownershipLost: true }
                  }
                  try {
                    await writeClipboardImageUnlocked({ mimeType: 'image/png', bytes: png })
                    markBorrowCycleWroteImage(png)
                    return { ok: true, reservation }
                  } catch (err) {
                    return { ok: false, reservation, lastError: err }
                  }
                }
              )
              writeResult = retryResult
              if (writeResult.ok || writeResult.ownershipLost) break
            }
          }
        }

        hasWriteSucceeded = writeResult.ok
        if (!writeResult.ok) {
          if ('lastError' in writeResult && writeResult.lastError) {
            Logger.error('[Clipboard] Copy failed after retries:', writeResult.lastError)
          } else if (!writeResult.reservation.entry) {
            Logger.warn('[Clipboard] Copy rejected: no snapshot available')
          }
          return success(false)
        }

        return success(true)
      } catch (error) {
        Logger.error('[Clipboard] Copy failed:', error)
        return success(false)
      } finally {
        // Başarısız yazımda bu çağrının açtığı snapshot bırakılır; aksi halde
        // hiç geri yüklenmeyecek bir girdi stack'i doldurur. Kapsamlı akışta
        // da yazma hiç olmadıysa pano değişmemiştir; restore çağrılmasa bile
        // snapshot'ın bekletilmesi gerekmez.
        if (pushedEntry && !hasWriteSucceeded) {
          await discardClipboardSnapshot(pushedEntry)
        }
      }
    },
    hasTrustedIpcSender,
    success(false)
  )

  registerIpcHandler(
    IPC_CHANNELS.RESTORE_CLIPBOARD,
    async (_event, scope?: string) => {
      if (
        scope !== undefined &&
        (typeof scope !== 'string' || !CLIPBOARD_SCOPE_PATTERN.test(scope))
      ) {
        Logger.warn('[Clipboard] Restore rejected: invalid scope')
        return success(false)
      }
      return success(await restoreClipboard(scope))
    },
    hasTrustedIpcSender,
    success(false)
  )
}
