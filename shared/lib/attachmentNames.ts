/**
 * Attachment stem extraction for renderer file-name normalization. A site may
 * rewrite a file's extension or add a copy suffix, so matching is done on the
 * stable stem. The injected attachment-check script keeps an inline literal
 * copy: the main-process allowlist rebuilds that script verbatim, and function
 * source text differs between the renderer and main build toolchains.
 */
export function extractAttachmentStems(value: string): string[] {
  const stems: string[] = []
  const pattern = /([^\s/\\]+?)(?:\s*\(\d+\))?\.([a-z0-9]{1,8})(?=[\s)\].,;:]|$)/gi
  const text = String(value || '')
  let match: RegExpExecArray | null
  while ((match = pattern.exec(text))) {
    const stem = match[1].replace(/\(\d+\)$/, '').toLowerCase()
    if (stem.length >= 6 && /[a-z]/i.test(stem)) stems.push(stem)
  }
  return stems
}

export function attachmentFileStem(name: string): string {
  const base = name.trim().replaceAll('\\', '/').split('/').at(-1) ?? ''
  return extractAttachmentStems(base)[0] ?? ''
}
