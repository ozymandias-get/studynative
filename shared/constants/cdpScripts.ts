import { CDP_COMPOSER_TAG_ATTRIBUTE, COMPOSER_CONTAINER_SELECTORS } from './composerSelectors.js'

const CDP_COMPOSER_SCOPE_SELECTORS = COMPOSER_CONTAINER_SELECTORS.join(', ')

const CDP_ATTACHMENT_SELECTOR =
  'img[src^="blob:"], img[src^="data:"], [data-testid*="attachment" i], [class*="attachment" i], [data-attachment]'

export const COMPOSER_TOKEN_PATTERN = /^[A-Za-z0-9-]{8,64}$/
export const COMPOSER_NODE_ID_PATTERN = /^[A-Za-z0-9-]{8,80}$/

/**
 * Paylaşılan derin DOM gezgini: `visit(root)` önce verilen `selector`i arar,
 * sonra açık ShadowRoot'ları ve aynı kökenli iframe'leri tarar. Kapalı veya
 * cross-origin çerçeve erişim hataları yutulur. Gömen betik `selector`
 * değişkenini bundan önce tanımlamalıdır.
 */
export const CDP_DEEP_QUERY_VISIT_FN = `const visit = (root) => {
  try { const direct = root.querySelector(selector); if (direct) return direct; } catch (_) {}
  let nodes = [];
  try { nodes = root.querySelectorAll('*'); } catch (_) { return null; }
  for (let i = 0; i < nodes.length; i++) {
    const shadowRoot = nodes[i].shadowRoot;
    if (shadowRoot) { const found = visit(shadowRoot); if (found) return found; }
  }
  let frames = [];
  try { frames = root.querySelectorAll('iframe, frame'); } catch (_) {}
  for (let j = 0; j < frames.length; j++) {
    let innerDoc = null;
    try { innerDoc = frames[j].contentDocument; } catch (_) {}
    if (innerDoc) { const found = visit(innerDoc); if (found) return found; }
  }
  return null;
};`

export function buildComposerContinuityScript(composerNodeId: string): string {
  return `(() => { const __studynativeContinuityCheck = true; void __studynativeContinuityCheck; const attribute = 'data-studynative-cdp-node'; const value = ${JSON.stringify(composerNodeId)}; const selector = '[' + attribute + '="' + value + '"]'; ${CDP_DEEP_QUERY_VISIT_FN} const el = visit(document); return Boolean(el && el.isConnected); })()`
}

export function buildClearComposerTagScript(
  composerToken: string,
  composerNodeId?: string | null
): string {
  return `(() => {
    const attribute = ${JSON.stringify(CDP_COMPOSER_TAG_ATTRIBUTE)};
    const visited = new Set();
    const clearRoot = (root) => {
      if (!root || visited.has(root)) return;
      visited.add(root);
      try {
        root.querySelectorAll('[' + attribute + '="' + ${JSON.stringify(composerToken)} + '"]')
          .forEach((node) => node.removeAttribute(attribute));
      } catch (_) {}
      ${composerNodeId ? `try { root.querySelectorAll('[data-studynative-cdp-node="' + ${JSON.stringify(composerNodeId)} + '"]').forEach((node) => node.removeAttribute('data-studynative-cdp-node')); } catch (_) {}` : ''}
      let nodes = [];
      try { nodes = root.querySelectorAll('*'); } catch (_) { return; }
      for (let i = 0; i < nodes.length; i++) {
        if (nodes[i].shadowRoot) clearRoot(nodes[i].shadowRoot);
      }
      let frames = [];
      try { frames = root.querySelectorAll('iframe, frame'); } catch (_) {}
      for (let j = 0; j < frames.length; j++) {
        let innerDoc = null;
        try { innerDoc = frames[j].contentDocument; } catch (_) {}
        if (innerDoc) clearRoot(innerDoc);
      }
    };
    clearRoot(document);
    return true;
  })()`
}

export function buildAttachmentCheckScript(params: {
  stems: string[]
  blobOnlyCount: number
  unclassifiedCount: number
  composerNodeId: string
}): string {
  const { stems, blobOnlyCount, unclassifiedCount, composerNodeId } = params
  return `(() => {
    const __studynativeAttachmentCheck = true;
    void __studynativeAttachmentCheck;
    const names = ${JSON.stringify(stems)};
    const expectedBlobCount = ${JSON.stringify(Math.max(0, blobOnlyCount))};
    const expectedMinimumAttachments = ${JSON.stringify(Math.max(0, unclassifiedCount))};
    const node = document.querySelector('[data-studynative-cdp-node="' + ${JSON.stringify(composerNodeId)} + '"]');
    const selector = '[data-studynative-cdp-node="' + ${JSON.stringify(composerNodeId)} + '"]';
    ${CDP_DEEP_QUERY_VISIT_FN}
    const resolvedNode = node || visit(document);
    if (!resolvedNode) return false;
    const attachmentSelector = ${JSON.stringify(CDP_ATTACHMENT_SELECTOR)};
    const containers = ${JSON.stringify(CDP_COMPOSER_SCOPE_SELECTORS)};
    const isDocumentRoot = (candidate) =>
      !candidate || candidate === document.body || candidate === document.documentElement;
    // CDP görsel motoruyla aynı sınır: en yakın composer kapsayıcısı ile
    // formun dıştaki ucu. Belge köküne asla taşınmaz.
    const boundaryScopeFor = (rootEl) => {
      if (!rootEl) return null;
      try {
        const container = rootEl.closest(containers);
        const form = rootEl.closest('form');
        const c = container && !isDocumentRoot(container) ? container : null;
        const f = form && !isDocumentRoot(form) ? form : null;
        if (c && f) return c.contains(f) ? c : f;
        if (c || f) return c || f;
        return rootEl.parentElement && !isDocumentRoot(rootEl.parentElement)
          ? rootEl.parentElement
          : null;
      } catch (_) { return null; }
    };
    const scope = boundaryScopeFor(resolvedNode);
    if (!scope) return false;
    const nodes = Array.from(scope.querySelectorAll(attachmentSelector));
    if (!nodes.length) return false;
    const nodeSet = new Set(nodes);
    // Yalnızca en dıştaki ek kökleri; iç önizleme/kaldırma düğümleri ayrı
    // kanıt üretmez.
    const roots = nodes.filter((candidate) => {
      let parent = candidate.parentElement;
      while (parent && parent !== scope) {
        if (nodeSet.has(parent)) return false;
        parent = parent.parentElement;
      }
      return true;
    });
    const isControl = (el) => {
      try {
        return el.matches('button, [role="button"], a[href], input, select, textarea');
      } catch (_) { return false; }
    };
    // Yardımcı kaynağı bilerek sabit metin: main process allowlist'i bu betiği
    // baştan üretip birebir karşılaştırır; fonksiyonun toString() çıktısı
    // renderer (Vite/esbuild) ile main (tsc) derleyicilerinde farklı girinti
    // üretir ve betik allowlist'te reddedilirdi.
    const fileStems = (value) => {
      const stems = [];
      const pattern = /([^\\s/\\\\]+?)(?:\\s*\\(\\d+\\))?\\.([a-z0-9]{1,8})(?=[\\s)\\].,;:]|$)/gi;
      const text = String(value || '');
      let match;
      while ((match = pattern.exec(text))) {
        const stem = match[1].replace(/\\(\\d+\\)$/, '').toLowerCase();
        if (stem.length >= 6 && /[a-z]/i.test(stem)) stems.push(stem);
      }
      return stems;
    };
    const labelOf = (el) => {
      let dataText = '';
      try { dataText = Object.values(el.dataset || {}).join(' '); } catch (_) {}
      return [
        el.getAttribute('alt') || '',
        el.getAttribute('title') || '',
        el.getAttribute('aria-label') || '',
        dataText,
        el.textContent || ''
      ].join(' ');
    };
    // Bir kontrol (örn. "ekini kaldır" düğmesi) yalnızca kendi etiketi tam
    // olarak dosya adından oluşuyorsa gerçek ek çipi sayılabilir; eylem
    // metni taşıyan ikon-only kontrol kanıt değildir. Görünür metni olan
    // kontrol gerçek etiket çipidir (dosya adı + boyut/tür olabilir).
    const isActionControl = (el, text, foundStems) => {
      if (!isControl(el)) return false;
      if (!foundStems.length) return true;
      if (String(el.textContent || '').trim().length > 0) return false;
      const remainder = String(text || '').replace(
        /([^\\s/\\\\]+?)(?:\\s*\\(\\d+\\))?\\.([a-z0-9]{1,8})(?=[\\s)\\].,;:]|$)/gi,
        ' '
      );
      return /[a-z]/i.test(remainder);
    };
    const collectRootStems = (root) => {
      const found = new Set();
      const ownText = labelOf(root);
      const ownStems = fileStems(ownText);
      if (ownStems.length && !isActionControl(root, ownText, ownStems)) {
        for (const stem of ownStems) found.add(stem);
      }
      let scanned = 0;
      for (const el of root.querySelectorAll('*')) {
        if (++scanned > 500) break;
        if (isControl(el)) continue;
        for (const stem of fileStems(labelOf(el))) found.add(stem);
      }
      return found;
    };
    const hasBlobImage = (root) => {
      try {
        return (
          root.matches('img[src^="blob:"], img[src^="data:"]') ||
          Boolean(root.querySelector('img[src^="blob:"], img[src^="data:"]'))
        );
      } catch (_) {
        return false;
      }
    };
    const available = new Set();
    let blobPreviewCount = 0;
    for (const root of roots) {
      const rootStems = collectRootStems(root);
      for (const stem of rootStems) available.add(stem);
      if (rootStems.size === 0 && hasBlobImage(root)) blobPreviewCount += 1;
    }
    const allNamedPresent = names.every((name) => available.has(name));
    return allNamedPresent && blobPreviewCount >= expectedBlobCount && roots.length >= expectedMinimumAttachments;
  })()`
}

export function parseStringLiteral(literal: string): string | null {
  try {
    const value: unknown = JSON.parse(literal)
    return typeof value === 'string' ? value : null
  } catch {
    return null
  }
}

export function isAllowedClearComposerTagScript(script: string): boolean {
  const tokenMatch = /\('\[\' \+ attribute \+ '="\' \+ ("(?:\\.|[^"\\])*") \+ '"\]'\)/.exec(script)
  if (!tokenMatch) return false
  const token = parseStringLiteral(tokenMatch[1])
  if (!token || !COMPOSER_TOKEN_PATTERN.test(token)) return false
  const nodeMatches = [
    ...script.matchAll(
      /\.querySelectorAll\('\[data-studynative-cdp-node="' \+ ("(?:\\.|[^"\\])*") \+ '"\]'\)/g
    )
  ]
  if (nodeMatches.length > 1) return false
  let nodeId: string | null = null
  if (nodeMatches.length === 1) {
    nodeId = parseStringLiteral(nodeMatches[0][1])
    if (!nodeId || !COMPOSER_NODE_ID_PATTERN.test(nodeId)) return false
  }
  return script === buildClearComposerTagScript(token, nodeId)
}

export function isAllowedAttachmentCheckScript(script: string): boolean {
  const match =
    /^\(\(\) => \{\n    const __studynativeAttachmentCheck = true;\n    void __studynativeAttachmentCheck;\n    const names = (.+);\n    const expectedBlobCount = (\d+);\n    const expectedMinimumAttachments = (\d+);\n    const node = document\.querySelector\('\[data-studynative-cdp-node="' \+ ("(?:\\.|[^"\\])*") \+ '"\]'\);\n/.exec(
      script
    )
  if (!match) return false
  const nodeId = parseStringLiteral(match[4])
  if (!nodeId || !COMPOSER_NODE_ID_PATTERN.test(nodeId)) return false
  let stems: unknown
  try {
    stems = JSON.parse(match[1])
  } catch {
    return false
  }
  if (!Array.isArray(stems) || !stems.every((stem) => typeof stem === 'string')) {
    return false
  }
  const blobOnlyCount = Number(match[2])
  const unclassifiedCount = Number(match[3])
  if (
    !Number.isSafeInteger(blobOnlyCount) ||
    !Number.isSafeInteger(unclassifiedCount) ||
    blobOnlyCount < 0 ||
    unclassifiedCount < 0
  ) {
    return false
  }
  return (
    script ===
    buildAttachmentCheckScript({
      stems,
      blobOnlyCount,
      unclassifiedCount,
      composerNodeId: nodeId
    })
  )
}
