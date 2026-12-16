# StudyNative — Agent Rehberi

Bu dosya, StudyNative deposunda çalışan tüm kodlama agentleri için giriş kapısıdır.
Projeyi sıfırdan keşfetmek veya büyük `manifest.json` dosyasını tamamen okumak yerine
`agent:query` sorgularını ve `agent-context/` rehberlerini kullanın. Agent Context bir
navigasyon haritasıdır; kaynak kodun yerine geçmez.

## Başlangıç sırası

1. Bu dosyayı okuyun.
2. Göreve uygun `agent:query` sorgusunu çalıştırın:
   - Genel istatistik: `npm run agent:query -- stats`
   - Dosya/modül/feature: `npm run agent:query -- file <path>`, `module <id>`, `feature <ad>`
   - Sembol: `npm run agent:query -- symbol <ad>`
   - Bağımlılıklar: `npm run agent:query -- imports <path> --transitive`, `dependents <path> --transitive`
   - Testler/etki: `npm run agent:query -- tests <path>`, `impact <path>`
   - Arama ve IPC: `npm run agent:query -- search <kelime>`, `ipc <CHANNEL_KEY>`
   - Makine çıktısı için `--json`; sonuç sınırı için `--limit N`.
3. İlgili kaynak dosyaları ve doğrudan bağımlılıkları inceleyin. Yol haritası için
   `agent-context/README.md` ve `agent-context/FEATURE_MAP.md` kullanılabilir.
4. Kritik davranışı gerçek kaynaktan doğrulayın. `unverified` açıklamalar, `candidateTargets`
   ve yalnızca `mock-reference` / `explicit-file-reference` kanıtları kesin davranış kanıtı değildir.
5. Bağlayıcı kurallar:
   - `docs/ARCHITECTURE.md` — mimari ve import sınırları
   - `docs/CODING_STANDARD.md` — kodlama standardı ve kalite kapıları
   - `DESIGN.md` — UI değişikliklerinde tasarım sistemi (HeroUI v3, Tailwind v4, Hugeicons)
6. İlgili testleri `npm run agent:query -- tests <path>` ile bulup dar kapsamda çalıştırın
   (varsayılan olarak tüm test paketini değil).
7. Kod değişikliği indeksleri etkiliyorsa `npm run agent:generate` çalıştırın ve
   `npm run agent:check` ile doğrulayın.

## Değişiklik sınırları

- Mimari katman sırası: **App → Features → Shared**. Feature iç dosyaları dışarıdan
  erişime kapalıdır; yalnızca `@features/<x>` barrel'ı veya onaylı sub-entrypoint
  kullanılır. Ayrıntı: `docs/ARCHITECTURE.md` §B.
- Renderer doğrudan `electron` import etmez; tek seam `src/platform/electron`.
- `shared/` platformdan bağımsızdır; Electron ve DOM globali kullanmaz.
- Yeni IPC kanalı `shared/constants/ipcChannels.ts`, `shared/types/ipcContract.ts`,
  `shared/types/electronApi.ts`, preload, main handler ve renderer adapter birlikte güncellenir.
- Production kodunu, UI'yi, Electron davranışını veya kullanıcı değişikliklerini
  görev dışı ise değiştirmeyin. Minimal, geri alınabilir değişiklik yapın.

## Agent context kullanımı

- Sorgu: `npm run agent:query -- <sorgu> [--json] [--limit N] [--transitive]`
- Üretim: `npm run agent:generate` (`node agent-context/scripts/generate.mjs`)
  - Varsayılan mod `tracked` (Git tarafından izlenen dosyalar); yerelde `git add`
    edilmemiş yeni dosyalar için `-- --mode=working-tree` kullanın.
- Doğrulama (salt-okunur): `npm run agent:check` (`node agent-context/scripts/validate.mjs`)
- Regresyon testleri: `npm run agent:test`
- `agent-context/` indeksleri elle düzenlenmez; kaynak değişince yeniden üretilir.
  Kuratorlu rehberler `agent-context/scripts/definitions/` altında güncellenir.
- İndeksleme araçları yalnızca geliştirme/CI araçlarıdır; production bundle'a dahil edilmez.
