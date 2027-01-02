import { readFileSync } from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'

import { describe, expect, it } from 'vitest'

import {
  SITE_SESSION_COOKIE_DOMAINS,
  getSiteSessionCookieDomains
} from '../../../../shared/constants/siteSessionCookieDomains.js'

const MANIFEST_PATH = path.join(
  process.cwd(),
  'extensions/studynative-session-extension/manifest.json'
)

interface SessionExtensionManifest {
  host_permissions?: string[]
  optional_host_permissions?: string[]
}

/**
 * The domains of every site, site by site.
 *
 * The table is pinned as a whole: a row that gains or loses a domain changes
 * what the extension may read and what the wipe may delete, so the change has
 * to be a deliberate one. A site that is added has to be added here as well.
 */
const EXPECTED_COOKIE_DOMAINS: Record<string, readonly string[]> = {
  chatgpt: ['.chatgpt.com', '.openai.com'],
  claude: ['.claude.ai', '.anthropic.com'],
  google: ['.google.com', '.gemini.google.com', '.aistudio.google.com'],
  deepseek: ['.deepseek.com'],
  qwen: ['.qwenlm.ai', '.qwen.ai'],
  kimi: ['.kimi.com', '.moonshot.cn'],
  m365: ['.microsoft.com', '.microsoftonline.com', '.live.com', '.cloud.microsoft'],
  copilot: ['.microsoft.com', '.microsoftonline.com', '.live.com'],
  grok: ['.grok.com', '.x.com'],
  mistral: ['.mistral.ai'],
  perplexity: ['.perplexity.ai'],
  huggingchat: ['.huggingface.co'],
  manus: ['.manus.im'],
  poe: ['.poe.com'],
  you: ['.you.com'],
  duckai: ['.duck.ai', '.duckduckgo.com'],
  venice: ['.venice.ai'],
  lumo: ['.lumo.proton.me'],
  meta: ['.meta.ai'],
  pi: ['.pi.ai'],
  character: ['.character.ai'],
  replika: ['.replika.com'],
  deepai: ['.deepai.org'],
  andi: ['.andisearch.com'],
  blackbox: ['.blackbox.ai'],
  githubcopilot: ['.github.com'],
  // NotebookLM uses the existing Google target and its shared partition.
  zai: ['.z.ai'],
  minimax: ['.minimax.io', '.minimax.cn'],
  doubao: ['.doubao.com'],
  yuanbao: ['.yuanbao.tencent.com'],
  ernie: ['.wenxin.baidu.com', '.yiyan.baidu.com'],
  spark: ['.xinghuo.xfyun.cn'],
  stepfun: ['.stepfun.com'],
  longcat: ['.longcat.ai', '.longcat.chat'],
  allenai: ['.allenai.org'],
  monica: ['.monica.im'],
  merlin: ['.getmerlin.in'],
  chatsonic: ['.writesonic.com'],
  jasper: ['.jasper.ai'],
  textcortex: ['.textcortex.com'],
  hix: ['.hix.ai'],
  coral: ['.cohere.com'],
  maxai: ['.maxai.co'],
  abacus: ['.abacus.ai'],
  genspark: ['.genspark.ai'],
  felo: ['.felo.ai'],
  scira: ['.scira.ai'],
  t3chat: ['.t3.chat']
}

function readManifest(): SessionExtensionManifest {
  return JSON.parse(readFileSync(MANIFEST_PATH, 'utf-8')) as SessionExtensionManifest
}

function manifestHostPermissions(): string[] {
  return readManifest().host_permissions ?? []
}

function manifestOptionalHostPermissions(): string[] {
  return readManifest().optional_host_permissions ?? []
}

/** A Chrome match pattern host covers the bare host and every subdomain of it. */
function hostIsCovered(host: string, patternHost: string): boolean {
  const bare = patternHost.replace(/^\*\./, '')
  return host === bare || host.endsWith(`.${bare}`)
}

describe('site session cookie domains', () => {
  it('pins the domains of every site', () => {
    expect(SITE_SESSION_COOKIE_DOMAINS).toEqual(EXPECTED_COOKIE_DOMAINS)
  })

  it('never lists the same domain twice in a row', () => {
    // A domain that is listed twice is read twice and removed twice: the
    // extension collects it twice and the table says nothing about it.
    for (const [siteId, domains] of Object.entries(SITE_SESSION_COOKIE_DOMAINS)) {
      expect(new Set(domains).size, `${siteId} lists a domain twice`).toBe(domains.length)
    }
  })

  it('returns the domains of a site', () => {
    expect(getSiteSessionCookieDomains('chatgpt')).toEqual(['.chatgpt.com', '.openai.com'])
    expect(getSiteSessionCookieDomains('m365')).toEqual([
      '.microsoft.com',
      '.microsoftonline.com',
      '.live.com',
      '.cloud.microsoft'
    ])
  })

  it('returns an empty list for an unknown site', () => {
    expect(getSiteSessionCookieDomains('does-not-exist')).toEqual([])
  })

  it('returns an empty list for prototype-chain ids', () => {
    for (const siteId of ['constructor', 'toString', '__proto__', 'valueOf', 'hasOwnProperty']) {
      expect(getSiteSessionCookieDomains(siteId), siteId).toEqual([])
    }
  })

  it('declares or can request a host permission for every cookie domain', () => {
    const patterns = manifestHostPermissions()
    const optional = manifestOptionalHostPermissions()
    for (const [siteId, domains] of Object.entries(SITE_SESSION_COOKIE_DOMAINS)) {
      for (const domain of domains) {
        const host = domain.replace(/^\./, '')
        const covered = patterns.some((pattern) => {
          const url = new URL(pattern)
          return url.protocol === 'https:' && hostIsCovered(host, url.hostname)
        })
        expect(
          covered || optional.includes('https://*/*'),
          `${siteId} -> ${domain} is not requestable`
        ).toBe(true)
      }
    }
  })

  it('declares the wildcard optional host permissions for user-added sites', () => {
    const optional = manifestOptionalHostPermissions()
    expect(optional).toContain('http://*/*')
    expect(optional).toContain('https://*/*')
  })
})

const EXTENSION_DIR = path.join(process.cwd(), 'extensions/studynative-session-extension')

/** Loads the extension's cookie-reading scripts in a sandbox with fake globals. */
function createExtensionContext(globals: Record<string, unknown>): vm.Context {
  const context = vm.createContext({
    console: { log: () => {}, warn: () => {}, error: () => {} },
    errorMessage: (error: unknown) => (error instanceof Error ? error.message : String(error)),
    // cookieSync.js declares applyProfileIdentity itself, so the two helpers it
    // calls have to exist alongside it.
    defaultProfileName: (number: unknown) =>
      typeof number === 'number' && Number.isInteger(number) && number > 0
        ? `Profil ${number}`
        : 'Chrome',
    persistProfileName: async () => {},
    crypto: { randomUUID: () => 'test-request-id' },
    URL,
    TextEncoder,
    setTimeout,
    clearTimeout,
    ...globals
  })
  for (const file of ['lib/hostPatterns.js', 'lib/targetReading.js', 'lib/cookieSync.js']) {
    const scriptPath = path.join(EXTENSION_DIR, file)
    vm.runInContext(readFileSync(scriptPath, 'utf-8'), context, { filename: scriptPath })
  }
  return context
}

interface BridgeContextState {
  generation: number
  environment: string
  secret: string
}

/** Models the environment/generation helpers background.js exposes to cookieSync. */
function createBridgeContextStub(initial: Partial<BridgeContextState> = {}) {
  const state: BridgeContextState = {
    generation: initial.generation ?? 1,
    environment: initial.environment ?? 'prod',
    secret: initial.secret ?? 'secret'
  }
  return {
    state,
    captureBridgeContext: () => ({ ...state }),
    isBridgeContextCurrent: (context: unknown) => {
      if (!context || typeof context !== 'object') return false
      const candidate = context as Partial<BridgeContextState>
      return (
        candidate.generation === state.generation &&
        candidate.environment === state.environment &&
        candidate.secret === state.secret
      )
    }
  }
}

/** Default globals for a VM context that calls sendCookiesToApp. */
function createSendGlobals(
  bridgeContext: ReturnType<typeof createBridgeContextStub>,
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    chrome: {
      runtime: { getManifest: () => ({ host_permissions: [] }) },
      permissions: { contains: async () => true },
      cookies: { getAll: async () => [] }
    },
    AbortSignal: { timeout: () => ({}) },
    BRIDGE_HOST: '127.0.0.1',
    COOKIE_PATH: '/api/cookies',
    captureBridgeContext: bridgeContext.captureBridgeContext,
    isBridgeContextCurrent: bridgeContext.isBridgeContextCurrent,
    targetEnvironment: bridgeContext.state.environment,
    profileId: 'profile-1',
    profileName: 'Chrome',
    profileNumber: null,
    bridgePort: 51999,
    bridgeSecret: bridgeContext.state.secret,
    bridgeInstanceId: 'instance-prod',
    requestSecret: (value: unknown) =>
      typeof value === 'string' && value ? value : bridgeContext.state.secret,
    baseHeaders: () => ({}),
    computeHmac: async () => 'signature',
    requestSiteList: async () => ({ outcome: 'error' }),
    persistState: async () => {},
    persistChangedDomains: async () => {},
    applyWakeUpFilter: () => {},
    setProfileRevoked: async () => true,
    knownTargets: [],
    tooLargeSiteIds: new Set(),
    pendingSiteIds: new Set(),
    changedDomains: new Set(),
    siteRetryAttempts: new Map(),
    lastSelectedProfileId: null,
    lastSelectionVersion: null,
    lastConfigVersion: null,
    lastPush: null,
    lastSelectionWasSource: null,
    outdatedState: null,
    retryTimer: null,
    RETRY_DELAY_MS: 1000,
    stateReady: Promise.resolve(),
    isProfileRevoked: false,
    isAutoSyncEnabled: true,
    SYNC_OK: 'ok',
    SYNC_UNREACHABLE: 'unreachable',
    SYNC_REFUSED: 'refused',
    SYNC_NOT_SELECTED: 'not_selected',
    SYNC_REVOKED: 'revoked',
    SYNC_UNAUTHORIZED: 'unauthorized',
    SYNC_NO_COOKIES: 'no_cookies',
    SYNC_PERMISSION_MISSING: 'permission_missing',
    SYNC_PARTIAL: 'partial',
    SYNC_STORAGE_INCOMPLETE: 'storage_incomplete',
    PACKET_SENT: 'sent',
    PACKET_STORAGE_INCOMPLETE: 'storage_incomplete',
    PACKET_ACCEPTED: 'accepted',
    PACKET_TOO_LARGE: 'too_large',
    PACKET_REFUSED: 'refused',
    PACKET_RETRY: 'retry',
    PACKET_UNREACHABLE: 'unreachable',
    ...overrides
  }
}

const DEEPSEEK_STORAGE_TARGET = {
  siteId: 'deepseek',
  cookieDomains: ['.deepseek.com'],
  origins: ['https://chat.deepseek.com'],
  storageKeys: ['userToken']
}

describe('extension cookie reading', () => {
  it('refuses the packet when a permission is lost during the cookie read', async () => {
    let permissionChecks = 0
    let cookieReads = 0
    const context = createExtensionContext({
      chrome: {
        runtime: {
          getManifest: () => ({ host_permissions: ['https://*.example.com/*'] })
        },
        permissions: {
          contains: async () => {
            permissionChecks += 1
            return permissionChecks === 1
          }
        },
        cookies: {
          getAll: async () => {
            cookieReads += 1
            return [
              { name: 'session', value: 'v', domain: '.example.com', path: '/', secure: true }
            ]
          }
        }
      }
    })

    const packet = (await vm.runInContext(
      "collectTargetPacket({ siteId: 'example', cookieDomains: ['.example.com'] })",
      context
    )) as { status: string; cookies: unknown[] }

    expect(packet.status).toBe('permission_missing')
    expect(packet.cookies).toEqual([])
    expect(cookieReads).toBeGreaterThan(0)
    expect(permissionChecks).toBe(2)
  })

  it('keeps two distinct cookies whose fields contain the identity delimiter', async () => {
    const cookies = [
      { name: 'a::/b', value: 'first', domain: '.example.com', path: '/c', secure: true },
      { name: 'a', value: 'second', domain: '.example.com', path: '/b::/c', secure: true }
    ]
    const context = createExtensionContext({
      chrome: {
        runtime: { getManifest: () => ({ host_permissions: [] }) },
        permissions: { contains: async () => true },
        cookies: { getAll: async () => cookies }
      }
    })

    const packet = (await vm.runInContext(
      "collectTargetPacket({ siteId: 'example', cookieDomains: ['.example.com'] })",
      context
    )) as { status: string; cookies: Array<{ name: string; path: string }> }

    expect(packet.status).toBe('ok')
    expect(packet.cookies.map((cookie) => [cookie.name, cookie.path]).sort()).toEqual([
      ['a', '/b::/c'],
      ['a::/b', '/c']
    ])
  })

  it('drops cookies the app packet contract refuses and keeps valid unusual ones', async () => {
    const cookies = [
      { name: 'a b', value: 'v1', domain: '.example.com', path: '/', secure: true },
      { name: 'a,b', value: 'v2', domain: '.example.com', path: '/x', secure: true },
      { name: 'a[b]', value: 'v3', domain: '.example.com', path: '/', secure: true },
      { name: '', value: 'anon', domain: '.example.com', path: '/', secure: true },
      { name: 'noPath', value: 'v4', domain: '.example.com', secure: true },
      { name: 'bad=name', value: 'v', domain: '.example.com', path: '/', secure: true },
      { name: '', value: 'a=b', domain: '.example.com', path: '/', secure: true },
      { name: 'badPath', value: 'v', domain: '.example.com', path: '/?q', secure: true },
      { name: 'relativePath', value: 'v', domain: '.example.com', path: 'relative', secure: true },
      {
        name: 'insecureNone',
        value: 'v',
        domain: '.example.com',
        path: '/',
        secure: false,
        sameSite: 'no_restriction'
      },
      { name: 'badDomain', value: 'v', domain: 'bad..example.com', path: '/', secure: true },
      { name: 'trailingDot', value: 'v', domain: 'example.com.', path: '/', secure: true },
      { name: 'badValue', value: 'x;y', domain: '.example.com', path: '/', secure: true }
    ]
    const context = createExtensionContext({
      chrome: {
        runtime: {
          getManifest: () => ({ host_permissions: ['https://*.example.com/*'] })
        },
        permissions: { contains: async () => true },
        cookies: { getAll: async () => cookies }
      }
    })

    const packet = (await vm.runInContext(
      "collectTargetPacket({ siteId: 'example', cookieDomains: ['.example.com'] })",
      context
    )) as { status: string; cookies: Array<{ name: string; path: string }> }

    expect(packet.status).toBe('ok')
    expect(packet.cookies).toHaveLength(5)
    expect(packet.cookies.map((cookie) => [cookie.name, cookie.path])).toEqual([
      ['a b', '/'],
      ['a,b', '/x'],
      ['a[b]', '/'],
      ['', '/'],
      ['noPath', '/']
    ])
  })

  it('omits an unusable expiration date instead of sending an invalid field', async () => {
    const context = createExtensionContext({
      chrome: {
        runtime: { getManifest: () => ({ host_permissions: [] }) },
        permissions: { contains: async () => true },
        cookies: {
          getAll: async () => [
            {
              name: 'session',
              value: 'v',
              domain: '.example.com',
              path: '/',
              secure: true,
              expirationDate: Number.NaN
            }
          ]
        }
      }
    })

    const packet = (await vm.runInContext(
      "collectTargetPacket({ siteId: 'example', cookieDomains: ['.example.com'] })",
      context
    )) as { cookies: Array<{ expires?: number }> }

    expect(packet.cookies).toHaveLength(1)
    expect(packet.cookies[0].expires).toBeUndefined()
  })

  it('reports a storage part that could not be read as incomplete', async () => {
    const context = createExtensionContext({
      chrome: {
        runtime: { getManifest: () => ({ host_permissions: [] }) },
        permissions: { contains: async () => true },
        cookies: {
          getAll: async () => [
            { name: 'waf', value: 'v', domain: '.deepseek.com', path: '/', secure: true }
          ]
        },
        tabs: {
          query: async () => [{ id: 1, url: 'https://chat.deepseek.com/', status: 'complete' }],
          get: async () => ({ id: 1, url: 'https://chat.deepseek.com/', status: 'complete' }),
          create: async () => ({ id: 2, url: 'https://chat.deepseek.com/', status: 'complete' }),
          remove: async () => {}
        },
        scripting: {
          executeScript: async () => {
            throw new Error('Cannot access contents of the page')
          }
        }
      }
    })

    const packet = (await vm.runInContext(
      `collectTargetPacket(${JSON.stringify(DEEPSEEK_STORAGE_TARGET)}, { allowTemporaryTab: true })`,
      context
    )) as { status: string; storage?: { local: unknown[]; incomplete?: boolean } }

    expect(packet.status).toBe('ok')
    expect(packet.storage).toEqual({ local: [], incomplete: true })
  })

  it('does not mark the automatic poll incomplete when no tab is open', async () => {
    let hasCreatedTab = false
    const context = createExtensionContext({
      chrome: {
        runtime: { getManifest: () => ({ host_permissions: [] }) },
        permissions: { contains: async () => true },
        cookies: {
          getAll: async () => [
            { name: 'waf', value: 'v', domain: '.deepseek.com', path: '/', secure: true }
          ]
        },
        tabs: {
          query: async () => [],
          get: async () => null,
          create: async () => {
            hasCreatedTab = true
            return { id: 2, url: 'https://chat.deepseek.com/', status: 'complete' }
          },
          remove: async () => {}
        },
        scripting: {
          executeScript: async () => {
            throw new Error('the automatic poll must not inject into a page')
          }
        }
      }
    })

    const packet = (await vm.runInContext(
      `collectTargetPacket(${JSON.stringify(DEEPSEEK_STORAGE_TARGET)})`,
      context
    )) as { status: string; storage?: unknown }

    expect(packet.status).toBe('ok')
    expect(packet.storage).toBeUndefined()
    expect(hasCreatedTab).toBe(false)
  })

  it('marks storage incomplete when the matched tab navigated to another origin', async () => {
    let hasInjected = false
    const context = createExtensionContext({
      chrome: {
        runtime: { getManifest: () => ({ host_permissions: [] }) },
        permissions: { contains: async () => true },
        cookies: {
          getAll: async () => [
            { name: 'waf', value: 'v', domain: '.deepseek.com', path: '/', secure: true }
          ]
        },
        tabs: {
          query: async () => [{ id: 1, url: 'https://chat.deepseek.com/', status: 'complete' }],
          get: async () => ({ id: 1, url: 'https://login.example.com/', status: 'complete' }),
          create: async () => ({ id: 2, url: 'https://chat.deepseek.com/', status: 'complete' }),
          remove: async () => {}
        },
        scripting: {
          executeScript: async () => {
            hasInjected = true
            return [{ result: [] }]
          }
        }
      }
    })

    const packet = (await vm.runInContext(
      `collectTargetPacket(${JSON.stringify(DEEPSEEK_STORAGE_TARGET)}, { allowTemporaryTab: true })`,
      context
    )) as { storage?: { incomplete?: boolean } }

    expect(packet.storage).toEqual({ local: [], incomplete: true })
    expect(hasInjected).toBe(false)
  })

  it('deduplicates storage keys and drops keys the app packet parser refuses', async () => {
    let injectedKeys: string[] = []
    const context = createExtensionContext({
      chrome: {
        runtime: { getManifest: () => ({ host_permissions: [] }) },
        permissions: { contains: async () => true },
        cookies: {
          getAll: async () => [
            { name: 'waf', value: 'v', domain: '.deepseek.com', path: '/', secure: true }
          ]
        },
        tabs: {
          query: async () => [{ id: 1, url: 'https://chat.deepseek.com/', status: 'complete' }],
          get: async () => ({ id: 1, url: 'https://chat.deepseek.com/', status: 'complete' }),
          create: async () => ({ id: 2, url: 'https://chat.deepseek.com/', status: 'complete' }),
          remove: async () => {}
        },
        scripting: {
          executeScript: async (options: { args?: unknown[] }) => {
            injectedKeys = Array.isArray(options.args?.[0]) ? (options.args[0] as string[]) : []
            return [{ result: [] }]
          }
        }
      }
    })

    const packet = (await vm.runInContext(
      `collectTargetPacket(${JSON.stringify({
        ...DEEPSEEK_STORAGE_TARGET,
        storageKeys: ['userToken', 'userToken', '__proto__', 'a'.repeat(129), 'settingsJwt']
      })})`,
      context
    )) as { storage?: { local: unknown[]; incomplete?: boolean } }

    expect(injectedKeys).toEqual(['userToken', 'settingsJwt'])
    expect(packet.storage).toEqual({ local: [], incomplete: true })
  })

  it('reports an unreachable app instead of a refused packet when the upload fails', async () => {
    const bridgeContext = createBridgeContextStub({
      environment: 'prod',
      secret: 'secret',
      generation: 1
    })
    const context = createExtensionContext({
      chrome: {
        runtime: { getManifest: () => ({ host_permissions: [] }) },
        permissions: { contains: async () => true },
        cookies: { getAll: async () => [] }
      },
      AbortSignal: { timeout: () => ({}) },
      BRIDGE_HOST: '127.0.0.1',
      COOKIE_PATH: '/api/cookies',
      captureBridgeContext: bridgeContext.captureBridgeContext,
      isBridgeContextCurrent: bridgeContext.isBridgeContextCurrent,
      targetEnvironment: 'prod',
      profileId: 'profile-1',
      profileName: 'Chrome',
      profileNumber: null,
      bridgePort: 52000,
      bridgeSecret: 'secret',
      bridgeInstanceId: 'instance-1',
      requestSecret: (value: unknown) => (typeof value === 'string' && value ? value : 'secret'),
      baseHeaders: () => ({}),
      signingPayload: (payload: string) => `profile-1\n${payload}`,
      computeHmac: async () => 'signature',
      fetch: async () => {
        throw new TypeError('Failed to fetch')
      },
      stateReady: Promise.resolve(),
      isProfileRevoked: false,
      isAutoSyncEnabled: true,
      knownTargets: [],
      tooLargeSiteIds: new Set(),
      pendingSiteIds: new Set(['pending-site']),
      changedDomains: new Set(),
      siteRetryAttempts: new Map(),
      lastSelectedProfileId: 'profile-1',
      lastSelectionVersion: 1,
      lastConfigVersion: 1,
      lastPush: null,
      lastSelectionWasSource: null,
      outdatedState: null,
      retryTimer: null,
      RETRY_DELAY_MS: 1000,
      persistState: async () => {},
      persistChangedDomains: async () => {},
      applyWakeUpFilter: () => {},
      applyProfileIdentity: async () => {},
      setProfileRevoked: async () => {},
      requestSiteList: async () => ({
        outcome: 'ok',
        list: {
          protocolVersion: 4,
          configVersion: 1,
          targets: [{ siteId: 'chatgpt', cookieDomains: [] }],
          selectedProfileId: 'profile-1',
          selectionVersion: 1,
          outdated: false
        }
      }),
      SYNC_OK: 'ok',
      SYNC_UNREACHABLE: 'unreachable',
      SYNC_REFUSED: 'refused',
      SYNC_NOT_SELECTED: 'not_selected',
      SYNC_REVOKED: 'revoked',
      SYNC_UNAUTHORIZED: 'unauthorized',
      SYNC_NO_COOKIES: 'no_cookies',
      SYNC_PERMISSION_MISSING: 'permission_missing',
      SYNC_PARTIAL: 'partial',
      SYNC_STORAGE_INCOMPLETE: 'storage_incomplete',
      PACKET_SENT: 'sent',
      PACKET_STORAGE_INCOMPLETE: 'storage_incomplete',
      PACKET_ACCEPTED: 'accepted',
      PACKET_TOO_LARGE: 'too_large',
      PACKET_REFUSED: 'refused',
      PACKET_RETRY: 'retry',
      PACKET_UNREACHABLE: 'unreachable'
    })

    const result = await vm.runInContext(
      "sendCookiesToApp({ forceAll: true, targetId: 'chatgpt', port: 52000, secret: 'secret' })",
      context
    )
    const pending = vm.runInContext('[...pendingSiteIds]', context) as string[]

    expect(result).toBe('unreachable')
    expect(pending).toContain('chatgpt')
  })

  it('aborts an in-flight send when the target environment switches', async () => {
    const persisted: Array<Record<string, unknown>> = []
    const persistedProfileNames: string[] = []
    const bridgeContext = createBridgeContextStub({
      environment: 'prod',
      secret: 'prod-secret',
      generation: 1
    })
    let context!: vm.Context
    context = createExtensionContext({
      chrome: {
        runtime: { getManifest: () => ({ host_permissions: [] }) },
        permissions: { contains: async () => true },
        cookies: { getAll: async () => [] }
      },
      captureBridgeContext: bridgeContext.captureBridgeContext,
      isBridgeContextCurrent: bridgeContext.isBridgeContextCurrent,
      targetEnvironment: 'prod',
      profileId: 'profile-1',
      profileName: 'Old Name',
      profileNumber: null,
      bridgePort: 51999,
      bridgeSecret: 'prod-secret',
      bridgeInstanceId: 'instance-prod',
      requestSecret: (value: unknown) =>
        typeof value === 'string' && value ? value : 'prod-secret',
      requestSiteList: async () => {
        // The user switches to the dev app while the site list is in flight.
        bridgeContext.state.generation += 1
        bridgeContext.state.environment = 'dev'
        bridgeContext.state.secret = 'dev-secret'
        vm.runInContext("targetEnvironment = 'dev'; bridgeSecret = 'dev-secret'", context)
        return {
          outcome: 'ok',
          list: {
            protocolVersion: 4,
            configVersion: 5,
            targets: [{ siteId: 'chatgpt', cookieDomains: [] }],
            selectedProfileId: 'profile-1',
            selectionVersion: 2,
            profileName: 'New Name',
            outdated: false
          }
        }
      },
      persistState: async (values: Record<string, unknown>) => {
        persisted.push(values)
      },
      persistChangedDomains: async () => {},
      applyWakeUpFilter: () => {},
      persistProfileName: async (name: unknown) => {
        persistedProfileNames.push(String(name))
      },
      setProfileRevoked: async () => {},
      knownTargets: [],
      tooLargeSiteIds: new Set(),
      pendingSiteIds: new Set(),
      changedDomains: new Set(),
      siteRetryAttempts: new Map(),
      lastSelectedProfileId: null,
      lastSelectionVersion: null,
      lastConfigVersion: null,
      lastPush: null,
      lastSelectionWasSource: null,
      outdatedState: null,
      retryTimer: null,
      RETRY_DELAY_MS: 1000,
      stateReady: Promise.resolve(),
      isProfileRevoked: false,
      isAutoSyncEnabled: true,
      SYNC_OK: 'ok',
      SYNC_UNREACHABLE: 'unreachable',
      SYNC_REFUSED: 'refused',
      SYNC_NOT_SELECTED: 'not_selected',
      SYNC_REVOKED: 'revoked',
      SYNC_UNAUTHORIZED: 'unauthorized',
      SYNC_NO_COOKIES: 'no_cookies',
      SYNC_PERMISSION_MISSING: 'permission_missing',
      SYNC_PARTIAL: 'partial',
      SYNC_STORAGE_INCOMPLETE: 'storage_incomplete',
      PACKET_SENT: 'sent',
      PACKET_STORAGE_INCOMPLETE: 'storage_incomplete',
      PACKET_ACCEPTED: 'accepted',
      PACKET_TOO_LARGE: 'too_large',
      PACKET_REFUSED: 'refused',
      PACKET_RETRY: 'retry',
      PACKET_UNREACHABLE: 'unreachable'
    })

    const result = await vm.runInContext(
      "sendCookiesToApp({ forceAll: true, targetId: 'chatgpt', port: 51999, secret: 'prod-secret' })",
      context
    )

    expect(result).toBe('unreachable')
    expect(persisted).toEqual([])
    expect(persistedProfileNames).toEqual([])
  })

  it('does not mark the new env revoked when context changed during request', async () => {
    const persisted: Array<Record<string, unknown>> = []
    const revokedCalls: Array<{ revoked: unknown; context: unknown }> = []
    const bridgeContext = createBridgeContextStub({
      environment: 'prod',
      secret: 'prod-secret',
      generation: 1
    })
    const context = createExtensionContext(
      createSendGlobals(bridgeContext, {
        requestSiteList: async () => {
          // The user switched environment while the site list was in flight;
          // the old app answers the stale request with "revoked".
          bridgeContext.state.generation += 1
          bridgeContext.state.environment = 'dev'
          bridgeContext.state.secret = 'dev-secret'
          return { outcome: 'revoked' }
        },
        persistState: async (values: Record<string, unknown>) => {
          persisted.push(values)
        },
        setProfileRevoked: async (revoked: unknown, sendContext: unknown) => {
          revokedCalls.push({ revoked, context: sendContext })
          return true
        }
      })
    )

    const result = await vm.runInContext(
      "sendCookiesToApp({ forceAll: true, port: 51999, secret: 'prod-secret' })",
      context
    )

    expect(result).toBe('unreachable')
    expect(revokedCalls).toEqual([])
    expect(persisted).toEqual([])
    expect(vm.runInContext('isProfileRevoked', context)).toBe(false)
  })

  it('treats a stale revoked-profile save as unreachable', async () => {
    const persisted: Array<Record<string, unknown>> = []
    const revokedCalls: Array<{ revoked: unknown; context: unknown }> = []
    const bridgeContext = createBridgeContextStub({
      environment: 'prod',
      secret: 'prod-secret',
      generation: 1
    })
    const context = createExtensionContext(
      createSendGlobals(bridgeContext, {
        requestSiteList: async () => ({ outcome: 'revoked' }),
        setProfileRevoked: async (revoked: unknown, sendContext: unknown) => {
          revokedCalls.push({ revoked, context: sendContext })
          // The environment changes before the save completes; S2's helper
          // reports the stale write as false.
          bridgeContext.state.generation += 1
          bridgeContext.state.environment = 'dev'
          bridgeContext.state.secret = 'dev-secret'
          return false
        },
        persistState: async (values: Record<string, unknown>) => {
          persisted.push(values)
        }
      })
    )

    const result = await vm.runInContext(
      "sendCookiesToApp({ forceAll: true, port: 51999, secret: 'prod-secret' })",
      context
    )

    expect(result).toBe('unreachable')
    expect(revokedCalls).toHaveLength(1)
    expect(revokedCalls[0].revoked).toBe(true)
    expect(revokedCalls[0].context).toMatchObject({
      generation: 1,
      environment: 'prod',
      secret: 'prod-secret'
    })
    expect(persisted).toEqual([])
  })

  it('stops the send when the context changes while clearing changed domains', async () => {
    const persisted: Array<Record<string, unknown>> = []
    const bridgeContext = createBridgeContextStub({
      environment: 'prod',
      secret: 'secret',
      generation: 1
    })
    let context!: vm.Context
    context = createExtensionContext(
      createSendGlobals(bridgeContext, {
        changedDomains: new Set(['.chatgpt.com']),
        lastSelectedProfileId: 'profile-1',
        lastSelectionVersion: 1,
        lastConfigVersion: 1,
        requestSiteList: async () => ({
          outcome: 'ok',
          list: {
            protocolVersion: 4,
            configVersion: 5,
            targets: [{ siteId: 'chatgpt', cookieDomains: ['.chatgpt.com'] }],
            selectedProfileId: 'profile-1',
            selectionVersion: 1,
            outdated: false
          }
        }),
        persistState: async (values: Record<string, unknown>) => {
          persisted.push(values)
        },
        persistChangedDomains: async () => {
          bridgeContext.state.generation += 1
          bridgeContext.state.environment = 'dev'
          bridgeContext.state.secret = 'dev-secret'
          vm.runInContext("targetEnvironment = 'dev'; bridgeSecret = 'dev-secret'", context)
        },
        fetch: async () => ({
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({
            success: true,
            accepted: true,
            importSucceeded: false,
            retryable: false
          })
        })
      })
    )

    const result = await vm.runInContext(
      "sendCookiesToApp({ port: 52000, secret: 'secret' })",
      context
    )

    expect(result).toBe('unreachable')
    expect(persisted).toHaveLength(1)
    expect(persisted[0]).not.toHaveProperty('knownTargets')
    expect(vm.runInContext('lastConfigVersion', context)).toBe(1)
    expect(vm.runInContext('knownTargets.length', context)).toBe(0)
    expect(vm.runInContext('lastPush', context)).toBeNull()
  })

  it('treats a host without any permission pattern as not granted', async () => {
    const context = createExtensionContext({
      chrome: {
        runtime: { getManifest: () => ({ host_permissions: [] }) },
        permissions: { contains: async () => true }
      }
    })

    expect(await vm.runInContext("hasHostPermission('')", context)).toBe(false)
    expect(await vm.runInContext("hasHostPermission('...')", context)).toBe(false)
  })

  it('sends a fresh request id and signs the cookie packet with it', async () => {
    const signedPayloads: string[] = []
    let capturedHeaders: Record<string, string> = {}
    let capturedBody = ''
    const context = createExtensionContext({
      chrome: {
        runtime: { getManifest: () => ({ host_permissions: [] }) },
        permissions: { contains: async () => true },
        cookies: { getAll: async () => [] }
      },
      AbortSignal: { timeout: () => ({}) },
      BRIDGE_HOST: '127.0.0.1',
      COOKIE_PATH: '/api/cookies',
      profileId: 'profile-1',
      crypto: { randomUUID: () => 'request-id-123' },
      requestSecret: (value: unknown) => (typeof value === 'string' && value ? value : 'secret'),
      baseHeaders: () => ({ Origin: 'chrome-extension://test' }),
      computeHmac: async (payload: string) => {
        signedPayloads.push(payload)
        return `signature-${signedPayloads.length}`
      },
      fetch: async (_url: string, init: { headers?: Record<string, string>; body?: string }) => {
        capturedHeaders = init.headers ?? {}
        capturedBody = init.body ?? ''
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          json: async () => ({ accepted: true, importSucceeded: true })
        }
      },
      PACKET_SENT: 'sent'
    })

    const outcome = await vm.runInContext(
      "postPacket({ targetId: 'chatgpt', status: 'ok', cookies: [] }, 52000, 'secret')",
      context
    )

    expect(outcome).toBe('sent')
    expect(capturedHeaders['x-studynative-request-id']).toBe('request-id-123')
    expect(capturedHeaders['x-hmac-signature']).toBe('signature-1')
    expect(signedPayloads[0]).toBe(`profile-1\nrequest-id-123\n${capturedBody}`)
    expect(signedPayloads[1]).toBe('profile-1\nchatgpt')
    expect(capturedHeaders['x-studynative-target-id']).toBe('chatgpt')
    expect(capturedHeaders['x-studynative-target-signature']).toBe('signature-2')
    expect(capturedBody).toBe(JSON.stringify({ targetId: 'chatgpt', status: 'ok', cookies: [] }))
  })

  it('requests both schemes for a host that has only optional host permissions', async () => {
    const context = createExtensionContext({
      chrome: {
        runtime: { getManifest: () => readManifest() },
        permissions: { contains: async () => true }
      }
    })

    expect(await vm.runInContext("hostPermissionPatterns('poe.com')", context)).toEqual([
      'https://*.poe.com/*',
      'http://*.poe.com/*'
    ])
    expect(await vm.runInContext("hostPermissionPatterns('google.com')", context)).toEqual([
      'https://*.google.com/*',
      'http://*.google.com/*'
    ])
  })

  it('requests exact host patterns for loopback and IP literal hosts', async () => {
    const checkedOrigins: string[] = []
    const context = createExtensionContext({
      chrome: {
        runtime: { getManifest: () => readManifest() },
        permissions: {
          contains: async (query: { origins?: string[] }) => {
            checkedOrigins.push(...(query.origins ?? []))
            return true
          }
        }
      }
    })

    expect(await vm.runInContext("hostPermissionPatterns('127.0.0.1')", context)).toEqual([
      'http://127.0.0.1/*'
    ])
    expect(await vm.runInContext("hostPermissionPatterns('localhost')", context)).toEqual([
      'https://localhost/*',
      'http://localhost/*'
    ])
    expect(await vm.runInContext("hostPermissionPatterns('[::1]')", context)).toEqual([
      'https://[::1]/*',
      'http://[::1]/*'
    ])
    expect(await vm.runInContext("hostPermissionPatterns('::1')", context)).toEqual([
      'https://[::1]/*',
      'http://[::1]/*'
    ])
    expect(await vm.runInContext("hostPermissionPatterns('192.168.1.20')", context)).toEqual([
      'https://192.168.1.20/*',
      'http://192.168.1.20/*'
    ])
    expect(await vm.runInContext("hasHostPermission('127.0.0.1')", context)).toBe(true)
    expect(checkedOrigins).toContain('http://127.0.0.1/*')
    expect(checkedOrigins).not.toContain('http://*.127.0.0.1/*')
  })
})
