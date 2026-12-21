// Injected search helpers for the automation runtime. This script is the
// runtime source of truth for selector escaping and matching.
import { MIN_AUTO_REPAIR_SCORE_GAP } from '../../../../../shared/selectorRepair/index.js'
import { fingerprintSearchHelpers } from './fingerprintSearchHelpers.js'

export const domSearchHelpers =
  `    /**
     * Escapes a string for use inside a CSS attribute value selector ("...").
     * Unlike CSS.escape (identifier escaping), this applies CSS string escaping
     * rules: backslash and double-quote must be escaped with a backslash.
     */
    const __escapeCssStr = (str) => {
        if (typeof str !== 'string') return '';
        return str
            .replace(/\\\\/g, '\\\\\\\\')
            .replace(/"/g, '\\\\"')
            .replace(/[\\u0000-\\u001F\\u007F]/g, (ch) => '\\\\' + ch.charCodeAt(0).toString(16) + ' ');
    };

    // Identifier escaping (ids, class tokens). CSS.escape is absent in some
    // injected runtimes (jsdom, restricted webviews), so fall back to a
    // codepoint escape instead of throwing on the whole fingerprint lookup.
    const __escapeCssIdentifier = (value) => {
        if (typeof value !== 'string') return '';
        if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
            return CSS.escape(value);
        }
        return value.replace(/[^a-zA-Z0-9_-]/g, (character) =>
            '\\\\' + character.charCodeAt(0).toString(16) + ' '
        );
    };

    const __isElementVisible = (element, minWidth, minHeight) => {
        if (!element || element.isConnected === false) return false;
        let rect;
        try {
            rect = element.getBoundingClientRect();
        } catch (_) {
            return false;
        }
        const minW = typeof minWidth === 'number' ? minWidth : 0;
        const minH = typeof minHeight === 'number' ? minHeight : 0;
        if (!(rect.width > 0 && rect.height > 0 && rect.width >= minW && rect.height >= minH)) {
            return false;
        }
        try {
            const style = window.getComputedStyle(element);
            if (style.visibility === 'hidden' || style.display === 'none') return false;
        } catch (_) {
            return false;
        }
        return true;
    };

    __installShadowRootRegistry();

    const getSearchRoots = () => {
        const roots = [document];
        const visitedShadowHosts = new Set();
        const visitedDocs = new Set([document]);
        const scanRoot = (root) => {
            let walker;
            try {
                walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
            } catch (err) {
                return;
            }
            let node = walker.nextNode();
            while (node) {
                const host = node;
                const shadowRoot = getShadowRootForHost(host);
                if (shadowRoot && !visitedShadowHosts.has(host)) {
                    visitedShadowHosts.add(host);
                    roots.push(shadowRoot);
                    scanRoot(shadowRoot);
                }
                const tag = (host.tagName || '').toLowerCase();
                if (tag === 'iframe' || tag === 'frame') {
                    let inner = null;
                    try { inner = host.contentDocument; } catch (err) { inner = null; }
                    if (inner && !visitedDocs.has(inner)) {
                        visitedDocs.add(inner);
                        roots.push(inner);
                        if (typeof __installShadowRootRegistryForWindow === 'function') {
                            try { __installShadowRootRegistryForWindow(host.contentWindow); } catch (err) {}
                        }
                        scanRoot(inner);
                    }
                }
                node = walker.nextNode();
            }
        };
        scanRoot(document);
        return roots;
    };

    const uniqueElements = (elements) => {
        const unique = [];
        const seen = new Set();
        for (const element of elements) {
            if (!element || seen.has(element)) continue;
            seen.add(element);
            unique.push(element);
        }
        return unique;
    };

    const pickPrimaryInputCandidate = (elements) => {
        const list = Array.isArray(elements) ? elements.filter((el) => el && el.isConnected) : [];
        if (list.length === 0) return null;
        if (list.length === 1) return list[0];
        const scored = list.map((el) => {
            const rect = el.getBoundingClientRect();
            const area = rect.width * rect.height;
            const isVisible = __isElementVisible(el);
            const role = (el.getAttribute && el.getAttribute('role')) || '';
            const preferBoost = role === 'textbox' ? 2 : 1;
            return { el, area, visible: isVisible, preferBoost };
        });
        const visibleCandidates = scored.filter((s) => s.visible);
        const pool = visibleCandidates.length > 0 ? visibleCandidates : scored;
        pool.sort((a, b) => {
            if (b.preferBoost !== a.preferBoost) return b.preferBoost - a.preferBoost;
            return b.area - a.area;
        });
        return pool[0].el;
    };

    /**
     * Minimum gap between the best and the runner-up fingerprint scores.
     *
     * Matches MIN_AUTO_REPAIR_SCORE_GAP from shared/selectorRepair — one
     * policy, not two scoring systems. Two elements this close cannot be told
     * apart, so the resolver must fail safe instead of trusting array order.
     */
    const __FINGERPRINT_MIN_GAP = ${MIN_AUTO_REPAIR_SCORE_GAP};

    const __FINGERPRINT_SEARCH_WEIGHTS = {
        ariaLabel: 40,
        text: 35,
        dataTestId: 30,
        name: 25,
        placeholder: 25,
        role: 10,
        classToken: 5
    };
    const __FINGERPRINT_CONFIDENCE_WEIGHTS = {
        ariaLabel: 50,
        text: 45,
        dataTestId: 40,
        name: 35,
        placeholder: 35,
        role: 0,
        classToken: 10
    };

    const __matchFingerprintAttributes = (element, fingerprint) => {
        const al = (element.getAttribute && element.getAttribute('aria-label')) || '';
        const text = (element.innerText || element.textContent || '').trim();
        const tid = (element.getAttribute && (element.getAttribute('data-testid') || element.getAttribute('data-test-id'))) || '';
        const name = (element.getAttribute && element.getAttribute('name')) || '';
        const ph = (element.getAttribute && element.getAttribute('placeholder')) || '';
        const role = (element.getAttribute && element.getAttribute('role')) || '';
        let classTokenCount = 0;
        if (fingerprint.classTokens && fingerprint.classTokens.length > 0 && element.classList) {
            classTokenCount = fingerprint.classTokens.filter((t) => element.classList.contains(t)).length;
        }
        return {
            ariaLabel: Boolean(fingerprint.ariaLabel && al && al.toLowerCase() === fingerprint.ariaLabel.toLowerCase()),
            text: Boolean(fingerprint.text && text && text.toLowerCase() === fingerprint.text.toLowerCase()),
            dataTestId: Boolean(fingerprint.dataTestId && tid && tid === fingerprint.dataTestId),
            name: Boolean(fingerprint.name && name && name === fingerprint.name),
            placeholder: Boolean(fingerprint.placeholder && ph && ph === fingerprint.placeholder),
            role: Boolean(fingerprint.role && role && role === fingerprint.role),
            classTokenCount
        };
    };

    const __scoreFingerprintAttributes = (element, fingerprint, weights) => {
        const matched = __matchFingerprintAttributes(element, fingerprint);
        return (matched.ariaLabel ? weights.ariaLabel : 0)
            + (matched.text ? weights.text : 0)
            + (matched.dataTestId ? weights.dataTestId : 0)
            + (matched.name ? weights.name : 0)
            + (matched.placeholder ? weights.placeholder : 0)
            + (matched.role ? weights.role : 0)
            + (matched.classTokenCount * weights.classToken);
    };

    /**
     * Checks how well an element matches a fingerprint's key attributes.
     * Higher score = better match.
     */
    const __fingerprintMatchScore = (element, fingerprint) => {
        if (!fingerprint || !element) return 0;
        if (element.nodeType && element.nodeType !== 1) return 0;
        if (element.isConnected === false) return 0;
        return __scoreFingerprintAttributes(element, fingerprint, __FINGERPRINT_SEARCH_WEIGHTS);
    };

    const findUniqueSelectorMatch = (selector, fingerprint) => {
        let directMatches = [];
        let allMatches = [];
        try {
            const roots = getSearchRoots();
            directMatches = uniqueElements(Array.from(document.querySelectorAll(selector)));
            allMatches = uniqueElements(roots.flatMap((root) => Array.from(root.querySelectorAll(selector))));
        } catch (_) {
            return {
                element: null,
                matchedSelector: null,
                strategy: 'none'
            };
        }

        if (allMatches.length === 0) {
            return {
                element: null,
                matchedSelector: null,
                strategy: 'none'
            };
        }

        if (allMatches.length === 1) {
            const element = allMatches[0];
            const strategy = directMatches.includes(element) ? 'direct' : 'recursive';
            return {
                element,
                matchedSelector: selector,
                strategy
            };
        }

        if (fingerprint) {
            let bestCandidate = null;
            let bestScore = 0;
            let runnerUpScore = 0;
            for (const candidate of allMatches) {
                const score = __fingerprintMatchScore(candidate, fingerprint);
                if (score > bestScore) {
                    runnerUpScore = bestScore;
                    bestScore = score;
                    bestCandidate = candidate;
                } else if (score > runnerUpScore) {
                    runnerUpScore = score;
                }
            }
            // Target integrity: a high score is not enough when the runner-up
            // is nearly identical (duplicate ids, repeated test ids, twin
            // composers). Below the gap the choice would be array order, so
            // fall through to the safe paths instead of trusting the first.
            if (bestCandidate && bestScore > 20 && (bestScore - runnerUpScore) >= __FINGERPRINT_MIN_GAP) {
                const strategy = directMatches.includes(bestCandidate) ? 'direct' : 'recursive';
                return {
                    element: bestCandidate,
                    matchedSelector: selector,
                    strategy,
                    scoreGap: bestScore - runnerUpScore
                };
            }
        }

        // Target integrity: the area-based pick is a legacy best-effort for
        // lookups WITHOUT a fingerprint (old configs). When a fingerprint
        // exists but could not distinguish the matches (gap failure above),
        // picking the largest would override identity evidence with a guess —
        // fall through to the visible-singleton check / safe failure instead.
        if (AMBIGUOUS_SELECTOR_BEHAVIOR === 'pick' && !fingerprint) {
            const picked = pickPrimaryInputCandidate(allMatches);
            if (picked) {
                const strategy = directMatches.includes(picked) ? 'direct' : 'recursive';
                return {
                    element: picked,
                    matchedSelector: selector,
                    strategy
                };
            }
        }

        const visibleMatches = allMatches.filter((el) => __isElementVisible(el));

        if (visibleMatches.length === 1) {
            const element = visibleMatches[0];
            const strategy = directMatches.includes(element) ? 'direct' : 'recursive';
            return {
                element,
                matchedSelector: selector,
                strategy
            };
        }

        return {
            element: null,
            matchedSelector: null,
            strategy: 'none'
        };
    };

    const matchesClassTokens = (element, classTokens) => {
        if (!Array.isArray(classTokens) || classTokens.length === 0) {
            return true;
        }

        return classTokens.every((token) => element.classList && element.classList.contains(token));
    };

    const findUniqueInRoot = (root, selector) => {
        try {
            const matches = uniqueElements(Array.from(root.querySelectorAll(selector)));
            return matches.length === 1 ? matches[0] : null;
        } catch (_) {
            return null;
        }
    };

    const findRootFromHostChain = (hostChain) => {
        if (!Array.isArray(hostChain) || hostChain.length === 0) {
            return document;
        }

        let currentRoot = document;
        for (const host of hostChain) {
            if (!host || typeof host.selector !== 'string') {
                return null;
            }

            const hostElement = findUniqueInRoot(currentRoot, host.selector);
            if (!hostElement) {
                return null;
            }
            // Closed roots are absent from the shadowRoot property; the
            // attachShadow registry is the only way to recover them.
            const shadowRoot = getShadowRootForHost(hostElement);
            if (!shadowRoot) {
                return null;
            }

            currentRoot = shadowRoot;
        }

        return currentRoot;
    };

    const findUniqueElementByPredicate = (root, tag, predicate) => {
        const selector = tag && tag !== '*' ? tag : '*';
        const matches = uniqueElements(Array.from(root.querySelectorAll(selector)).filter(predicate));
        return matches.length === 1 ? matches[0] : null;
    };

` +
  fingerprintSearchHelpers +
  `\n`
