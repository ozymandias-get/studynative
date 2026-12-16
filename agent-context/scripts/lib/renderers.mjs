/**
 * Renders the human-readable Markdown documents and the machine manifest.
 * Large file listings are split under files/ so each guide stays small.
 */
import path from 'node:path'

import { GENERATED_DOC_FILES } from './config.mjs'
import { buildManifestSchema } from './manifest.mjs'
import { compareStrings, countBy, mdTable, shortList, uniqueSorted } from './util.mjs'

const FILE_INDEX_GROUPS = [
  {
    id: 'renderer-features',
    title: 'Renderer features',
    match: (file) => file.layer === 'renderer-feature'
  },
  {
    id: 'renderer-shell-shared',
    title: 'Renderer app shell, shared layer and platform bridge',
    match: (file) => ['renderer-app', 'renderer-shared', 'renderer-platform'].includes(file.layer)
  },
  {
    id: 'electron-main',
    title: 'Electron main process',
    match: (file) => file.layer === 'electron-main'
  },
  {
    id: 'electron-preload',
    title: 'Electron preload',
    match: (file) => file.layer === 'electron-preload'
  },
  {
    id: 'shared-contracts',
    title: 'Shared contracts',
    match: (file) => file.layer === 'shared-core'
  },
  {
    id: 'extensions',
    title: 'Browser extensions',
    match: (file) => file.layer === 'extension'
  },
  {
    id: 'tests',
    title: 'Tests',
    match: (file) => file.layer === 'test'
  },
  {
    id: 'tooling-config-docs-assets',
    title: 'Scripts, configuration, documentation and assets',
    match: (file) =>
      ![
        'renderer-feature',
        'renderer-app',
        'renderer-shared',
        'renderer-platform',
        'electron-main',
        'electron-preload',
        'shared-core',
        'extension',
        'test'
      ].includes(file.layer)
  }
]

const BARREL_FILES = [
  'src/features/ai/index.ts',
  'src/features/ai/aiViewSurface.ts',
  'src/features/ai/viewState.ts',
  'src/features/pdf/index.ts',
  'src/features/pdf/viewer.ts',
  'src/features/pdf/types.ts',
  'src/features/settings/index.ts',
  'src/features/screenshot/index.ts',
  'src/features/screenshot/tool.ts',
  'src/features/onboarding/index.ts',
  'src/app/providers/ai-context/index.ts',
  'src/shared/hooks/index.ts',
  'src/shared/ui/components/primitives/index.ts',
  'shared/types/index.ts',
  'shared/selectorRepair/index.ts',
  'shared/selectorDiscovery/index.ts'
]

function exportsByFile(manifest) {
  const map = new Map()
  for (const symbol of manifest.symbols) {
    if (!symbol.exported) continue
    if (!map.has(symbol.file)) map.set(symbol.file, [])
    map.get(symbol.file).push(symbol.name)
  }
  for (const [file, names] of map) map.set(file, uniqueSorted(names))
  return map
}

function moduleDependencyText(list) {
  if (list.length === 0) return '—'
  return list
    .map((entry) => {
      const parts = []
      if (entry.runtime) parts.push(`${entry.runtime} runtime`)
      if (entry.typeOnly) parts.push(`${entry.typeOnly} type-only`)
      if (entry.reExport) parts.push(`${entry.reExport} re-export`)
      if (entry.dynamic) parts.push(`${entry.dynamic} dynamic`)
      return `\`${entry.module}\` (${parts.join(', ')})`
    })
    .join(', ')
}

function renderReadme(manifest) {
  const stats = manifest.stats
  return `# StudyNative Agent Context

Bu dizin, agentlarin StudyNative kaynak kodunu minimum gereksiz okumayla anlamasi icin uretilmis
navigasyon ve bilgi altyapisidir. Kaynak kodun yerine gecmez; kritik davranisi her zaman ilgili
kaynak dosyadan dogrulayin.

## Once sorgula, sonra oku

Buyuk \`manifest.json\` dosyasini tamamen okumak yerine hedeflenmis sorguyu kullanin:

\`\`\`bash
npm run agent:query -- stats
npm run agent:query -- file src/features/pdf/index.ts
npm run agent:query -- symbol usePdfTabStore
npm run agent:query -- feature pdf
npm run agent:query -- module feature-pdf
npm run agent:query -- imports src/app/main.tsx
npm run agent:query -- dependents src/features/pdf/index.ts --transitive
npm run agent:query -- tests src/features/pdf/index.ts
npm run agent:query -- impact src/shared/constants/ipcChannels.ts
npm run agent:query -- search render
npm run agent:query -- ipc AI_VIEW_ATTACH
\`\`\`

Her sorgu \`--json\` ve \`--limit N\` destekler. \`imports\`/\`dependents\` icin \`--transitive\`
dogrudan ve dolayli iliskileri ayri gosterir; dongusel grafiklerde guvenlidir.

## Baslangic sirasi

1. \`AGENTS.md\` dosyasini okuyun.
2. Goreve uygun \`agent:query\` sorgusunu calistirin.
3. \`FILE_INDEX.md\` -> \`files/*.md\` yonlendirmesiyle ilgili dosyalari bulun.
4. Yalnizca gerekli kaynak dosyalari ve dogrudan bagimliliklari inceleyin.
5. \`docs/ARCHITECTURE.md\`, \`docs/CODING_STANDARD.md\` ve UI islerinde \`DESIGN.md\` kurallarina uyun.
6. Ilgili testleri \`TEST_MAP.md\` / \`agent:query -- tests\` ile bulup dar kapsamda calistirin.
7. Kod degisikligi indeksleri etkiliyorsa \`npm run agent:generate\` ve \`npm run agent:check\` calistirin.

## Dosya rehberi

${mdTable(
  ['Dosya', 'Ne zaman okunur'],
  [
    [
      '`FILE_INDEX.md`',
      'Kategori/modul ozeti; tam dosya envanteri `files/*.md` altinda bolunmus halde'
    ],
    [
      '`SYMBOL_INDEX.md`',
      'Sembol turleri, modul yogunlugu, public barrel sembolleri, unsupported kayitlari'
    ],
    ['`MODULE_MAP.md`', 'Mimari moduller, sorumluluklar, public API ve modul iliskileri'],
    ['`DEPENDENCY_MAP.md`', 'Katman sinirlari, bagimlilik turleri, IPC ozeti ve etki alani'],
    ['`ENTRY_POINTS.md`', 'Giris noktalari ve dogrulanmis dosya yollarindan olusan akislar'],
    ['`FEATURE_MAP.md`', 'Gorev tanimindan baslanacak dosyalara hizli yonlendirme'],
    ['`TEST_MAP.md`', 'Test komutlari, kanit turleri ve modul bazli test kapsami'],
    ['`CHANGE_GUIDE.md`', 'Guvenli degisiklik kurallari ve baglayici standartlara referanslar'],
    ['`manifest.json`', 'Tam makine indeksi (dosya, sembol, bagimlilik, test kaniti, IPC)'],
    ['`manifest.schema.json`', 'manifest.json icin JSON Schema']
  ]
)}

## Sayilar

${mdTable(
  ['Kayit', 'Adet'],
  [
    ['Indekslenen dosya', String(stats.files)],
    ['Sembol (public / internal)', `${stats.publicSymbols} / ${stats.internalSymbols}`],
    ['Modul', String(stats.modules)],
    ['Bagimlilik kenari (iliski)', `${stats.dependencies} (${stats.dependencyRelations})`],
    ['Test dosyasi', String(stats.tests)],
    ['IPC kanali', String(stats.ipcChannels)],
    ['Cozulemeyen internal import', String(stats.unresolvedImports)],
    ['Calisma zamaninda uretilen dinamik import', String(stats.dynamicRuntimeImports || 0)],
    ['Desteklenmeyen sembol/bicim', String(stats.unsupportedSymbols)]
  ]
)}

## Komutlar ve modlar

\`\`\`bash
node agent-context/scripts/generate.mjs   # npm run agent:generate
node agent-context/scripts/validate.mjs   # npm run agent:check
node agent-context/scripts/query.mjs      # npm run agent:query -- <sorgu>
node --test agent-context/scripts/tests/  # npm run agent:test
\`\`\`

- Varsayilan dosya kesif modu **tracked**: yalnizca Git tarafindan izlenen ve diskte bulunan dosyalar.
  Repo disi/yerel artefaktlari (ornegin untracked gecici klasorleri) yanlislikla indekslememek icin
  varsayilan ve CI modu budur.
- **working-tree** modu (\`--mode=working-tree\`): izlenen dosyalar + ignore edilmemis yeni dosyalar;
  silinmis calisma agaci dosyalari haric. Henuz \`git add\` edilmemis yeni kaynak dosyalari yerelde
  kontrol etmek icin kullanin.
- Git komutu basarisiz olursa bos indeks uretilmez; arac hata ile cikar.
- Generator degismeyen dosyaya dokunmaz, ayni kaynak icin ayni baytlari uretir; validator salt-okunurdur.

## Kanit ve kesinlik

- Dosya aciklamalari \`verified\`, \`source-documentation\`, \`structural\`, \`unverified\` olarak etiketlenir.
- Test iliskileri kanit turlerine ayrilir: \`direct-import\`, \`dynamic-import\`, \`mock-reference\`,
  \`explicit-file-reference\`; dosya adi adaylari \`candidateTargets\` altindadir ve dogrulanmis sayilmaz.
- Import/mock/string referansi o davranisin gercekten test edildigi anlamina gelmez. Gercek coverage
  dosyasi yoksa measured-coverage kaniti uretilmez.
- \`MODULE_DEFINITIONS\`, \`FEATURE_GUIDES\`, \`ENTRY_POINTS\`, \`WORKFLOWS\` elle tutulan rehberlerdir;
  validator yalnizca yollarini ve sembollerini dogrular, akisin semantik olarak guncel oldugunu kanitlamaz.

## Kapsam, guvenlik ve determinizm

- Kaynak: \`git ls-files\` cikitisi (NUL ayrikli); \`agent-context/\` ve \`AGENTS.md\` self-index dongusunu
  onlemek icin haric tutulur.
- Dislanan: \`node_modules/\`, \`dist/\`, \`release/\`, \`coverage/\`, \`.cache/\` ve benzeri uretim/cache yollari.
- Hassas dosyalar (\`.env\`, \`.npmrc\`, kimlik bilgileri, cookie/oturum dosyalari, anahtarlar) icerigi hic
  okunmadan yalnizca metadata olarak isaretlenir; yorumlardan gelen metinlerde token/secret redaksiyonu uygulanir.
- Symlink/junction iceren yollar, mutlak yollar ve \`..\` traversal reddedilir; \`lstatSync\` + \`realpathSync\` kullanilir.
- \`sourceHash\` normalize satir sonlari (LF) ve ikili icerik hash'lerinden hesaplanir; \`generatedAt\` ve
  \`sourceCommit\` bilincli olarak \`null\`dur. Siralama locale bagimsizdir (UTF-16 code unit).
`
}

function renderFileIndex(manifest) {
  const lines = []
  lines.push('# FILE INDEX')
  lines.push('')
  lines.push(
    'Eksiksiz dosya envanteri kategori/modul bazinda \`files/*.md\` dosyalarina bolunmustur. ' +
      'Tek dosyada arama icin `npm run agent:query -- file <path>` veya `search <kelime>` kullanin. ' +
      'Tam makine kaydi `manifest.json` (`files`) icindedir.'
  )
  lines.push('')
  const categoryRows = [...countBy(manifest.files, (file) => file.category).entries()]
    .sort((left, right) => compareStrings(left[0], right[0]))
    .map(([category, count]) => [category, String(count)])
  lines.push('## Kategori ozeti')
  lines.push('')
  lines.push(mdTable(['Kategori', 'Dosya'], categoryRows))
  lines.push('')
  const evidenceRows = Object.entries(manifest.stats.descriptionEvidence).map(
    ([evidence, count]) => [evidence, String(count)]
  )
  lines.push('## Aciklama kaniti')
  lines.push('')
  lines.push(mdTable(['Kanit', 'Dosya'], evidenceRows))
  lines.push('')
  lines.push('## Bolunmus dosya listeleri')
  lines.push('')
  const groupRows = []
  for (const group of FILE_INDEX_GROUPS) {
    const count = manifest.files.filter((file) => group.match(file)).length
    groupRows.push([`[${group.title}](files/${group.id}.md)`, String(count)])
  }
  lines.push(mdTable(['Liste', 'Dosya'], groupRows))
  lines.push('')
  lines.push('## Dosya aciklama kanitlari')
  lines.push('')
  lines.push(
    [
      '- `verified`: elle dogrulanmis dosya aciklamasi (`definitions/descriptions.mjs`).',
      '- `source-documentation`: dosyanin basindaki modul yorumundan alinmis aciklama.',
      '- `structural`: AST veya yol yapisindan cikarilmis yapisal aciklama (barrel, handler, test, binary vb.).',
      '- `unverified`: statik kanit bulunamadi; dosyayi acmadan davranis varsaymayin.'
    ].join('\n')
  )
  lines.push('')
  return `${lines.join('\n').trimEnd()}\n`
}

function renderFileGroup(group, files, manifest, exportsMap) {
  const lines = []
  lines.push(`# FILE INDEX — ${group.title}`)
  lines.push('')
  lines.push(
    `${files.length} dosya. Kanit etiketleri README.md icinde aciklanmistir; ayrintili sorgu icin ` +
      '`npm run agent:query -- file <path>`.'
  )
  lines.push('')
  for (const file of files) {
    const exportsList = exportsMap.get(file.path) || []
    const exportsText =
      exportsList.length > 0 ? shortList(exportsList, 5) : file.binary ? '(binary)' : '—'
    const testsText = file.relatedTests.length > 0 ? shortList(file.relatedTests, 2) : '—'
    const responsibility = file.responsibility.replaceAll('`', "'")
    lines.push(
      `- \`${file.path}\` — \`${file.module}\`${file.feature ? `/${file.feature}` : ''} — ${responsibility} (${file.descriptionEvidence}) — exports: ${exportsText} — tests: ${testsText} — ${file.lines} lines`
    )
  }
  lines.push('')
  return `${lines.join('\n').trimEnd()}\n`
}

function renderSymbolIndex(manifest) {
  const kindCounts = [...countBy(manifest.symbols, (symbol) => symbol.kind).entries()].sort(
    (left, right) => right[1] - left[1] || compareStrings(left[0], right[0])
  )
  const moduleCounts = [...countBy(manifest.symbols, (symbol) => symbol.module).entries()].sort(
    (left, right) => compareStrings(left[0], right[0])
  )
  const lines = []
  lines.push('# SYMBOL INDEX')
  lines.push('')
  lines.push(
    'TypeScript Compiler API (AST) ile cikarilan public ve internal top-level semboller, class methodlari, ' +
      're-exportlar ve CommonJS export bicimleri. Tam kayit: `manifest.json` (`symbols`). Sorgu: ' +
      '`npm run agent:query -- symbol <ad>`.'
  )
  lines.push('')
  lines.push(
    `Toplam sembol: **${manifest.symbols.length}** (public: **${manifest.stats.publicSymbols}**, internal: **${manifest.stats.internalSymbols}**)`
  )
  lines.push('')
  lines.push('## Tur dagilimi')
  lines.push('')
  lines.push(
    mdTable(
      ['Kind', 'Adet'],
      kindCounts.map(([kind, count]) => [kind, String(count)])
    )
  )
  lines.push('')
  lines.push('## Modul dagilimi')
  lines.push('')
  lines.push(
    mdTable(
      ['Module', 'Sembol'],
      moduleCounts.map(([moduleId, count]) => [`\`${moduleId}\``, String(count)])
    )
  )
  lines.push('')
  lines.push('## Public barrel ve giris noktasi sembolleri')
  lines.push('')
  for (const file of BARREL_FILES) {
    const symbols = manifest.symbols
      .filter((symbol) => symbol.file === file && symbol.exported)
      .sort((left, right) => left.line - right.line || compareStrings(left.name, right.name))
    if (symbols.length === 0) continue
    lines.push(`### \`${file}\``)
    lines.push('')
    lines.push(
      symbols
        .slice(0, 80)
        .map((symbol) => {
          const definition =
            symbol.definitionFile && symbol.definitionFile !== symbol.file
              ? ` -> \`${symbol.definitionFile}:${symbol.definitionLine ?? '?'}\``
              : ''
          const typeOnly = symbol.tags.includes('type-only') ? ', type-only' : ''
          return `- \`${symbol.name}\` — ${symbol.kind} (line ${symbol.line}${typeOnly})${definition}`
        })
        .join('\n')
    )
    if (symbols.length > 80)
      lines.push(`- _+${symbols.length - 80} sembol daha; manifest.json/query kullanin_`)
    lines.push('')
  }
  lines.push('## Unsupported / cozulemeyen semboller')
  lines.push('')
  if (manifest.unsupportedSymbols.length === 0) {
    lines.push('Statik olarak cozulemeyen sembol veya re-export bildirimi yok.')
  } else {
    lines.push(
      mdTable(
        ['File', 'Line', 'Neden'],
        manifest.unsupportedSymbols
          .slice(0, 60)
          .map((entry) => [`\`${entry.file}\``, String(entry.line ?? '—'), entry.reason])
      )
    )
    if (manifest.unsupportedSymbols.length > 60) {
      lines.push('')
      lines.push(`_Toplam ${manifest.unsupportedSymbols.length}; tamami manifest.json icinde._`)
    }
  }
  lines.push('')
  return `${lines.join('\n').trimEnd()}\n`
}

function renderModuleMap(manifest) {
  const lines = []
  lines.push('# MODULE MAP')
  lines.push('')
  lines.push(
    'Modul sorumluluklari definitions/modules.mjs icindeki elle tutulan rehberden, iliskiler ise statik ' +
      'import grafiginden gelir. Modul dosyalarini listelemek icin `npm run agent:query -- module <id>`.'
  )
  lines.push('')
  lines.push(
    mdTable(
      ['Module', 'Layer', 'Feature', 'Sembol', 'Sorumluluk'],
      manifest.modules.map((module) => [
        `\`${module.id}\``,
        module.layer,
        module.feature || '—',
        String(module.symbolCount),
        module.description
      ])
    )
  )
  lines.push('')
  for (const module of manifest.modules) {
    lines.push(`## ${module.name} (\`${module.id}\`)`)
    lines.push('')
    lines.push(`- **Sorumluluk:** ${module.description}`)
    lines.push(
      `- **Giris noktalari:** ${module.entryPoints.length > 0 ? shortList(module.entryPoints, 8) : '—'}`
    )
    lines.push(
      `- **Public API:** ${module.publicApi.length > 0 ? shortList(module.publicApi, 8) : '—'}`
    )
    lines.push(`- **Bagimli oldugu moduller:** ${moduleDependencyText(module.dependsOn)}`)
    lines.push(`- **Kullanan moduller:** ${moduleDependencyText(module.usedBy)}`)
    lines.push('')
  }
  return `${lines.join('\n').trimEnd()}\n`
}

function renderDependencyMap(manifest) {
  const relationKindCounts = countBy(
    manifest.dependencies.flatMap((edge) => edge.relations),
    (relation) => relation.kind
  )
  const moduleEdges = new Map()
  const moduleByFile = new Map(manifest.files.map((file) => [file.path, file.module]))
  for (const edge of manifest.dependencies) {
    const fromModule = moduleByFile.get(edge.from)
    const toModule = moduleByFile.get(edge.to)
    if (!fromModule || !toModule || fromModule === toModule) continue
    const key = `${fromModule} -> ${toModule}`
    moduleEdges.set(key, (moduleEdges.get(key) || 0) + edge.relations.length)
  }
  const dynamicEdges = manifest.dependencies.flatMap((edge) =>
    edge.relations
      .filter((relation) => relation.kind === 'dynamic')
      .map((relation) => ({ from: edge.from, to: edge.to }))
  )
  const externalPackages = [
    ...countBy(manifest.externalImports, (entry) => entry.package).entries()
  ].sort((left, right) => right[1] - left[1] || compareStrings(left[0], right[0]))
  const lines = []
  lines.push('# DEPENDENCY MAP')
  lines.push('')
  lines.push(
    'Statik bagimliliklar TypeScript AST uzerinden cikarilir; alias bilgisi tsconfig.json ve ' +
      'config/vite.aliases.mts dosyalarindan okunur. Kurallar config/dependency-cruiser.cjs ve ' +
      'docs/ARCHITECTURE.md icindedir. Bu harita mimariyi degistirmez.'
  )
  lines.push('')
  lines.push('## Katman sinirlari')
  lines.push('')
  lines.push(
    mdTable(
      ['Kural', 'Anlami'],
      [
        [
          '`no-circular`',
          'First-party kodda dongusel bagimlilik yok (query transitive gezinme donguye dayaniklidir)'
        ],
        [
          '`no-unresolved-first-party`',
          'First-party alias importlari cozulmeli; unresolved importlar manifest.json unresolvedImports altinda'
        ],
        [
          '`no-cross-feature-internals:*`',
          'Feature baska feature alt klasorlerine erisemez; yalnizca @features/<x> barrel'
        ],
        [
          '`app-no-feature-internals`',
          'app/shared yalnizca barrel veya onayli sub-entrypoint kullanabilir'
        ],
        ['`shared-no-app`', 'src/shared, src/app katmanina bagimli olamaz'],
        ['`shared-core-no-electron`', 'shared/ Electron import edemez'],
        [
          '`renderer-no-electron-direct`',
          'Renderer dogrudan electron import edemez; @platform/electron seam'
        ],
        [
          '`electron-no-renderer`',
          'Electron main renderer katmanina bagimli olamaz (logger/formatUtils istisna)'
        ],
        ['`no-nodejs-from-browser`', 'Renderer Node.js built-in import edemez (testler haric)']
      ]
    )
  )
  lines.push('')
  lines.push('## Public feature entrypoints')
  lines.push('')
  lines.push(
    ['`ai/aiViewSurface`', '`ai/viewState`', '`pdf/viewer`', '`pdf/types`', '`screenshot/tool`']
      .map((entry) => `- \`${entry}\``)
      .join('\n')
  )
  lines.push('')
  lines.push('## Bagimlilik iliski turleri')
  lines.push('')
  lines.push(
    mdTable(
      ['Iliski turu', 'Adet'],
      [...relationKindCounts.entries()]
        .sort((left, right) => compareStrings(left[0], right[0]))
        .map(([kind, count]) => [kind, String(count)])
    )
  )
  lines.push('')
  lines.push(
    `- Ayni dosya ciftindeki birden fazla import iliskisi tek kenarda \`relations\` dizisinde korunur.`
  )
  lines.push(
    `- External paket kenari: **${manifest.externalImports.length}**; unresolved internal import: **${manifest.unresolvedImports.length}**; calisma zamaninda uretilen dinamik import: **${manifest.dynamicRuntimeImports.length}**.`
  )
  lines.push('')
  lines.push('## Moduller arasi kenarlar')
  lines.push('')
  lines.push(
    mdTable(
      ['Yon', 'Iliski'],
      [...moduleEdges.entries()]
        .sort((left, right) => right[1] - left[1] || compareStrings(left[0], right[0]))
        .map(([edge, count]) => [`\`${edge}\``, String(count)])
    )
  )
  lines.push('')
  lines.push('## Dinamik importlar')
  lines.push('')
  lines.push(
    dynamicEdges.length === 0
      ? 'Dinamik import bulunamadi.'
      : mdTable(
          ['From', 'To'],
          dynamicEdges.map((edge) => [`\`${edge.from}\``, `\`${edge.to}\``])
        )
  )
  lines.push('')
  if (manifest.dynamicRuntimeImports.length > 0) {
    lines.push('## Calisma zamaninda uretilen dinamik importlar')
    lines.push('')
    lines.push(
      mdTable(
        ['From', 'Line', 'Neden'],
        manifest.dynamicRuntimeImports.map((entry) => [
          `\`${entry.from}\``,
          String(entry.line),
          entry.reason
        ])
      )
    )
    lines.push('')
  }
  if (manifest.unresolvedImports.length > 0) {
    lines.push('## Unresolved internal importlar')
    lines.push('')
    lines.push(
      mdTable(
        ['From', 'Line', 'Specifier', 'Neden'],
        manifest.unresolvedImports
          .slice(0, 40)
          .map((entry) => [
            `\`${entry.from}\``,
            String(entry.line),
            `\`${entry.specifier}\``,
            entry.reason
          ])
      )
    )
    lines.push('')
  }
  if (externalPackages.length > 0) {
    lines.push('## External paketler (ilk 20)')
    lines.push('')
    lines.push(
      mdTable(
        ['Paket', 'Dosya'],
        externalPackages.slice(0, 20).map(([name, count]) => [`\`${name}\``, String(count)])
      )
    )
    lines.push('')
  }
  lines.push('## IPC uzerinden kurulan iliskiler')
  lines.push('')
  const channelTypeCounts = countBy(manifest.ipcChannels, (channel) => channel.channelType)
  lines.push(
    `\`shared/constants/ipcChannels.ts\` icinde **${manifest.ipcChannels.length}** kanal var. ` +
      'Bu iliskiler statik import degildir; tanim, contract, preload, renderer adapter, main handler ve test ' +
      'baglantilari manifest.json `ipcChannels` altinda AST ile tutulur.'
  )
  lines.push('')
  lines.push(
    mdTable(
      ['Kanal turu', 'Adet'],
      [...channelTypeCounts.entries()]
        .sort((left, right) => compareStrings(left[0], right[0]))
        .map(([type, count]) => [type, String(count)])
    )
  )
  lines.push('')
  lines.push('Belirli kanal icin: `npm run agent:query -- ipc <channel-key-veya-degeri>`.')
  lines.push('')
  lines.push('## Runtime-only iliskiler (statik import degildir)')
  lines.push('')
  lines.push(
    [
      '- Renderer ↔ main: `window.electronAPI` → preload `typedInvoke` → `registerIpcHandler` → `IpcResult<T>`; olaylar `webContents.send` → `onEvent`.',
      '- Extension ↔ main: Chrome eklentisi `127.0.0.1` loopback HTTP bridge uzerinden `electron/features/native-messaging` ile konusur.',
      '- PDF icerigi: `local-pdf://` protocolu (`electron/features/pdf/pdfProtocol.ts`) allowlist registry uzerinden byte-range servis eder.',
      '- Managed AI view: renderer yalnizca `AiViewSource` anahtari, host token ve dikdortgen gonderir; partition/URL/WebContents main tarafinda cozulur.',
      '- Ayar senkronizasyonu: renderer localStorage ↔ `app_settings.json` allowlist uzerinden.'
    ].join('\n')
  )
  lines.push('')
  lines.push('## Etki alani sorgulari')
  lines.push('')
  lines.push(
    [
      '- Dogrudan bagimliliklar: `npm run agent:query -- imports <path>`',
      '- Dogrudan/dolayli tuketiciler: `npm run agent:query -- dependents <path> --transitive`',
      '- Testler (kanit turleriyle): `npm run agent:query -- tests <path>`',
      '- Birlesik etki analizi: `npm run agent:query -- impact <path>`',
      '- Machine-readable: her komuta `--json` ekleyin.'
    ].join('\n')
  )
  lines.push('')
  return `${lines.join('\n').trimEnd()}\n`
}

function renderEntryPoints(manifest, definitions) {
  const lines = []
  lines.push('# ENTRY POINTS')
  lines.push('')
  lines.push(
    'Giris noktasi ve akis listesi definitions/entry-points.mjs + definitions/workflows.mjs icinden gelir. ' +
      'Validator dosya yolu ve sembol varligini dogrular; akisin semantik olarak hala guncel oldugunu ' +
      'yalnizca yol kontrolu kanitlamaz, kritik davranisi kaynaktan dogrulayin.'
  )
  lines.push('')
  lines.push(
    mdTable(
      ['Ad', 'Tur', 'Dosya / sembol', 'Not'],
      (definitions.entryPoints || []).map((entry) => [
        entry.name,
        entry.kind,
        `\`${entry.path}\`${entry.symbol ? ` / \`${entry.symbol}\`` : ''}`,
        entry.note
      ])
    )
  )
  lines.push('')
  lines.push('## Komutlar (package.json)')
  lines.push('')
  lines.push(
    mdTable(
      ['Komut', 'Gorev'],
      [
        ['`npm run dev`', 'Vite dev server + Electron gelistirme akisi'],
        ['`npm run build`', 'TypeScript projeleri + Electron renderer + backend'],
        ['`npm test`', 'Vitest tum projeler'],
        ['`npm run typecheck`', 'tsc -b (app/node/node.test)'],
        ['`npm run lint`', 'ESLint --max-warnings=0'],
        ['`npm run format:check`', 'Prettier kontrolu'],
        ['`npm run analyze:architecture`', 'dependency-cruiser mimari sinir denetimi'],
        ['`npm run ci:check-hygiene`', 'Repo hijyen denetimi'],
        ['`npm run agent:generate`', 'Agent context indekslerini uretir'],
        ['`npm run agent:check`', 'Agent context indekslerini dogrular'],
        ['`npm run agent:query -- <sorgu>`', 'Hedeflenmis manifest sorgusu'],
        ['`npm run agent:test`', 'Agent context regresyon testleri']
      ]
    )
  )
  lines.push('')
  lines.push('## Calisma akislari')
  lines.push('')
  for (const workflow of definitions.workflows || []) {
    lines.push(`### ${workflow.name}`)
    lines.push('')
    lines.push('```text')
    for (const [index, step] of workflow.steps.entries()) {
      lines.push(`${index === 0 ? '' : '  -> '}${step.label} (${step.path})`)
    }
    lines.push('```')
    lines.push('')
  }
  return `${lines.join('\n').trimEnd()}\n`
}

function renderFeatureMap(definitions) {
  const lines = []
  lines.push('# FEATURE MAP')
  lines.push('')
  lines.push(
    'Gorevden koda yonlendirme. Bu rehber elle tutulur; validator yollarini dogrular, ancak aciklamalarin ' +
      'semantik guncelligini kaynak koddan teyit edin. Ilgili dosya ve testleri sorgulamak icin ' +
      '`npm run agent:query -- feature <ad>` kullanin.'
  )
  lines.push('')
  for (const guide of definitions.features || []) {
    lines.push(`## ${guide.task}`)
    lines.push('')
    lines.push(`**Feature:** ${guide.feature || 'cross-cutting'}`)
    lines.push('')
    lines.push('**1. Primary entry files**')
    lines.push('')
    lines.push(guide.primary.map((file) => `- \`${file}\``).join('\n'))
    lines.push('')
    lines.push('**2. Related modules / files**')
    lines.push('')
    lines.push(guide.related.map((file) => `- \`${file}\``).join('\n'))
    lines.push('')
    lines.push('**3. Runtime boundaries**')
    lines.push('')
    lines.push(guide.boundaries.map((item) => `- ${item}`).join('\n'))
    lines.push('')
    lines.push('**4. Relevant tests**')
    lines.push('')
    lines.push(guide.tests.map((item) => `- \`${item}\``).join('\n'))
    lines.push('')
    lines.push('**5. Important constraints**')
    lines.push('')
    lines.push(guide.constraints.map((item) => `- ${item}`).join('\n'))
    lines.push('')
  }
  return `${lines.join('\n').trimEnd()}\n`
}

function renderTestMap(manifest) {
  const evidenceCounts = manifest.stats.testEvidence || {}
  const projectCounts = countBy(manifest.tests, (test) => `${test.project} (${test.environment})`)
  const kindCounts = countBy(manifest.tests, (test) => test.kind)
  const strongTargetsByTest = new Map(
    manifest.tests.map((test) => [
      test.path,
      uniqueSorted(
        test.evidence
          .filter((entry) => ['direct-import', 'dynamic-import'].includes(entry.kind))
          .map((entry) => entry.target)
      )
    ])
  )
  const testsWithoutTargets = manifest.tests.filter(
    (test) => test.evidence.length === 0 && test.candidateTargets.length === 0
  )
  const candidateTests = manifest.tests.filter((test) => test.candidateTargets.length > 0)
  const lines = []
  lines.push('# TEST MAP')
  lines.push('')
  lines.push(
    'Test iliskileri kanit turlerine ayrilir. Bir import, mock veya string referansi davranisin gercekten ' +
      'test edildigini tek basina kanitlamaz. Tam kayit `manifest.json` (`tests`) icindedir; hedeflenmis ' +
      'sorgu icin `npm run agent:query -- tests <path>`.'
  )
  lines.push('')
  lines.push('## Kanit turleri')
  lines.push('')
  lines.push(
    mdTable(
      ['Kanit', 'Adet', 'Anlami'],
      [
        [
          'direct-import',
          String(evidenceCounts['direct-import'] || 0),
          'Statik import/export-from; relationKind type-only/mixed olabilir'
        ],
        [
          'dynamic-import',
          String(evidenceCounts['dynamic-import'] || 0),
          'Kod icindeki import()/require/vi.importActual'
        ],
        [
          'mock-reference',
          String(evidenceCounts['mock-reference'] || 0),
          'vi.mock/doMock referansi; davranis testi kanitlamaz'
        ],
        [
          'explicit-file-reference',
          String(evidenceCounts['explicit-file-reference'] || 0),
          'Kaynakta dosya yoluna isaret eden string referansi'
        ],
        [
          'filename-candidate',
          String(manifest.stats.candidateTestTargets),
          'Yalnizca dosya adi benzerligi; dogrulanmamis aday'
        ],
        ['measured-coverage', '0', 'Gercek coverage ciktisi olmadan uretilmez']
      ]
    )
  )
  lines.push('')
  lines.push('## Durum')
  lines.push('')
  lines.push(`- Test dosyasi: **${manifest.tests.length}**`)
  lines.push(`- Statik hedefi olmayan test: **${testsWithoutTargets.length}**`)
  lines.push(`- Aday eslesmesi olan test: **${candidateTests.length}**`)
  lines.push(
    `- Iliskili testi olan kaynak dosya (direct/dynamic): **${manifest.files.filter((file) => file.relatedTests.length > 0).length}**`
  )
  lines.push('')
  lines.push('## Vitest proje ve ortamlari')
  lines.push('')
  lines.push(
    mdTable(
      ['Proje (ortam)', 'Test'],
      [...projectCounts.entries()]
        .sort((left, right) => compareStrings(left[0], right[0]))
        .map(([key, count]) => [key, String(count)])
    )
  )
  lines.push('')
  lines.push('## Test turleri')
  lines.push('')
  lines.push(
    mdTable(
      ['Tur', 'Adet'],
      [...kindCounts.entries()]
        .sort((left, right) => compareStrings(left[0], right[0]))
        .map(([kind, count]) => [kind, String(count)])
    )
  )
  lines.push('')
  lines.push('## Dogrulama komutlari')
  lines.push('')
  lines.push(
    mdTable(
      ['Amac', 'Komut'],
      [
        ['Tum testler', '`npm test`'],
        ['Tek dosya', '`npx vitest run <test-dosyasi>`'],
        ['Coverage', '`npm run test:coverage`'],
        ['Tip denetimi', '`npm run typecheck`'],
        ['Lint', '`npm run lint`'],
        ['Mimari', '`npm run analyze:architecture`'],
        ['Agent context', '`npm run agent:check`']
      ]
    )
  )
  lines.push('')
  lines.push('## Mimari, guvenlik, IPC ve eklenti testleri')
  lines.push('')
  for (const kind of ['architecture', 'security', 'ipc', 'extension']) {
    const kindTests = manifest.tests.filter((test) => test.kind === kind)
    lines.push(`### ${kind} (${kindTests.length})`)
    lines.push('')
    lines.push(
      kindTests.length > 0
        ? kindTests.map((test) => `- \`${test.path}\``).join('\n')
        : 'Bu turde test bulunamadi.'
    )
    lines.push('')
  }
  lines.push('## Modul bazli dogrudan test yogunlugu')
  lines.push('')
  const moduleRows = manifest.modules
    .filter((module) => module.layer !== 'test')
    .map((module) => {
      const moduleFiles = new Set(
        manifest.files.filter((file) => file.module === module.id).map((file) => file.path)
      )
      const directTests = manifest.tests.filter((test) =>
        (strongTargetsByTest.get(test.path) || []).some((target) => moduleFiles.has(target))
      )
      return [`\`${module.id}\``, String(moduleFiles.size), String(directTests.length)]
    })
  lines.push(mdTable(['Module', 'Dosya', 'Direct/dynamic test'], moduleRows))
  lines.push('')
  if (testsWithoutTargets.length > 0) {
    lines.push('## Statik hedefi olmayan testler')
    lines.push('')
    lines.push(testsWithoutTargets.map((test) => `- \`${test.path}\` (${test.kind})`).join('\n'))
    lines.push('')
  }
  lines.push('## Bir dosya icin test bulma')
  lines.push('')
  lines.push(
    [
      '1. `npm run agent:query -- tests <path>` calistirin (kanit turleri ve adaylar ayrilir).',
      '2. Dogrulanmis davranis iddiasi icin ilgili testin icerigini okuyup gercekten test ettigini teyit edin.',
      '3. Mocks/string referanslari ayri gosterilir; `candidateTargets` yalnizca adaydir.',
      '4. Paylasilan davranis degisince modulun tum dogrudan testlerini ve `architecture` testlerini calistirin.'
    ].join('\n')
  )
  lines.push('')
  return `${lines.join('\n').trimEnd()}\n`
}

function renderChangeGuide() {
  return `# CHANGE GUIDE

Bu dosya agentlarin StudyNative uzerinde guvenli ve minimal degisiklik yapmasi icin pratik kurallari verir.
Standartlarin kopyasi degil, ilgili kaynaklara yonlendirmedir. Celiski durumunda
\`docs/ARCHITECTURE.md\`, \`docs/CODING_STANDARD.md\` ve UI islerinde \`DESIGN.md\` baglayicidir.

## 1. Degisiklik oncesi

1. \`AGENTS.md\` ve \`agent-context/README.md\` uzerinden goreve uygun sorguyu secin.
2. \`npm run agent:query -- feature <ad>\`, \`file <path>\`, \`imports <path>\`, \`dependents <path>\`,
   \`tests <path>\` ve \`impact <path>\` sorgularini kullanin; manifest.json'u tamamen okumayin.
3. Degisecek dosyanin modulunu \`MODULE_MAP.md\`, etkisini \`DEPENDENCY_MAP.md\` uzerinden dogrulayin.
4. Gercek davranisi kaynak koddan dogrulayin; \`unverified\` aciklamalar ve \`candidateTargets\` kesin bilgi degildir.
5. Ilgili testleri \`agent:query -- tests\` ve \`TEST_MAP.md\` ile belirleyin.

## 2. Mimari ve katman sinirlari

- Katman sirasi: **App → Features → Shared**. \`src/shared\` asla \`src/app\` import etmez.
- Feature ic dosyalari disaridan erisime kapalidir. Disaridan yalnizca \`@features/<x>\` barrel veya onayli
  sub-entrypoint kullanilir: \`ai/aiViewSurface\`, \`ai/viewState\`, \`pdf/viewer\`, \`pdf/types\`, \`screenshot/tool\`.
- Yeni feature icin \`FEATURE_NAMES\` (\`config/dependency-cruiser.cjs\`), ESLint \`PUBLIC_FEATURE_ENTRYPOINTS\` ve
  \`src/__tests__/architecture/feature-privacy-gate.test.ts\` senkron kalmali.
- Renderer \`electron\` import etmez; tek seam \`src/platform/electron\`.
- \`shared/\` platformdan bagimsizdir (Electron ve DOM globali yok).
- Electron main renderer aliaslarini import etmez.
- Alias listesi tsconfig.json ve config/vite.aliases.mts ile tanimlidir; \`@src/*\` yasaktir.
- Ayrinti: \`docs/ARCHITECTURE.md\` §B, \`config/dependency-cruiser.cjs\`, \`eslint.config.mjs\`.

## 3. TypeScript ve kod standardi

- \`strict: true\`, \`noImplicitAny\`, \`noUnusedLocals\`, \`noUnusedParameters\` korunur; \`any\`, \`@ts-ignore\`,
  \`@ts-nocheck\` kullanilmaz.
- \`console.*\` production kodunda yasaktir; \`Logger\` kullanilir.
- Tip-only import \`import type { ... }\` ile yazilir; import sirasi ESLint gruplarina uyar.
- Catch parametresi \`unknown\`; kullanici mesaji i18n anahtariyla verilir.
- Ayrinti: \`docs/CODING_STANDARD.md\` §2–§12.

## 4. IPC sozlesmesi

Yeni veya degisen kanal icin birlikte guncellenmesi gerekenler:

1. \`shared/constants/ipcChannels.ts\` — kanal adi.
2. \`shared/types/ipcContract.ts\` — \`IpcInvokeRequestMap\` / \`IpcEventMap\` arguman ve sonuc tipleri.
3. \`shared/types/electronApi.ts\` — \`ElectronApi\` metodu.
4. \`electron/preload/index.ts\` — explicit preload metodu (generic invoke eklenmez).
5. \`electron/app/ipcHandlers.ts\` + \`electron/features/<domain>/<domain>Handlers.ts\` — \`registerIpcHandler\`,
   \`hasTrustedIpcSender\` ve payload dogrulama.
6. \`src/platform/electron/api/use<Domain>Api.ts\` ve gerekirse \`createBrowserElectronApi.ts\` stub'i.
7. \`electron/__tests__/core/ipcContract.test.ts\` ve \`electron/__tests__/preload/preload.test.ts\`.

Kanal iliskilerini gormek icin \`npm run agent:query -- ipc <CHANNEL_KEY>\`. Sonuc tipi \`IpcResult<T>\`
(\`success\`/\`failure\`) olmalidir; \`ipcMain.handle\` dogrudan cagrilmaz, tek choke point
\`electron/core/typedIpcMain.ts\`.

## 5. Electron guvenlik sinirlari

- Renderer yalnizca preload'da tanimli kanallari cagirabilir; partition, URL ve \`WebContents\` adreslemesi
  main tarafinda cozulur.
- Tum IPC handlerlari guvenilir sender kontrolu yapar; \`unknown\` payload'lar sanitize/validate edilir.
- Remote view navigasyon/popup/permission kurallari \`electron/app/window/remoteContentSecurity.ts\` ve
  \`permissionPolicy.ts\` icindedir.
- PDF erisimi \`local-pdf://\` allowlist registry uzerinden yapilir.
- Yeni ayarlar \`APP_SETTINGS_SYNC_KEYS\` allowlist'ine eklenmeden main store'a yazilamaz.
- Guvenlik kapilari: \`npm run check:electron-security\`, \`npm run analyze:semgrep\`, \`npm run check:audit\`.

## 6. UI ve tasarim

- \`DESIGN.md\` baglayicidir: HeroUI v3, Tailwind CSS v4, Hugeicons (Stroke Rounded).
- Tokenlar \`src/shared/styles/modules/_theme.css\` ve \`src/shared/styles/index.css\` icinde tanimlidir;
  bilesen icinde local renk/radius/shadow/motion cozumu uretilmez.
- Native \`WebContentsView\` DOM ustunde composite oldugu icin CSS transform/z-index ile kapatilmaz.
- Primitive yerlesimi: \`src/shared/ui/components/primitives/\` veya \`src/app/components/ui/\`.

## 7. Test stratejisi

- Degisen dosyaya dogrudan bagli testleri \`npm run agent:query -- tests <path>\` ile bulun.
- Sozlesme/mimari degisiklikte \`src/__tests__/architecture/\` testlerini calistirin.
- IPC degisikliginde \`electron/__tests__/core/ipcContract.test.ts\` ve \`electron/__tests__/preload/preload.test.ts\`.
- \`mock-reference\` / \`explicit-file-reference\` kanitlari davranis testi kanitlamaz; testi okuyup dogrulayin.
- Onemli kapilar: \`typecheck\`, \`lint\`, \`format:check\`, \`analyze:architecture\`, \`ci:check-hygiene\`, \`agent:check\`.

## 8. Minimal ve geri alinabilir degisiklik

- Yalnizca gorev icin gerekli dosyalari degistirin; ilgisiz refactor/format yapmayin.
- Mevcut kullanici degisikliklerini ezmeyin; ilgisiz dosyalari geri almayin.
- Mevcut public API/barrel sozlesmelerini bozmadan genisletin; etkiyi \`agent:query -- impact\` ile bulun.
- Davranis degistikten sonra \`npm run agent:generate\`, dogrulama icin \`npm run agent:check\` calistirin.
- Kuratorlu definition dosyalari (modules/features/entry-points/workflows) elle guncellenir; yol ve sembol
  varligi validator tarafindan denetlenir, ancak anlatimin semantik guncelligi ayrica gozden gecirilmelidir.
`
}

export async function renderOutputs({ manifest, model, root }) {
  const definitions = model.definitions
  const outputs = new Map()
  outputs.set('README.md', renderReadme(manifest))
  outputs.set('FILE_INDEX.md', renderFileIndex(manifest))
  const exportsMap = exportsByFile(manifest)
  for (const group of FILE_INDEX_GROUPS) {
    const files = manifest.files.filter((file) => group.match(file))
    outputs.set(`files/${group.id}.md`, renderFileGroup(group, files, manifest, exportsMap))
  }
  outputs.set('SYMBOL_INDEX.md', renderSymbolIndex(manifest))
  outputs.set('MODULE_MAP.md', renderModuleMap(manifest))
  outputs.set('DEPENDENCY_MAP.md', renderDependencyMap(manifest))
  outputs.set('ENTRY_POINTS.md', renderEntryPoints(manifest, definitions))
  outputs.set('FEATURE_MAP.md', renderFeatureMap(definitions))
  outputs.set('TEST_MAP.md', renderTestMap(manifest))
  outputs.set('CHANGE_GUIDE.md', renderChangeGuide())
  outputs.set('manifest.schema.json', `${JSON.stringify(buildManifestSchema(), null, 2)}\n`)

  const prettier = await import('prettier')
  const config = (await prettier.resolveConfig(path.join(root, 'package.json'))) || {}
  const formatted = new Map()
  for (const [name, content] of outputs) {
    let result = content
    const parser = name.endsWith('.json') ? 'json' : 'markdown'
    const filepath = path.join(root, 'agent-context', name)
    try {
      result = await prettier.format(content, { ...config, parser, filepath })
    } catch {
      // Prettier formatting is best-effort; raw deterministic content is still valid.
      result = content
    }
    formatted.set(name, result)
  }
  // Machine manifest stays compact single-line JSON (query CLI is the primary reader).
  formatted.set('manifest.json', `${JSON.stringify(manifest)}\n`)
  for (const name of GENERATED_DOC_FILES) {
    if (!formatted.has(name)) throw new Error(`Missing generated document: ${name}`)
  }
  return formatted
}
