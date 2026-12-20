/**
 * Closed Shadow Root Registry runtime.
 *
 * Closed shadow roots (`attachShadow({ mode: 'closed' })`) are unreachable via
 * `element.shadowRoot` and invisible to `document.querySelector`. Third-party
 * widgets and security wrappers use them heavily, which makes selector-based
 * automation (model pickers, file upload buttons, new-chat triggers) fail with
 * SELECTOR_NOT_FOUND.
 *
 * We monkey-patch `Element.prototype.attachShadow` so every shadow root that is
 * ever created (open OR closed) is recorded in a host → root WeakMap. Search
 * helpers can then resolve the root of ANY host element they encounter while
 * walking the DOM tree — even when the host deliberately hides it. Weak keys
 * let the browser GC the entries when hosts are removed, so the page does not
 * leak memory as components mount/unmount.
 *
 * The patch is installed once per page (`window.__studynativeShadowHookInstalled`).
 * It only appends bookkeeping — it never alters the returned root or the
 * created tree, so existing page behaviour is preserved.
 */
export const shadowRootRegistryRuntime = `    const __hookShadowRootAttach = (targetWindow, hostMap) => {
        try {
            if (!targetWindow || typeof targetWindow.Element !== 'function') return;
            if (targetWindow.__studynativeShadowHookInstalled) return;
            const proto = targetWindow.Element.prototype;
            if (!proto || typeof proto.attachShadow !== 'function') return;
            targetWindow.__studynativeShadowHookInstalled = true;
            const originalAttachShadow = proto.attachShadow;
            proto.attachShadow = function attachShadow(init) {
                const root = originalAttachShadow.call(this, init);
                try { if (hostMap && typeof hostMap.set === 'function') hostMap.set(this, root); } catch (_) {}
                return root;
            };
        } catch (_) {}
    };
    const __installShadowRootRegistryForWindow = (targetWindow) => {
        if (typeof window === 'undefined') return;
        try { __hookShadowRootAttach(targetWindow, window.__studynativeShadowHosts || null); } catch (_) {}
    };
    const __installShadowRootRegistry = () => {
        if (typeof window === 'undefined') return null;
        if (window.__studynativeShadowHosts) {
            __hookShadowRootAttach(window, window.__studynativeShadowHosts);
            return window.__studynativeShadowHosts;
        }
        try {
            const hosts = new WeakMap();
            window.__studynativeShadowHosts = hosts;
            __hookShadowRootAttach(window, hosts);
            return hosts;
        } catch (_) {
            return null;
        }
    };

    const getShadowRootForHost = (host) => {
        try {
            if (host && host.shadowRoot) return host.shadowRoot;
            const hosts = window.__studynativeShadowHosts;
            if (hosts && typeof hosts.get === 'function' && host) return hosts.get(host) || null;
        } catch (_) {}
        return null;
    };
`
