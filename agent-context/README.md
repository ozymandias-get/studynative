# StudyNative Agent Context

Bu dizin, agentlarin StudyNative kaynak kodunu minimum gereksiz okumayla anlamasi icin uretilmis
navigasyon ve bilgi altyapisidir. Kaynak kodun yerine gecmez; kritik davranisi her zaman ilgili
kaynak dosyadan dogrulayin.

## Baslangic sirasi

1. Repo kokundeki `AGENTS.md` dosyasini okuyun.
2. Bu README uzerinden goreve uygun indeksi secin.
3. Yalnizca ilgili modul ve dosyalari inceleyin.
4. Kaynak koddan kritik bilgileri dogrulayin.
5. `docs/ARCHITECTURE.md`, `docs/CODING_STANDARD.md` ve UI islerinde `DESIGN.md` kurallarina uyun.
6. Ilgili testleri calistirin.
7. Kod degisikligi indeksleri etkiliyorsa `npm run agent:generate` calistirin.

## Dosya rehberi

| Dosya                  | Ne zaman okunur                                                                          |
| ---------------------- | ---------------------------------------------------------------------------------------- |
| `FILE_INDEX.md`        | Bir dosyanin katmani, modulu, sorumlulugu, exportlari ve iliskili testlerini bulmak icin |
| `SYMBOL_INDEX.md`      | Sembol turleri, modul bazli yogunluk ve public barrel/entry sembollerini gormek icin     |
| `MODULE_MAP.md`        | Mimari moduller, sorumluluklar, public API ve modul iliskileri icin                      |
| `DEPENDENCY_MAP.md`    | Katman sinirlari, import turleri, IPC iliskileri ve etki alani analizi icin              |
| `ENTRY_POINTS.md`      | Uygulama giris noktalari ve dogrulanmis calisma akislari icin                            |
| `FEATURE_MAP.md`       | Gorev tanimindan baslanacak dosyalara gitmek icin (agent odakli)                         |
| `TEST_MAP.md`          | Degisiklik sonrasi hangi testlerin calistirilacagini bulmak icin                         |
| `CHANGE_GUIDE.md`      | Guvenli degisiklik kurallari ve mevcut standartlara referanslar icin                     |
| `manifest.json`        | Tum dosya, sembol, bagimlilik, modul, test ve IPC kayitlarinin makine okunur hali        |
| `manifest.schema.json` | manifest.json icin JSON Schema tanimi                                                    |

## Sayilar

| Kayit                          | Adet |
| ------------------------------ | ---- |
| Indekslenen dosya              | 1319 |
| Sembol (TS/TSX, testler haric) | 2181 |
| Modul                          | 28   |
| Statik bagimlilik kenari       | 2279 |
| Test dosyasi                   | 408  |
| IPC kanali                     | 67   |

## Komutlar

```bash
node agent-context/scripts/generate.mjs
node agent-context/scripts/validate.mjs
```

`npm run agent:generate` ve `npm run agent:check` ayni komutlari calistirir.

- `generate`: izlenen (git tracked) dosyalari tarar, AST ile sembol ve import grafigi cikarir, ciktilari
  yazar. Degismeyen dosyaya dokunmaz; ayni kaynak agaci ayni baytlari uretir.
- `validate`: hicbir dosyayi degistirmez; indeksin guncelligini, manifest semasini, duplicate kayitlari,
  eksik dosyalari, silinmis dosya referanslarini ve URL/path traversal riskini denetler. Hata varsa
  sifir disi exit code dondurur.

## Kapsam ve dislama

- Kaynak: `git ls-files` ile listelenen izlenen dosyalar (repo-relative, forward slash).
- Dislanan: bu `agent-context/` dizini (kendini indeksleme dongusunu onlemek icin), `AGENTS.md`,
  ve zaten git tarafindan izlenmeyen `node_modules/`, `dist/`, `release/`, `coverage/`, `.cache/`.
- Symlink, mutlak yol ve repo disina cikan yollar reddedilir.
- Binary dosyalar yalnizca metadata (boyut, tur, kategori) olarak indekslenir; icerik okunmaz.
- `.env` degerleri, API anahtarlari, kullanici profili, oturum cookie'leri veya cache icerigi indekslenmez.
- `.env.example` yalnizca dosya metadata'si ile listelenir, icerigi manifest'e kopyalanmaz.

## Guncellik ve determinizm

- `manifest.sourceHash`, indekslenen tum dosyalarin icerik hash'inden hesaplanir; `sourceCommit` commit hash'i
  her commit'te degismemesi icin `null` birakilir.
- `generatedAt` bilinçli olarak `null`dur; her calistirmada anlamsiz git diff olusmaz.
- Butun diziler deterministik siralamaya sahiptir; UTF-8 ve LF satir sonu kullanilir.
- Indeksler yalnizca gelistirme ortami araclaridir; production bundle'a dahil edilmez.

## Bilinen dogrulanamayanlar

- Modül aciklamasi olmayan kaynak dosyalarda `responsibility` alani `unverified` olarak isaretlenir.
- Test dosyalarinin dosya adindan turetilen aday eslesmeleri `candidateTargets` altinda tutulur ve
  dogrulanmis import iliskisi (`verifiedTargets`) sayilmaz.
- IPC kanal kullanimi statik `IPC_CHANNELS.<KEY>` tokeni veya kanal degerinin metin gecisiyle
  bulunur; dinamik olarak olusturulan kanal adlari statik olarak dogrulanamaz.
