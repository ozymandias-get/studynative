# StudyNative — Agent Rehberi

Bu dosya, StudyNative deposunda çalışan tüm kodlama agentleri için giriş kapısıdır.
Projeyi sıfırdan keşfetmek yerine `agent-context/` indekslerini kullanın; ancak
indeksler bir navigasyon haritasıdır, kaynak kodun yerine geçmez.

## Başlangıç sırası

1. Bu dosyayı okuyun.
2. `agent-context/README.md` üzerinden göreve uygun indeksi seçin:
   - Görevden dosyaya: `agent-context/FEATURE_MAP.md`
   - Dosya envanteri: `agent-context/FILE_INDEX.md`
   - Semboller: `agent-context/SYMBOL_INDEX.md` ve `agent-context/manifest.json`
   - Modüller: `agent-context/MODULE_MAP.md`
   - Bağımlılıklar / etki alanı: `agent-context/DEPENDENCY_MAP.md`
   - Giriş noktaları / akışlar: `agent-context/ENTRY_POINTS.md`
   - Testler: `agent-context/TEST_MAP.md`
   - Güvenli değişiklik kuralları: `agent-context/CHANGE_GUIDE.md`
3. Yalnızca gerekli modül ve dosyaları okuyun; büyük indeksleri tamamen prompt'a
   yüklemeyin, ihtiyaç duyduğunuz bölümü hedefleyin.
4. Kritik davranışı ilgili kaynak koddan doğrulayın; indekslerde `unverified`
   işaretli veya `candidateTargets` altındaki bilgilere körü körüne güvenmeyin.
5. Bağlayıcı kurallar:
   - `docs/ARCHITECTURE.md` — mimari ve import sınırları
   - `docs/CODING_STANDARD.md` — kodlama standardı ve kalite kapıları
   - `DESIGN.md` — UI değişikliklerinde tasarım sistemi (HeroUI v3, Tailwind v4, Hugeicons)
6. Değişiklikle ilgili testleri `TEST_MAP.md` / `manifest.json` üzerinden bulup
   dar kapsamlı çalıştırın (varsayılan olarak tüm test paketini değil).
7. Kod değişikliği indeksleri etkiliyorsa `npm run agent:generate` çalıştırın ve
   `npm run agent:check` ile doğrulayın.

## Değişiklik sınırları

- Mimari katman sırası: **App → Features → Shared**. Feature iç dosyaları dışarıdan
  erişime kapalıdır; yalnızca `@features/<x>` barrel'ı veya onaylı sub-entrypoint
  kullanılır. Ayrıntı: `docs/ARCHITECTURE.md` §B.
- Renderer doğrudan `electron` import etmez; tek seam `src/platform/electron`.
- `shared/` platformdan bağımsızdır; Electron ve DOM globali kullanmaz.
- Yeni IPC kanalı `shared/constants/ipcChannels.ts`, `shared/types/ipcContract.ts`,
  `shared/types/electronApi.ts`, preload ve main handler birlikte güncellenir.
- Production kodunu, UI'yi, Electron davranışını veya kullanıcı değişikliklerini
  görev dışı ise değiştirmeyin. Minimal, geri alınabilir değişiklik yapın.

## Agent context kullanımı

- İndeksleri üretmek: `npm run agent:generate` (`node agent-context/scripts/generate.mjs`)
- Güncellik/şema doğrulaması: `npm run agent:check` (`node agent-context/scripts/validate.mjs`)
- `agent-context/` çıktıları elle düzenlenmez; kaynak değişince yeniden üretilir.
- İndeksleme araçları yalnızca geliştirme/CI araçlarıdır; production bundle'a dahil edilmez.
