import { app, type BrowserWindow, screen } from 'electron'
import path from 'path'

import { ConfigManager } from '../../core/configManager.js'
import { Logger } from '../../core/logger.js'
import { APP_CONFIG } from '../constants.js'

export interface WindowState {
  width: number
  height: number
  x?: number
  y?: number
  isMaximized: boolean
}

let windowStateManager: ConfigManager<WindowState> | null = null

function getWindowStateManager(): ConfigManager<WindowState> {
  if (!windowStateManager) {
    const filePath = path.join(app.getPath('userData'), 'window-state.json')
    windowStateManager = new ConfigManager<WindowState>(filePath)
  }
  return windowStateManager
}

function toFiniteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function toOptionalFiniteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

export function clampWindowStateToDisplay(windowState: WindowState) {
  // Electron's display APIs require integer rectangles; persisted values can
  // be fractional (e.g. from DPI scaling) and cause a type error if passed raw.
  windowState.width = Math.max(1, Math.round(windowState.width))
  windowState.height = Math.max(1, Math.round(windowState.height))
  if (windowState.x === undefined || windowState.y === undefined) return
  windowState.x = Math.round(windowState.x)
  windowState.y = Math.round(windowState.y)

  const { workArea } = screen.getDisplayMatching({
    x: windowState.x,
    y: windowState.y,
    width: windowState.width,
    height: windowState.height
  })

  if (windowState.width > workArea.width) windowState.width = workArea.width
  if (windowState.height > workArea.height) windowState.height = workArea.height

  if (windowState.x + windowState.width > workArea.x + workArea.width) {
    windowState.x = workArea.x + workArea.width - windowState.width
  }
  if (windowState.x < workArea.x) {
    windowState.x = workArea.x
  }

  if (windowState.y + windowState.height > workArea.y + workArea.height) {
    windowState.y = workArea.y + workArea.height - windowState.height
  }
  if (windowState.y < workArea.y) {
    windowState.y = workArea.y
  }
}

function getDefaultWindowState(): WindowState {
  return {
    width: APP_CONFIG.WINDOW.DEFAULT_WIDTH,
    height: APP_CONFIG.WINDOW.DEFAULT_HEIGHT,
    isMaximized: false
  }
}

export async function loadWindowState(): Promise<WindowState> {
  const manager = getWindowStateManager()
  const stored = await manager.read()
  const defaults = getDefaultWindowState()
  const merged = { ...defaults, ...stored }
  const width = toFiniteNumber(merged.width, defaults.width)
  const height = toFiniteNumber(merged.height, defaults.height)
  const x = toOptionalFiniteNumber(merged.x)
  const y = toOptionalFiniteNumber(merged.y)

  return {
    width: Math.max(APP_CONFIG.WINDOW.MIN_WIDTH, Math.round(width)),
    height: Math.max(APP_CONFIG.WINDOW.MIN_HEIGHT, Math.round(height)),
    x: x === undefined ? undefined : Math.round(x),
    y: y === undefined ? undefined : Math.round(y),
    isMaximized: typeof merged.isMaximized === 'boolean' ? merged.isMaximized : defaults.isMaximized
  }
}

export async function saveWindowState(window: BrowserWindow | null) {
  try {
    if (!window || window.isDestroyed()) return
    // A minimized window reports OS icon coordinates on Windows instead of its
    // restored bounds. Keep the last saved state rather than overwriting it
    // with those synthetic values.
    if (typeof window.isMinimized === 'function' && window.isMinimized()) return

    const isMaximized = window.isMaximized()
    const bounds = isMaximized ? window.getNormalBounds() : window.getBounds()

    const manager = getWindowStateManager()
    const hasSaved = await manager.write({
      width: bounds.width,
      height: bounds.height,
      x: bounds.x,
      y: bounds.y,
      isMaximized
    })
    if (!hasSaved) {
      Logger.warn('[WindowState] The window state could not be saved.')
    }
  } catch (error) {
    Logger.warn('[WindowState] Save error:', error)
  }
}
