/**
 * Attachment stem extraction shared by the renderer file-name normalization and
 * the injected attachment-check script. A site may rewrite a file's extension
 * or add a copy suffix, so matching is done on the stable stem.
 */
export function extractAttachmentStems(value: string): string[] {
  const stems: string[] = []
  const pattern = /([^\s/\\]+?)\.([a-z0-9]{1,8})(?=[\s)\].,;:]|$)/gi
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
