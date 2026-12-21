export const confidenceScoring = `    const CONFIDENCE_THRESHOLD_HIGH = 70;
    const CONFIDENCE_THRESHOLD_MEDIUM = 40;

    const computeConfidenceScore = (candidate, kind, config) => {
        if (!candidate || !candidate.element) return { score: 0, level: 'low' };

        const el = candidate.element;
        let score = 0;

        const role = (el.getAttribute && el.getAttribute('role')) || '';
        const ariaLabel = (el.getAttribute && el.getAttribute('aria-label')) || '';
        const placeholder = (el.getAttribute && el.getAttribute('placeholder')) || '';
        const type = (el.getAttribute && el.getAttribute('type')) || '';
        const tag = (el.tagName || '').toLowerCase();
        const isContentEditable = el.isContentEditable || el.getAttribute('contenteditable') === 'true';

        const selectors = uniqueStrings(kind === 'input' ? config.input.selectors : config.button.selectors);
        const primarySelector = selectors[0] || '';

        // Fingerprint-based scoring: if the element matches the saved
        // fingerprint's key attributes, give a strong boost. This is the
        // most reliable signal for picking the RIGHT element when multiple
        // candidates share the same selector or semantic pattern.
        const lookup = kind === 'input' ? config.input : config.button;
        const matchedSelector = candidate && candidate.matchedSelector;
        const fingerprint = __resolveLookupFingerprint(lookup, matchedSelector);
        if (fingerprint && el) {
            score += __scoreFingerprintAttributes(el, fingerprint, __FINGERPRINT_CONFIDENCE_WEIGHTS);
        }

        let isInert = false;
        try { isInert = Boolean(el.closest && el.closest('[inert]')); } catch (_) { isInert = false; }
        const isPassiveControl = isInert
            || el.disabled === true
            || el.readOnly === true
            || (typeof el.getAttribute === 'function' && (
                el.getAttribute('disabled') !== null
                || el.getAttribute('aria-disabled') === 'true'
            ));

        if (kind === 'button') {
            const sendPatterns = ['send', 'gönder', 'gonder', 'submit', 'reply'];
            const ariaLower = ariaLabel.toLowerCase();
            const hasSendPattern = sendPatterns.some(p => ariaLower.includes(p));
            if (hasSendPattern) score += 30;

            const title = (el.getAttribute('title') || '').toLowerCase();
            if (sendPatterns.some(p => title.includes(p))) score += 20;

            const testId = (el.getAttribute('data-testid') || el.getAttribute('data-test-id') || '').toLowerCase();
            if (sendPatterns.some(p => testId.includes(p))) score += 25;

            if (!isPassiveControl && (role === 'button' || tag === 'button' || tag === 'input' && type === 'submit')) score += 20;

            if (candidate.matchedSelector && primarySelector && candidate.matchedSelector === primarySelector) score += 15;
        } else {
            const inputPatterns = ['message', 'ask', 'prompt', 'type', 'yaz', 'sor'];
            const ariaLower = ariaLabel.toLowerCase();
            const placeholderLower = placeholder.toLowerCase();
            const hasInputPattern = inputPatterns.some(p => ariaLower.includes(p) || placeholderLower.includes(p));
            if (hasInputPattern) score += 30;

            if (!isPassiveControl && role === 'textbox') score += 20;

            if (!isPassiveControl && isContentEditable) score += 10;

            if (!isPassiveControl && (tag === 'textarea' || (tag === 'input' && (type === 'text' || type === 'search' || !type)))) score += 15;

            if (candidate.matchedSelector && primarySelector && candidate.matchedSelector === primarySelector) score += 15;
        }

        if (__isElementVisible(el)) score += 10;

        const isInteractive = !isPassiveControl;
        if (isInteractive) score += 5;

        const cache = getAutomationCache();
        const lookupKey = getLookupCacheKey(kind === 'input' ? config.input : config.button);
        const cacheKey = kind + '::' + lookupKey;
        if (cache.elements[cacheKey] && cache.elements[cacheKey].element === el) score += 10;

        let level = 'low';
        if (score >= CONFIDENCE_THRESHOLD_HIGH) level = 'high';
        else if (score >= CONFIDENCE_THRESHOLD_MEDIUM) level = 'medium';

        return { score, level };
    };
\n`
