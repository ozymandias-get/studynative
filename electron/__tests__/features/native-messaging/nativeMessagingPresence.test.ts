import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  app: { getPath: () => '/mock-user-data' }
}))

import {
  type ExtensionPresenceHost,
  runLivenessTick
} from '../../../features/native-messaging/nativeMessagingPresence.js'

function createHost(overrides: Partial<ExtensionPresenceHost> = {}): ExtensionPresenceHost & {
  broadcastExtensionDisconnected: ReturnType<typeof vi.fn>
  broadcastExtensionConnected: ReturnType<typeof vi.fn>
} {
  return {
    _profiles: new Map(),
    _revokedProfiles: new Map(),
    _nextProfileNumber: 1,
    _autoSelectProfile: false,
    _connectionStatus: 'connecting',
    _waitingSince: 1_000,
    _legacyConnectedAt: 0,
    _extensionLastSeenAt: 0,
    _extensionProtocolVersion: null,
    _paired: false,
    _selectedProfileId: null,
    _selectionVersion: 0,
    broadcastExtensionConnected: vi.fn(),
    broadcastExtensionDisconnected: vi.fn(),
    persistProfiles: vi.fn(async () => undefined),
    runSelectionWrite: async <T>(task: () => Promise<T>): Promise<T> => task(),
    ...overrides
  } as unknown as ExtensionPresenceHost & {
    broadcastExtensionDisconnected: ReturnType<typeof vi.fn>
    broadcastExtensionConnected: ReturnType<typeof vi.fn>
  }
}

describe('nativeMessagingPresence liveness', () => {
  it('notifies the renderer when a profile reconnect grace expires into disconnected', () => {
    const host = createHost({
      _profiles: new Map([
        [
          'profile-a-1234',
          {
            id: 'profile-a-1234',
            profileNumber: 1,
            customName: null,
            connected: false,
            paired: true,
            protocolVersion: null,
            lastSeenAt: 0
          }
        ]
      ]),
      _connectionStatus: 'connecting',
      _waitingSince: 1_000
    })

    runLivenessTick(host, 1_000 + 120_001)

    expect(host._connectionStatus).toBe('disconnected')
    expect(host.broadcastExtensionDisconnected).toHaveBeenCalledTimes(1)
  })

  it('notifies the renderer when the legacy reconnect grace expires into disconnected', () => {
    const host = createHost({
      _profiles: new Map(),
      _connectionStatus: 'connecting',
      _waitingSince: 1_000
    })

    runLivenessTick(host, 1_000 + 120_001)

    expect(host._connectionStatus).toBe('disconnected')
    expect(host.broadcastExtensionDisconnected).toHaveBeenCalledTimes(1)
  })
})
