/**
 * Selector rules shared by the host-side scripts and the injected
 * `siteStrategyRuntime`. The runtime consumes these rule tables; the
 * host-side DOM/registry shadow copy was removed so the injected runtime
 * stays the single implementation.
 */

export const SELECTOR_INPUT_RULES: ReadonlyArray<{
  selector: string
  /** Minimum genişlik (px) — küçük olanlar "header" olarak değerlendirilir */
  minWidth: number
  /** Minimum yükseklik (px) */
  minHeight: number
}> = [
  { selector: 'textarea', minWidth: 64, minHeight: 14 },
  { selector: 'div[contenteditable="true"]', minWidth: 64, minHeight: 14 },
  { selector: '.ProseMirror', minWidth: 64, minHeight: 14 },
  { selector: '[data-placeholder]', minWidth: 64, minHeight: 14 },
  { selector: '[role="textbox"]', minWidth: 48, minHeight: 12 },
  { selector: '#chat-input', minWidth: 48, minHeight: 12 },
  { selector: '.chat-input textarea', minWidth: 48, minHeight: 12 },
  { selector: '.input-area', minWidth: 48, minHeight: 12 },
  { selector: '.input-area textarea', minWidth: 48, minHeight: 12 },
  { selector: '.chat-input', minWidth: 48, minHeight: 12 }
]

export const SELECTOR_BUTTON_RULES: ReadonlyArray<string> = [
  // 2026-10-17 canlı chatgpt.com ölçümü (TR dil, hem composer boşken hem
  // metin yazılıyken): sayfadaki TEK `button[type="submit"]` gönder düğmesi
  // ("Gönder"). Dile bağlı değil, kültürel stille değişmiyor ve composer'daki
  // dikte düğmesinden ayrışıyor. Bu yüzden birinci sırada.
  //
  // Ölçülen eski composer kancası canlı sayfada yok; ölü varsayım kural
  // listesinden kaldırıldı. Tek kararlı kanca `type="submit"`.
  'button[type="submit"]',
  'button[data-action="send"]',
  '[role="button"][aria-label*="Send" i]',
  'button.send-btn',
  'button[aria-label*="Send" i]',
  'button[aria-label*="Gönder" i]',
  // Kapsamsız kural yalnızca buton kapsamlı ikizlerinin ALTINDA durmalı: aria-label
  // her elemanda geçerli olduğu için, aksi halde sayfadaki herhangi bir
  // "Send ..." etiketli <span>/<div> gerçek gönder butonunu gölgeler.
  '[aria-label*="Send" i]',
  '[role="button"][aria-label*="Gönder" i]',
  'button[data-testid*="send" i]',
  '.send-btn'
]

/**
 * Ses/dikte düğmelerinin DİLE BAĞLI etiketleri.
 *
 * Ölçüm (canlı chatgpt.com, TR): composer içindeki dikte düğmesinin
 * `data-start-dictation` **ya da benzeri bir data özniteliği YOK**.
 * Tam öznitelik listesi: `type="button"`, `class`, `aria-busy="false"`,
 * `aria-label="Dikte et"`. Yani öznitelik listesi bu düğmeye karşı sessizce
 * geçiyordu ve düğme gönder düğmesi sanılıyordu — tıklamak mesajı değil
 * dikteyi başlatıyordu.
 *
 * Aynı yerde bir de `aria-label="Sesli iletişimi başlat"` (EN: "Start voice
 * conversation") var; o da 36×36 ve gönder düğmesiyle aynı yerde duruyor.
 *
 * Etiket dile bağlı olduğu için bu bir "kanıt" değil "güvenli red" kuralıdır:
 * yanlış red yalnızca bir tur daha bekletir, yanlış kabul ise mesajı yanlış
 * yere gönderir. "Gönder"/"Send" bu kalıplarla çakışmaz.
 */
export const VOICE_CONTROL_LABEL_PATTERN =
  /(^|\s|-|_)(mikrofon|sesli|dikte|konuş|konus|mic|dictate|dictation|voice|speak|talk|record|recording|transcribe|transcription)(\s|-|_|$)/i
