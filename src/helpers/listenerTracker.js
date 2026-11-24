// Named event listener tracker — drop-in replacement for event-listener-helper.
// Stores listeners by element → event type → listener name so they can be
// checked and removed by name without holding function references at call sites.

export function createListenerTracker() {
    // Map<el, Map<eventType, Map<listenerName, fn>>>
    const store = new Map();

    function getNames(el, type) {
        if (!store.has(el)) store.set(el, new Map());
        const byType = store.get(el);
        if (!byType.has(type)) byType.set(type, new Map());
        return byType.get(type);
    }

    return {
        addEventListener(el, type, fn, { listenerName, once } = {}) {
            const names = getNames(el, type);
            const name = listenerName !== undefined ? listenerName : fn;

            // Remove any existing listener registered under the same name
            if (names.has(name)) {
                el.removeEventListener(type, names.get(name));
            }

            let handler = fn;
            if (once) {
                handler = function onceHandler(e) {
                    fn(e);
                    el.removeEventListener(type, handler);
                    names.delete(name);
                };
            }

            el.addEventListener(type, handler);
            names.set(name, handler);
        },

        clearEventListener(el, type, listenerName) {
            const fn = store.get(el)?.get(type)?.get(listenerName);
            if (fn) {
                el.removeEventListener(type, fn);
                store.get(el).get(type).delete(listenerName);
            }
        },

        hasEventListener(el, type, listenerName) {
            return store.get(el)?.get(type)?.has(listenerName) ?? false;
        },

        clearAllEventListeners() {
            store.forEach((byType, el) => {
                byType.forEach((byName, type) => {
                    byName.forEach(fn => el.removeEventListener(type, fn));
                });
            });
            store.clear();
        }
    };
}
