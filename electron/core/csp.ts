import crypto from 'crypto'

export function generateCspNonce(): string {
  return crypto.randomBytes(16).toString('base64')
}

const SAFE_CSP_NONCE_PATTERN = /^[A-Za-z0-9+/=_-]+$/

function buildCsp(scriptSrc: string, styleSrc: string): string {
  return [
    "default-src 'self' blob: local-pdf:",
    `script-src ${scriptSrc}`,
    `style-src ${styleSrc}`,
    "font-src 'self'",
    "frame-src 'none'",
    'child-src blob:',
    "worker-src 'self' blob:",
    "img-src 'self' data: blob:",
    // connect-src keeps blob/local-pdf for the PDF pipeline.
    "connect-src 'self' blob: local-pdf:",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'"
  ].join('; ')
}

export function getStrictCsp(nonce: string): string {
  if (typeof nonce !== 'string' || !SAFE_CSP_NONCE_PATTERN.test(nonce)) {
    throw new Error('Invalid CSP nonce')
  }
  return buildCsp(`'self' 'nonce-${nonce}' 'wasm-unsafe-eval'`, `'self' 'nonce-${nonce}'`)
}

export function getDevCsp(): string {
  return buildCsp("'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:", "'self' 'unsafe-inline'")
}
