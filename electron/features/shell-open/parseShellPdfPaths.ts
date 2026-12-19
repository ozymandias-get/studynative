import path from 'path'

/**
 * Windows "StudyNative ile Aç" (sağ tık) akışı için argv ayrıştırıcı.
 *
 * Explorer, seçili her PDF için uygulamayı `"...StudyNative.exe" "%1"`
 * komutuyla başlatır. Bu fonksiyon process.argv içinden gerçek PDF
 * dosyalarını ayıklar; Electron/dev bayraklarını ve kurulum
 * argümanlarını (squirrel, --*) eler.
 *
 * Saf (pure) tutuldu: dosya varlık kontrolü opsiyonel `existsSync`
 * enjeksiyonuyla yapılır, böylece birim testlerde fs mock'lanabilir.
 */

const IGNORED_EXACT = new Set(['.', './', '.\\'])
const MAX_OBSERVED_SHELL_PDF_PATHS = 128
const observedShellPdfPaths = new Set<string>()

function isWindowsAbsolutePath(candidate: string): boolean {
  return /^[a-zA-Z]:[\\/]/u.test(candidate) || candidate.startsWith('\\\\')
}

function normalizePathKey(candidate: string): string {
  if (process.platform === 'win32') {
    return path.resolve(candidate).toLowerCase()
  }
  // Shell-open arguments are Windows paths even when the test suite runs on
  // Linux CI; normalize them with the Windows path rules and case-folding so
  // `C:\a.pdf` and `C:\A.PDF` still deduplicate off-Windows.
  if (isWindowsAbsolutePath(candidate)) {
    return path.win32.normalize(candidate).toLowerCase()
  }
  return path.resolve(candidate)
}

function rememberObservedShellPdfPath(filePath: string): void {
  const key = normalizePathKey(filePath)
  observedShellPdfPaths.delete(key)
  observedShellPdfPaths.add(key)
  while (observedShellPdfPaths.size > MAX_OBSERVED_SHELL_PDF_PATHS) {
    const oldest = observedShellPdfPaths.values().next().value
    if (typeof oldest !== 'string') break
    observedShellPdfPaths.delete(oldest)
  }
}

/**
 * Whether the main process itself observed this PDF path in the launch argv
 * (Explorer "Open with" / shell-open flow) or another process argv delivery.
 * The PDF IPC handler consults this as main-process evidence before granting
 * session read access to a renderer-supplied path.
 */
export function isShellObservedPdfPath(filePath: string): boolean {
  if (!filePath) return false
  return observedShellPdfPaths.has(normalizePathKey(filePath))
}

function stripQuotes(raw: string): string {
  const trimmed = raw.trim()
  if (trimmed.length >= 2) {
    const first = trimmed[0]
    const last = trimmed[trimmed.length - 1]
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return trimmed.slice(1, -1).trim()
    }
  }
  return trimmed
}

export function isPdfPath(candidate: string): boolean {
  return path.extname(candidate).toLowerCase() === '.pdf'
}

function isIgnorableArg(arg: string): boolean {
  if (!arg) return true
  if (arg.startsWith('--')) return true
  // A single-dash argument is only a flag when it does not name a PDF file:
  // a real file such as `-report.pdf` must still open.
  if (arg.startsWith('-') && !isPdfPath(arg)) return true
  if (IGNORED_EXACT.has(arg)) return true
  // Electron dev: `electron . "file.pdf"` → proje dizini argümanı elenir.
  if (normalizePathKey(arg) === normalizePathKey(process.cwd())) return true
  // squirrel.windows kurulum/kaldırma bayrakları
  if (arg.startsWith('--squirrel')) return true
  // Dev server URL'leri vb.
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(arg)) return true
  return false
}

export interface ParseShellPdfOptions {
  existsSync?: (filePath: string) => boolean
}

/**
 * argv dizisinden PDF dosya yollarını çıkarır.
 * - argv[0] (çalıştırılabilir yol) her zaman atlanır.
 * - Tırnaklı yollar temizlenir, tekrarlar elenir.
 * - `existsSync` verilirse var olmayan dosyalar elenir.
 */
export function extractShellPdfPaths(
  argv: readonly string[],
  options: ParseShellPdfOptions = {}
): string[] {
  const { existsSync } = options
  const seen = new Set<string>()
  const result: string[] = []

  const args = argv.slice(1)
  for (const raw of args) {
    const cleaned = stripQuotes(raw)
    if (isIgnorableArg(cleaned)) continue
    if (!isPdfPath(cleaned)) continue
    if (existsSync) {
      try {
        if (!existsSync(cleaned)) continue
      } catch {
        continue
      }
    }
    const key = normalizePathKey(cleaned)
    if (seen.has(key)) continue
    seen.add(key)
    rememberObservedShellPdfPath(cleaned)
    result.push(cleaned)
  }

  return result
}
