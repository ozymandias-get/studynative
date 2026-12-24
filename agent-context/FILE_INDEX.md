# FILE INDEX

Eksiksiz dosya envanteri kategori/modul bazinda `files/*.md` dosyalarina bolunmustur. Tek dosyada arama icin `npm run agent:query -- file <path>` veya `search <kelime>` kullanin. Tam makine kaydi `manifest.json` (`files`) icindedir.

## Kategori ozeti

| Kategori              | Dosya |
| --------------------- | ----- |
| Assets                | 17    |
| Browser extensions    | 25    |
| Configuration         | 33    |
| Documentation         | 10    |
| Electron main process | 183   |
| Electron preload      | 3     |
| Production source     | 253   |
| Renderer              | 286   |
| Scripts               | 14    |
| Shared contracts      | 51    |
| Tests                 | 446   |

## Aciklama kaniti

| Kanit                | Dosya |
| -------------------- | ----- |
| verified             | 116   |
| source-documentation | 215   |
| structural           | 989   |
| unverified           | 1     |

## Bolunmus dosya listeleri

| Liste                                                                                   | Dosya |
| --------------------------------------------------------------------------------------- | ----- |
| [Renderer features](files/renderer-features.md)                                         | 253   |
| [Renderer app shell, shared layer and platform bridge](files/renderer-shell-shared.md)  | 286   |
| [Electron main process](files/electron-main.md)                                         | 183   |
| [Electron preload](files/electron-preload.md)                                           | 3     |
| [Shared contracts](files/shared-contracts.md)                                           | 51    |
| [Browser extensions](files/extensions.md)                                               | 25    |
| [Tests](files/tests.md)                                                                 | 446   |
| [Scripts, configuration, documentation and assets](files/tooling-config-docs-assets.md) | 74    |

## Dosya aciklama kanitlari

- `verified`: elle dogrulanmis dosya aciklamasi (`definitions/descriptions.mjs`).
- `source-documentation`: dosyanin basindaki modul yorumundan alinmis aciklama.
- `structural`: AST veya yol yapisindan cikarilmis yapisal aciklama (barrel, handler, test, binary vb.).
- `unverified`: statik kanit bulunamadi; dosyayi acmadan davranis varsaymayin.
