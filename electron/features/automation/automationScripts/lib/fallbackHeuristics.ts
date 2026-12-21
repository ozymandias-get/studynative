export const fallbackHeuristics = `    const isChatGptHost = () => {
        try {
            const h = (window.location.hostname || '').toLowerCase();
            return h === 'chatgpt.com' || h.endsWith('.chatgpt.com');
        } catch {
            return false;
        }
    };

    const isGeminiHost = () => {
        try {
            const h = (window.location.hostname || '').toLowerCase();
            return h === 'gemini.google.com' || h.endsWith('.gemini.google.com');
        } catch {
            return false;
        }
    };

    const __pickBottomScored = (candidates, sweepThreshold) => {
        if (candidates.length === 0) return null;
        const scored = candidates.map((el) => {
            const r = el.getBoundingClientRect();
            const area = r.width * r.height;
            const bottomScore = r.bottom + area * 1e-6;
            return { el, area, bottomScore };
        });
        scored.sort((a, b) => {
            if (Math.abs(a.bottomScore - b.bottomScore) > sweepThreshold) {
                return b.bottomScore - a.bottomScore;
            }
            return b.area - a.area;
        });
        return scored[0].el;
    };

    const __isFallbackCandidateVisible = (el, minWidth, minHeight, topMargin) => {
        if (!__isElementVisible(el, minWidth, minHeight)) return false;
        try {
            if (window.getComputedStyle(el).pointerEvents === 'none') return false;
        } catch (_) {}
        const r = el.getBoundingClientRect();
        return r.bottom >= -20 && r.top <= window.innerHeight + topMargin;
    };

    const __findQuickComposer = (selector, minWidth, minHeight, shouldExcludeBanner) => {
        try {
            const quick = document.querySelector(selector);
            if (!quick || !__isElementVisible(quick, minWidth, minHeight)) return null;
            if (quick.closest('header')) return null;
            if (shouldExcludeBanner && quick.closest('[role="banner"]')) return null;
            return quick;
        } catch (_) {
            return null;
        }
    };

    const __collectRankedComposerCandidates = (selectors, minWidth, minHeight) => {
        const vines = [];
        const roots = getSearchRoots();
        for (const root of roots) {
            try {
                for (const selector of selectors) {
                    root.querySelectorAll(selector).forEach((el) => vines.push(el));
                }
            } catch (_) {}
        }
        return uniqueElements(vines).filter((el) => {
            if (!el || !el.isConnected) return false;
            if (el.closest('header') || el.closest('[role="banner"]')) return false;
            if (el.closest('[data-testid="modal"]') || el.closest('[data-state="open"][role="dialog"]')) {
                return false;
            }
            if (el.getAttribute('aria-hidden') === 'true') return false;
            return __isFallbackCandidateVisible(el, minWidth, minHeight, 80);
        });
    };

    const __tryRankedComposerFallback = (options) => {
        if (!options.isHost()) return null;
        const quick = __findQuickComposer(
            options.quickSelector,
            options.quickMinWidth,
            options.quickMinHeight,
            options.quickExcludeBanner
        );
        if (quick) {
            return {
                element: quick,
                matchedSelector: options.knownPattern,
                strategy: 'heuristic'
            };
        }
        const candidates = __collectRankedComposerCandidates(
            options.searchSelectors,
            options.minWidth,
            options.minHeight
        );
        const picked = __pickBottomScored(candidates, 48);
        if (!picked) return null;
        return {
            element: picked,
            matchedSelector: options.fallbackSelector,
            strategy: 'heuristic'
        };
    };

    /**
     * Gems (/gems, özel Gem sohbetleri) ana /app arayüzünden farklı DOM kullanabiliyor.
     * Kayıtlı selektörler eşleşmezse alt bölgedeki composer’ı bul.
     */
    const tryGeminiComposerFallback = () => __tryRankedComposerFallback({
        isHost: isGeminiHost,
        quickSelector: 'rich-textarea textarea, div.ql-editor[role="textbox"], textarea[placeholder*="Message" i], textarea[placeholder*="Ask" i], textarea[placeholder*="Gemini" i]',
        quickMinWidth: 48,
        quickMinHeight: 12,
        quickExcludeBanner: true,
        knownPattern: 'gemini:known-pattern',
        searchSelectors: ['textarea', '[role="textbox"]', 'div[contenteditable="true"]'],
        minWidth: 48,
        minHeight: 12,
        fallbackSelector: 'gemini:composer-fallback'
    });

    const tryGeminiButtonFallback = () => {
        if (!isGeminiHost()) {
            return null;
        }

        const vines = [];
        try {
            document.querySelectorAll('button.send-button').forEach((el) => vines.push(el));
            document.querySelectorAll('button[aria-label*="Send" i]').forEach((el) => vines.push(el));
            document.querySelectorAll('button[aria-label*="Gönder" i]').forEach((el) => vines.push(el));
            document.querySelectorAll('[role="button"][aria-label*="Send" i]').forEach((el) => vines.push(el));
            document.querySelectorAll('button[data-testid*="send" i]').forEach((el) => vines.push(el));
        } catch {
        }

        const candidates = uniqueElements(vines).filter((el) => {
            if (!el || !el.isConnected) return false;
            if (el.closest('header') || el.closest('[role="banner"]')) return false;
            if (el.getAttribute('aria-disabled') === 'true') return false;
            return __isFallbackCandidateVisible(el, 8, 8, 120);
        });

        const picked = __pickBottomScored(candidates, 32);
        if (!picked) return null;
        return {
            element: picked,
            matchedSelector: 'gemini:button-fallback',
            strategy: 'heuristic'
        };
    };

    /**
     * Project / GPT /g/.../c/... routes sometimes use a different DOM than the main chat view.
     * Saved selectors may not match or may be ambiguous — pick the main bottom composer heuristically.
     */
    const tryChatGptComposerFallback = () => __tryRankedComposerFallback({
        isHost: isChatGptHost,
        // 2026-10-17 canlı chatgpt.com ölçümü (TR): #prompt-textarea YOK.
        // Composer girdisi artık:
        //   div.ProseMirror[role="textbox"][data-composer-markdown]
        // ve [data-composer-body] kabuğunun içinde duruyor. Eski liste bu
        // sayfada hiçbir şeye uymadığı için hızlı yol her seferinde
        // boşa düşüyor, aşağıdaki pahalı tarama devreye giriyordu.
        quickSelector: '[data-composer-body] [role="textbox"], div.ProseMirror[role="textbox"][data-composer-markdown], #prompt-textarea, textarea[placeholder*="Message" i], textarea[placeholder*="Ask" i], [data-testid="composer-input"]',
        quickMinWidth: 64,
        quickMinHeight: 14,
        quickExcludeBanner: false,
        knownPattern: 'chatgpt:known-pattern',
        searchSelectors: ['textarea', '[role="textbox"]'],
        minWidth: 64,
        minHeight: 14,
        fallbackSelector: 'chatgpt:composer-fallback'
    });
`
