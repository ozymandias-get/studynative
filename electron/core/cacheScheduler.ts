/**
 * Akıllı Cache Zamanlayıcı (Smart Scheduler)
 *
 * Önbellek temizliğini periyodik ve baskı bazlı tetikler:
 * - Periyodik akıllı kontrol: 5 dk'da bir boyut + baskı analizi
 * - Idle: 5 dk sonra tam temizlik + 30 dk tekrar
 * - Akıllı: %80+ dolulukta otomatik soğuk partition temizliği (throttled)
 * - Soğuk partition'lar (12s TTL) öncelikli eviction
 */
import {
  runIdleCleanup,
  runQuickCheck,
  startIdleDetection,
  stopIdleDetection
} from './cacheCleanup/index.js'
import { measureSmartCacheBreakdown } from './cacheMonitor.js'
import { Logger } from './logger.js'
import { getCachePressure, shouldTriggerAutoClean, SMART_CACHE_CONFIG } from './smartCachePolicy.js'

const IDLE_REPEAT_INTERVAL_MS = 30 * 60 * 1000 // 30 dakika
const SMART_CHECK_INTERVAL_MS = 5 * 60 * 1000 // 5 dakika akıllı baskı kontrolü

// Otomatik temizlik durumu. Always on: the user no longer has a switch, and the
// idle/quick-check paths run regardless, so a partial switch would be a lie.
let lastAutoCleanAt: number | null = null
let isAutoCleaning = false

async function runLockedIdleCleanup(label: string): Promise<boolean> {
  if (isAutoCleaning) return false
  isAutoCleaning = true
  try {
    await runIdleCleanup()
    return true
  } catch (error) {
    Logger.error(`[CacheScheduler] ${label} failed:`, error)
    return false
  } finally {
    isAutoCleaning = false
  }
}

function getAutoCleanConfig() {
  return {
    lastAutoCleanAt,
    cooldownMs: SMART_CACHE_CONFIG.AUTO_CLEAN_COOLDOWN_MS
  }
}

function markAutoCleanExecuted(): void {
  lastAutoCleanAt = Date.now()
}

function isAutoCleanCooldownActive(now: number = Date.now()): boolean {
  if (lastAutoCleanAt === null) return false
  const elapsed = now - lastAutoCleanAt
  return elapsed >= 0 && elapsed < SMART_CACHE_CONFIG.AUTO_CLEAN_COOLDOWN_MS
}

/**
 * Akıllı foreground kontrol: boyut + TTL + baskı seviyesi
 * Baskı yüksekse otomatik temizlik tetikler (throttled)
 */
async function runSmartForegroundCheck(): Promise<void> {
  try {
    const breakdown = await measureSmartCacheBreakdown()
    const pressure = getCachePressure(breakdown.total)

    if (pressure.level !== 'normal') {
      const rec = breakdown.recommendation
      Logger.info(
        `[CacheScheduler] Pressure ${pressure.level} ${pressure.percentage.toFixed(1)}% (${(pressure.usedBytes / 1024 / 1024).toFixed(1)}MB / ${(pressure.limitBytes / 1024 / 1024).toFixed(0)}MB)` +
          (rec && rec.action !== 'none'
            ? ` → recommend ${rec.action} ${rec.targetPartitions.join(',')}`
            : '')
      )
    }

    // Akıllı otomatik temizlik tetikleme
    const autoConfig = getAutoCleanConfig()
    if (
      shouldTriggerAutoClean(pressure, autoConfig) &&
      breakdown.recommendation?.action !== 'none'
    ) {
      if (isAutoCleaning) return
      Logger.info(`[CacheScheduler] Auto-clean triggered (pressure=${pressure.level})`)
      // `shouldTriggerAutoClean` is only true from the warning watermark up,
      // and the policy says 'none' while warning without an over-limit cold
      // partition; only act when the recommendation names a cleanup.
      const didRun = await runLockedIdleCleanup('Auto-clean cleanup')
      if (didRun) markAutoCleanExecuted()
      return
    }

    // Normal akış: toplam boyut zaten yukarıda ölçüldü, aynı ağacı ikinci kez
    // taramadan yalnızca limit kontrolü + gerekiyorsa temizlik yapılır.
    // The quick check can invoke enforceSizeLimits when the hard cap is
    // exceeded, so it must honour the same cooldown as the idle sweep.
    if (isAutoCleanCooldownActive()) return
    const quickResult = await runQuickCheck(breakdown.total)
    if (quickResult && (quickResult.filesDeleted > 0 || quickResult.bytesFreed > 0)) {
      markAutoCleanExecuted()
    }
  } catch (error) {
    Logger.error('[CacheScheduler] Smart foreground check failed:', error)
    // Fallback to legacy quick check under the same cleanup lock, respecting
    // the automatic-cleanup cooldown so a transient measurement failure cannot
    // bypass the throttle.
    if (isAutoCleaning) return
    if (isAutoCleanCooldownActive()) return
    isAutoCleaning = true
    try {
      const fallbackResult = await runQuickCheck()
      if (fallbackResult && (fallbackResult.filesDeleted > 0 || fallbackResult.bytesFreed > 0)) {
        markAutoCleanExecuted()
      }
    } catch (fallbackError) {
      Logger.error('[CacheScheduler] Fallback quick check failed:', fallbackError)
    } finally {
      isAutoCleaning = false
    }
  }
}

let idleRepeatTimer: ReturnType<typeof setInterval> | null = null
let smartTimer: ReturnType<typeof setInterval> | null = null

function clearIdleRepeatTimer(): void {
  if (idleRepeatTimer) {
    clearInterval(idleRepeatTimer)
    idleRepeatTimer = null
  }
}

function clearSmartTimer(): void {
  if (smartTimer) {
    clearInterval(smartTimer)
    smartTimer = null
  }
}

function unrefTimer(timer: ReturnType<typeof setInterval> | null): void {
  if (
    timer &&
    typeof timer === 'object' &&
    timer !== null &&
    'unref' in timer &&
    typeof (timer as unknown as { unref: () => void }).unref === 'function'
  ) {
    ;(timer as unknown as { unref: () => void }).unref()
  }
}

function startIdleRepeatCleanup(): void {
  clearIdleRepeatTimer()
  idleRepeatTimer = setInterval(() => {
    void runLockedIdleCleanup('Idle repeat cleanup')
  }, IDLE_REPEAT_INTERVAL_MS)
  unrefTimer(idleRepeatTimer)
}

function startSmartPressureWatcher(): void {
  clearSmartTimer()
  smartTimer = setInterval(() => {
    void runSmartForegroundCheck()
  }, SMART_CHECK_INTERVAL_MS)
  unrefTimer(smartTimer)
}

export function startCacheScheduler(): void {
  if (smartTimer) return // zaten başlatılmış

  // Periyodik akıllı kontrol (5 dk): boyut + baskı seviyesi + gerekirse
  // otomatik temizlik. Ayrı bir 15 dk foreground timer'ı yok: 15, 5'in katı
  // olduğu için aynı fonksiyon her 15 dakikada zaten çalışıyordu — ikinci
  // timer yalnızca aynı tam ağacı taramayı tekrarlıyordu.
  startSmartPressureWatcher()

  // Idle detection — mevcut yapıyı kullan, tekrar eden cleanup ekle
  try {
    startIdleDetection(
      () => {
        void runLockedIdleCleanup('Idle cleanup')
        // Idle boyunca her 30 dk'da bir tekrar temizlik
        startIdleRepeatCleanup()
      },
      // The user is back: stop the repeat sweep. Leaving it armed meant a full
      // cache cleanup every 30 minutes for the rest of an active session.
      clearIdleRepeatTimer
    )
  } catch (error) {
    stopCacheScheduler()
    throw error
  }

  Logger.info(
    `[CacheScheduler] Started: smart=${SMART_CHECK_INTERVAL_MS / 1000}s, ` +
      `idleRepeat=${IDLE_REPEAT_INTERVAL_MS / 1000}s (autoClean=on)`
  )
}

export function stopCacheScheduler(): void {
  clearSmartTimer()
  clearIdleRepeatTimer()
  stopIdleDetection()

  Logger.info('[CacheScheduler] Stopped')
}
