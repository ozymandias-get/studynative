# İlk grup

APP-01 kapanış denetimleri ve timer iptali, AI-01 site bazında boolean bağımlılığı, PDF-01 aktif sekme ve belge değişikliğinde eski isteği geçersiz kılan abonelik.

- `electron/app/index.ts`
- `src/features/ai/ui/useAiSessionContentView.ts`
- `src/features/pdf/hooks/usePdfOpenActions.ts`
- `electron/__tests__/app/startupShutdown.test.ts`
- `src/__tests__/features/ai/hooks/useAiLifecycleSettings.test.ts`
- `src/__tests__/features/pdf/hooks/usePdfSelection.test.tsx`
- TEST-01 için src/**tests**/app/components/Toast/ToastContainer.test.tsx temizliği mevcut setStoreToasts yardımcısını kullanıyor.
- TEST-02 için src/**tests**/shared/ui/components/primitives/tooltip.test.tsx ve src/**tests**/features/settings/PlatformDetails.test.tsx içindeki üç focus çağrısı act içine alındı.
- APP-01 bağımsız inceleme sonrasında ilk kapatmanın ardından tamamlanan köprü başlangıcı için ikinci kapatma çağrısı da sınanıyor.
- PDF-02 — src/features/pdf/hooks/useReadingProgressPersistence.ts eski zamanlayıcıyı ve anahtarı iptal ederek güncel kaydı sona ekliyor. src/**tests**/features/pdf/hooks/readingProgressDebounce.test.ts yeniden yükleme sırasını doğruluyor.
- PDF-03 — src/features/pdf/lib/pdfPathIdentity.ts tek eğik çizgiyle başlayan mutlak yollarda karakterleri koruyor. src/**tests**/features/pdf/hooks/usePdfTabStore.lifecycle.test.ts ayrı sekmeleri doğruluyor.
- TEST-02 kapsamında src/**tests**/app/ui/AiSendComposer.test.tsx odak güncellemeleri act içine alındı.
- UI-01 için src/features/pdf/ui/components/PdfToolbar.tsx 900 px altındaki içerikte mevcut arama düğmesini kullanıyor. PdfToolbarCompactMenu.tsx ile ikincil araçların geçişi 680 px oldu. src/**tests**/features/pdf/PdfToolbar.test.tsx bölme genişleyince odağı ve sorguyu doğruluyor.
- AI-02 — src/app/providers/app-tool/useAiDraftQueue.ts silme anındaki teslimat işaretini başarılı geri almada koruyor. src/**tests**/app/providers/app-tool/useAiDraftQueue.test.tsx içinde sınandı.
- SET-01 — src/app/lib/settingsSync.ts bekleyen değerleri önceleyip hatayı anahtar bazında ele alıyor. src/**tests**/app/lib/settingsSync.test.ts kota hatasından sonra silmeyi denetliyor.
- UI-02 — PdfToolbar.tsx yan grupları aramada inert yapıyor. Escape ve kapatma aynı odak geri yükleme yolunu kullanıyor. PdfToolbar.test.tsx bunu doğruluyor.
- PDF-04 — src/features/pdf/ui/components/usePdfSelectionMenu.ts kapanışta istek kimliğini geçersiz kılıyor ve geç yanıtları eliyor. src/**tests**/features/pdf/usePdfSelectionMenu.test.tsx üç senaryo içeriyor.
- UI-03 — PdfToolbar.tsx tetikleyici gizlendiğinde menüyü DOM ağacından çıkarıyor. PdfToolbar.test.tsx içinde açık menünün genişleme sonrası kapanması sınanıyor.
- APP-02 — Chrome profil kaydı geçici dosyayı koruyarak atomik değiştirmeyi en fazla üç kez deniyor. Hata sürerse mevcut temizlik ve hata iletimi çalışıyor.
