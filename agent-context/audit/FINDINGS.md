# Doğrulanmış bulgular

- P2 PDF-01 — registerPdfPath beklerken sekme veya içerik değişimi istek sayacına yansımadığı için geç yanıt odağı geri alıyordu.
- P2 AI-01 — useAiSessionSleep sabit kimlikli işlevi izlediğinden pasif sitenin uyku muafiyeti değişince sayaç güncellenmiyordu.
- P2 APP-01 — initializeApp beklemelerinden sonra kapanış kontrolü eksikti. Kapanırken pencere veya zamanlayıcı başlayabiliyor, gecikmeli temizlik çalışabiliyordu.
- P3 TEST-01 — ToastContainer.test.tsx temizliği abone bileşenler hâlâ bağlıyken React act kapsamı dışında store güncelliyordu.
- P3 TEST-02 — Tooltip ve PlatformDetails klavye testlerindeki doğrudan focus çağrıları React güncellemelerini act dışında bırakıyordu.
- P2 PDF-02 — 400 ms içinde A, B, A sayfa güncellemelerinden sonra kapanışta Map ilk ekleme sırasıyla boşaldığı için son okunan belge B görünüyordu.
- P2 PDF-03 — POSIX mutlak yollarında dosya adındaki ters eğik çizginin klasör ayracına çevrilmesi, iki belgeyi tek sekmeye ve geçmiş kaydına indiriyordu.
- P2 UI-01 — Türkçe bölünmüş görünümde 584 px araç çubuğunda sabit kontroller arama alanını 0 px genişliğe sıkıştırdı. 643 px çubukta kalan 25 px de alanı kesti.
- P1 AI-02 — Kısmi teslimat işareti silinen taslak öğesinin geri alınmasıyla kayboluyor, aynı içeriğin yanlışlıkla tekrar gönderilmesine izin veriyordu.
- P2 SET-01 — Tek localStorage kota hatası sonraki tüm ayarları ve silme işaretlerini engelliyordu.
- P2 UI-02 — Arama katmanının arkasındaki düğmelere Tab ile gidilebiliyordu. Escape odağı belge gövdesine taşıyordu. UI-01 dar görünümün etki alanını genişletti.
- P2 PDF-04 — Eski doğrudan gönderimin başarısı yeni seçimin DOM aralığını silebiliyor, hata sonucu ise yeni gönderimi bekleme durumundan çıkarabiliyordu.
- P2 UI-03 — Açık araç menüsü bölme genişleyince kaybolan tetikleyicinin konumuna göre sol üstte kalıyordu. Electron ölçümünde (214, 116) konumundan (8, 8) konumuna sıçradı.
- P2 APP-02 — Geçici EPERM hatası Chrome profil dosyasının atomik olarak değiştirilmesini kesiyordu.
