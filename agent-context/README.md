# StudyNative Agent Context

Bu dizin, agentlarin StudyNative kaynak kodunu minimum gereksiz okumayla anlamasi icin uretilmis
navigasyon ve bilgi altyapisidir. Kaynak kodun yerine gecmez; kritik davranisi her zaman ilgili
kaynak dosyadan dogrulayin.

## Once sorgula, sonra oku

Buyuk `manifest.json` dosyasini tamamen okumak yerine hedeflenmis sorguyu kullanin:

```bash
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
```

Her sorgu `--json` ve `--limit N` destekler. `imports`/`dependents` icin `--transitive`
dogrudan ve dolayli iliskileri ayri gosterir; dongusel grafiklerde guvenlidir.

## Baslangic sirasi

1. `AGENTS.md` dosyasini okuyun.
2. Goreve uygun `agent:query` sorgusunu calistirin.
3. `FILE_INDEX.md` -> `files/*.md` yonlendirmesiyle ilgili dosyalari bulun.
4. Yalnizca gerekli kaynak dosyalari ve dogrudan bagimliliklari inceleyin.
5. `docs/ARCHITECTURE.md`, `docs/CODING_STANDARD.md` ve UI islerinde `DESIGN.md` kurallarina uyun.
6. Ilgili testleri `TEST_MAP.md` / `agent:query -- tests` ile bulup dar kapsamda calistirin.
7. Kod degisikligi indeksleri etkiliyorsa `npm run agent:generate` ve `npm run agent:check` calistirin.

## Dosya rehberi

| Dosya                  | Ne zaman okunur                                                                  |
| ---------------------- | -------------------------------------------------------------------------------- |
| `FILE_INDEX.md`        | Kategori/modul ozeti; tam dosya envanteri `files/*.md` altinda bolunmus halde    |
| `SYMBOL_INDEX.md`      | Sembol turleri, modul yogunlugu, public barrel sembolleri, unsupported kayitlari |
| `MODULE_MAP.md`        | Mimari moduller, sorumluluklar, public API ve modul iliskileri                   |
| `DEPENDENCY_MAP.md`    | Katman sinirlari, bagimlilik turleri, IPC ozeti ve etki alani                    |
| `ENTRY_POINTS.md`      | Giris noktalari ve dogrulanmis dosya yollarindan olusan akislar                  |
| `FEATURE_MAP.md`       | Gorev tanimindan baslanacak dosyalara hizli yonlendirme                          |
| `TEST_MAP.md`          | Test komutlari, kanit turleri ve modul bazli test kapsami                        |
| `CHANGE_GUIDE.md`      | Guvenli degisiklik kurallari ve baglayici standartlara referanslar               |
| `manifest.json`        | Tam makine indeksi (dosya, sembol, bagimlilik, test kaniti, IPC)                 |
| `manifest.schema.json` | manifest.json icin JSON Schema                                                   |

## Sayilar

| Kayit                                     | Adet        |
| ----------------------------------------- | ----------- |
| Indekslenen dosya                         | 1330        |
| Sembol (public / internal)                | 2296 / 1003 |
| Modul                                     | 28          |
| Bagimlilik kenari (iliski)                | 2387 (2434) |
| Test dosyasi                              | 412         |
| IPC kanali                                | 67          |
| Cozulemeyen internal import               | 0           |
| Calisma zamaninda uretilen dinamik import | 1           |
| Desteklenmeyen sembol/bicim               | 0           |

## Komutlar ve modlar

```bash
node agent-context/scripts/generate.mjs   # npm run agent:generate
node agent-context/scripts/validate.mjs   # npm run agent:check
node agent-context/scripts/query.mjs      # npm run agent:query -- <sorgu>
node --test agent-context/scripts/tests/  # npm run agent:test
```

- Varsayilan dosya kesif modu **tracked**: yalnizca Git tarafindan izlenen ve diskte bulunan dosyalar.
  Repo disi/yerel artefaktlari (ornegin untracked gecici klasorleri) yanlislikla indekslememek icin
  varsayilan ve CI modu budur.
- **working-tree** modu (`--mode=working-tree`): izlenen dosyalar + ignore edilmemis yeni dosyalar;
  silinmis calisma agaci dosyalari haric. Henuz `git add` edilmemis yeni kaynak dosyalari yerelde
  kontrol etmek icin kullanin.
- Git komutu basarisiz olursa bos indeks uretilmez; arac hata ile cikar.
- Generator degismeyen dosyaya dokunmaz, ayni kaynak icin ayni baytlari uretir; validator salt-okunurdur.

## Kanit ve kesinlik

- Dosya aciklamalari `verified`, `source-documentation`, `structural`, `unverified` olarak etiketlenir.
- Test iliskileri kanit turlerine ayrilir: `direct-import`, `dynamic-import`, `mock-reference`,
  `explicit-file-reference`; dosya adi adaylari `candidateTargets` altindadir ve dogrulanmis sayilmaz.
- Import/mock/string referansi o davranisin gercekten test edildigi anlamina gelmez. Gercek coverage
  dosyasi yoksa measured-coverage kaniti uretilmez.
- `MODULE_DEFINITIONS`, `FEATURE_GUIDES`, `ENTRY_POINTS`, `WORKFLOWS` elle tutulan rehberlerdir;
  validator yalnizca yollarini ve sembollerini dogrular, akisin semantik olarak guncel oldugunu kanitlamaz.

## Kapsam, guvenlik ve determinizm

- Kaynak: `git ls-files` cikitisi (NUL ayrikli); `agent-context/` ve `AGENTS.md` self-index dongusunu
  onlemek icin haric tutulur.
- Dislanan: `node_modules/`, `dist/`, `release/`, `coverage/`, `.cache/` ve benzeri uretim/cache yollari.
- Hassas dosyalar (`.env`, `.npmrc`, kimlik bilgileri, cookie/oturum dosyalari, anahtarlar) icerigi hic
  okunmadan yalnizca metadata olarak isaretlenir; yorumlardan gelen metinlerde token/secret redaksiyonu uygulanir.
- Symlink/junction iceren yollar, mutlak yollar ve `..` traversal reddedilir; `lstatSync` + `realpathSync` kullanilir.
- `sourceHash` normalize satir sonlari (LF) ve ikili icerik hash'lerinden hesaplanir; `generatedAt` ve
  `sourceCommit` bilincli olarak `null`dur. Siralama locale bagimsizdir (UTF-16 code unit).
