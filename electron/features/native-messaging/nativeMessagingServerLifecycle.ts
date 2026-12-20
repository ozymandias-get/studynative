import type { RequestListener } from 'http'
import http from 'http'

import type { BridgePortRange } from './nativeMessagingTypes.js'

/**
 * What the bridge server asks the manager that owns it for.
 *
 * The server keeps the listening socket and the liveness timer; every piece of
 * state they touch stays in the manager, so its public behaviour is unchanged.
 */
export interface BridgeServerHost {
  /** The request handler the socket answers with. */
  createBridgeHandler(): RequestListener
  /** The port the next listen attempt uses. */
  getBridgePort(): number
  /** Records the port the bridge is bound to, or the next one it tries. */
  setBridgePort(port: number): void
  /** The last port of the range this bridge may use. */
  getBridgePortRange(): BridgePortRange
  /** The server is bound; the bridge is now waiting for the extension. */
  onBridgeListening(): void
  /** Every port of the range is taken; the bridge cannot start. */
  onBridgePortsExhausted(): void
  /** Binding failed for a reason other than a taken port. */
  onBridgeBindError(): void
  /** One period of the liveness check. */
  onBridgeHealthTick(now: number): void
}

/**
 * The HTTP listener of the native messaging bridge.
 *
 * The socket walks the port range of its own environment, gives up at the last
 * port instead of wandering into the other build's range, and keeps the
 * liveness timer that notices an extension that went away.
 */
export class NativeMessagingBridgeServer {
  private server: http.Server | null = null
  private healthCheckInterval: ReturnType<typeof setInterval> | null = null
  private isStopped = false
  private startPromise: Promise<void> | null = null

  constructor(private readonly host: BridgeServerHost) {}

  start(): Promise<void> {
    if (this.startPromise) return this.startPromise
    this.isStopped = false
    const attempt = this.listenAttempt().finally(() => {
      if (this.startPromise === attempt) this.startPromise = null
    })
    this.startPromise = attempt
    return attempt
  }

  private listenAttempt(): Promise<void> {
    return new Promise<void>((resolve) => {
      if (this.isStopped || this.server?.listening) {
        resolve()
        return
      }

      const server = http.createServer(this.host.createBridgeHandler())
      this.server = server

      server.listen(this.host.getBridgePort(), '127.0.0.1', () => {
        if (this.isStopped) {
          this.disposeFailedServer(server)
          resolve()
          return
        }
        const addr = server.address()
        const port =
          typeof addr === 'object' && addr !== null && typeof addr.port === 'number'
            ? addr.port
            : this.host.getBridgePort()
        this.host.setBridgePort(port)
        this.host.onBridgeListening()
        this.startHealthCheck()
        resolve()
      })

      server.on('error', (error: NodeJS.ErrnoException) => {
        if (this.isStopped) {
          this.disposeFailedServer(server)
          resolve()
          return
        }
        if (error.code === 'EADDRINUSE') {
          // The failed instance is no longer usable: close it and drop its
          // listeners before trying the next port. A callback is passed to
          // close() because a server that never listened would otherwise emit
          // an unhandled `error` event after its listeners were removed.
          this.disposeFailedServer(server)

          if (this.host.getBridgePort() >= this.host.getBridgePortRange().end) {
            this.host.onBridgePortsExhausted()
            resolve()
            return
          }

          if (this.isStopped) {
            resolve()
            return
          }
          this.host.setBridgePort(this.host.getBridgePort() + 1)
          this.listenAttempt().then(resolve)
          return
        }

        this.disposeFailedServer(server)
        this.host.onBridgeBindError()
        resolve()
      })
    })
  }

  /** Closes a server that could not bind and empties the manager's slot. */
  private disposeFailedServer(server: http.Server): void {
    if (this.server === server) this.server = null
    try {
      server.close(() => {
        try {
          server.removeAllListeners()
        } catch {
          // Non-EventEmitter test doubles.
        }
      })
    } catch {
      try {
        server.removeAllListeners()
      } catch {
        // Already disposed.
      }
    }
  }

  stop(): void {
    this.isStopped = true
    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval)
      this.healthCheckInterval = null
    }

    if (this.server) {
      const server = this.server
      this.server = null
      let hasStartedClose = false
      try {
        server.close(() => {
          // Listener cleanup belongs to the close callback so the close/error
          // events stay observable while shutdown is still in flight.
          try {
            server.removeAllListeners()
          } catch {
            // Non-EventEmitter server doubles or already-disposed servers.
          }
        })
        hasStartedClose = true
      } catch {
        // close() on an already-closing server must not break dispose().
      }
      if (!hasStartedClose) {
        // A close() that threw synchronously never reaches the callback; keep
        // a fallback so its listeners cannot leak.
        try {
          server.removeAllListeners()
        } catch {
          // Non-EventEmitter server doubles or already-disposed servers.
        }
      }
    }
  }

  private startHealthCheck(): void {
    if (this.healthCheckInterval) clearInterval(this.healthCheckInterval)

    const interval = setInterval(() => {
      this.host.onBridgeHealthTick(Date.now())
    }, 30000)
    this.healthCheckInterval = interval
    const unref = (interval as { unref?: () => void }).unref
    if (typeof unref === 'function') unref.call(interval)
  }
}
