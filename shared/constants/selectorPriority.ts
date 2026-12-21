/**
 * Canonical selector priority table and classification rules.
 *
 * Shared by the host-side ingest/evidence policy and the injected selector
 * runtime so stored candidate order matches the runtime's lookup order.
 */
export const SELECTOR_PRIORITY = {
  id: 100,
  dataTestId: 90,
  ariaLabel: 75,
  role: 65,
  name: 60,
  placeholder: 50,
  type: 45,
  contentEditable: 40,
  tagClass: 25,
  tagNth: 10,
  fingerprint: 110,
  fallback: 0
} as const

export type SelectorPriorityCategory = keyof typeof SELECTOR_PRIORITY

export interface SelectorPriorityRule {
  category: Exclude<SelectorPriorityCategory, 'fallback'>
  pattern: string
}

export const SELECTOR_PRIORITY_RULES: ReadonlyArray<SelectorPriorityRule> = [
  { category: 'id', pattern: '^#[^\\s>+~\\[\\]]+$' },
  { category: 'dataTestId', pattern: '\\[(?:data-testid|data-test-id)\\s*=' },
  { category: 'dataTestId', pattern: '\\[(?:data-cy|data-qa)\\b' },
  { category: 'ariaLabel', pattern: '\\[aria-label\\s*=' },
  { category: 'role', pattern: '\\[role\\s*=' },
  { category: 'name', pattern: '\\[name\\s*=' },
  { category: 'placeholder', pattern: '\\[placeholder\\s*=' },
  { category: 'type', pattern: '\\[type\\s*=' },
  { category: 'name', pattern: '\\[title\\s*=' },
  { category: 'contentEditable', pattern: '\\[contenteditable' },
  { category: 'tagClass', pattern: '^\\w+\\.[\\w.-]+|^\\w+\\[class\\*=' },
  { category: 'tagNth', pattern: ':nth-child\\(' },
  { category: 'fingerprint', pattern: '^fingerprint:' }
]

const compiledRules = SELECTOR_PRIORITY_RULES.map((rule) => ({
  category: rule.category,
  regex: new RegExp(rule.pattern)
}))

export function classifySelectorPriority(selector: string): SelectorPriorityCategory {
  const normalized = selector.trim()
  if (!normalized) return 'fallback'
  for (const rule of compiledRules) {
    if (rule.regex.test(normalized)) return rule.category
  }
  return 'fallback'
}

export function selectorPriorityOf(selector: string): number {
  return SELECTOR_PRIORITY[classifySelectorPriority(selector)]
}
