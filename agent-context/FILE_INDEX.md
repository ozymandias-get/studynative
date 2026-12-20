# FILE INDEX

Eksiksiz dosya envanteri kategori/modul bazinda `files/*.md` dosyalarina bolunmustur. Tek dosyada arama icin `npm run agent:query -- file <path>` veya `search <kelime>` kullanin. Tam makine kaydi `manifest.json` (`files`) icindedir.

## Kategori ozeti

| Kategori              | Dosya |
| --------------------- | ----- |
| Assets                | 17    |
| Browser extensions    | 25    |
| Configuration         | 31    |
| Documentation         | 9     |
| Electron main process | 192   |
| Electron preload      | 3     |
| Production source     | 255   |
| Renderer              | 291   |
| Scripts               | 15    |
| Shared contracts      | 47    |
| Tests                 | 445   |

## Aciklama kaniti

| Kanit                | Dosya |
| -------------------- | ----- |
| verified             | 116   |
| source-documentation | 213   |
| structural           | 1001  |
| unverified           | 0     |

## Bolunmus dosya listeleri

| Liste                                                                                   | Dosya |
| --------------------------------------------------------------------------------------- | ----- |
| [Renderer features](files/renderer-features.md)                                         | 255   |
| [Renderer app shell, shared layer and platform bridge](files/renderer-shell-shared.md)  | 291   |
| [Electron main process](files/electron-main.md)                                         | 192   |
| [Electron preload](files/electron-preload.md)                                           | 3     |
| [Shared contracts](files/shared-contracts.md)                                           | 47    |
| [Browser extensions](files/extensions.md)                                               | 25    |
| [Tests](files/tests.md)                                                                 | 445   |
| [Scripts, configuration, documentation and assets](files/tooling-config-docs-assets.md) | 72    |

## Dosya aciklama kanitlari

- `verified`: elle dogrulanmis dosya aciklamasi (`definitions/descriptions.mjs`).
- `source-documentation`: dosyanin basindaki modul yorumundan alinmis aciklama.
- `structural`: AST veya yol yapisindan cikarilmis yapisal aciklama (barrel, handler, test, binary vb.).
- `unverified`: statik kanit bulunamadi; dosyayi acmadan davranis varsaymayin.
