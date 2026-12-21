import { vi } from 'vitest'

interface StubResizeObserverInstance {
  callback: ResizeObserverCallback
  targets: Set<Element>
  observe: ReturnType<typeof vi.fn>
  unobserve: ReturnType<typeof vi.fn>
  disconnect: ReturnType<typeof vi.fn>
}

export interface ResizeObserverStub {
  instances: StubResizeObserverInstance[]
  install: () => void
  notify: (entries?: ResizeObserverEntry[]) => void
  observedCount: () => number
  restore: () => void
}

/**
 * Installs a controllable ResizeObserver stand-in for tests that need to drive
 * resize callbacks (unlike the no-op global in setup.ts).
 */
export function stubResizeObserver(): ResizeObserverStub {
  const instances: StubResizeObserverInstance[] = []

  class Observer {
    readonly targets = new Set<Element>()
    observe = vi.fn((target: Element) => {
      this.targets.add(target)
    })
    unobserve = vi.fn((target: Element) => {
      this.targets.delete(target)
    })
    disconnect = vi.fn(() => {
      this.targets.clear()
    })

    constructor(public readonly callback: ResizeObserverCallback) {
      instances.push(this as unknown as StubResizeObserverInstance)
    }
  }

  return {
    instances,
    install() {
      instances.length = 0
      vi.stubGlobal('ResizeObserver', Observer)
    },
    notify(entries: ResizeObserverEntry[] = []) {
      for (const instance of instances) {
        if (instance.disconnect.mock.calls.length > 0) continue
        instance.callback(entries, instance as unknown as ResizeObserver)
      }
    },
    observedCount() {
      return instances.reduce((count, instance) => count + instance.targets.size, 0)
    },
    restore() {
      vi.unstubAllGlobals()
    }
  }
}
