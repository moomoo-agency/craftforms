import './shared/public-path';
// instruments
import { pathOr } from 'ramda';
// Register collection behavior
import { elementBehaviors } from '../packages/element-behaviors';
import { CollectionBehavior } from './behaviors/collection-behavior.js';
import { InfoblockBehavior } from './behaviors/infoblock-behavior.js';

// Conditional polyfill loading to prevent conflicts
(function() {
    // Check if custom elements are already supported or polyfilled
    const needsPolyfill = (
        !window.customElements || 
        !window.customElements.define ||
        !window.customElements.upgrade ||
        !window.CustomElementRegistry
    );

    // Check if @ungap/custom-elements is already loaded by another plugin
    const isUngapAlreadyLoaded = (
        window.customElements && 
        window.customElements.toString &&
        window.customElements.toString().includes('ungap')
    ) || window.__ungapCustomElementsLoaded;

    // Only load if needed and not already loaded
    if (needsPolyfill && !isUngapAlreadyLoaded) {
        try {
            require('@ungap/custom-elements');
            // Mark as loaded to prevent other plugins from loading it again
            window.__ungapCustomElementsLoaded = true;
        } catch (error) {
            console.warn('CraftForms: Could not load custom-elements polyfill:', error);
        }
    }
})();

window.CraftFormsCustomElements = (function () {
    /**
     * Check if custom elements are ready (native or polyfilled)
     * @returns {boolean}
     */
    function areCustomElementsReady() {
        return !!(
            window.customElements && 
            window.customElements.define && 
            window.CustomElementRegistry
        );
    }

    /**
     * Wait for custom elements to be ready
     * @returns {Promise}
     */
    function waitForCustomElements() {
        return new Promise((resolve) => {
            if (areCustomElementsReady()) {
                resolve();
                return;
            }

            // Poll for readiness (fallback)
            const checkInterval = setInterval(() => {
                if (areCustomElementsReady()) {
                    clearInterval(checkInterval);
                    resolve();
                }
            }, 50);

            // Timeout after 5 seconds
            setTimeout(() => {
                clearInterval(checkInterval);
                console.warn('CraftForms: Custom elements not ready after 5 seconds, proceeding anyway');
                resolve();
            }, 5000);
        });
    }

    /**
     * Initiate API
     *
     * @returns {void}
     */
    async function initiateAPI() {
        // Wait for custom elements to be ready
        await waitForCustomElements();
        
        const event = new CustomEvent('craftforms.customElements.api.ready');
        const scriptUrl = pathOr('', ['frontendCraftFormsData', 'scriptUrl'], window); // eslint-disable-line no-undef

        if (scriptUrl) {
            await loadScriptCore(scriptUrl);
        } else {
            console.warn('CraftForms: frontendCraftFormsData.scriptUrl not found');
        }
        
        document.dispatchEvent(event);
    }

    /**
     * Init
     *
     * @returns {void}
     */
    function init() {
        // Register behaviors with the element-behaviors system
        if (elementBehaviors && typeof elementBehaviors.define === 'function') {
            // Register 'list' behavior (renamed from 'collection')
            if (!elementBehaviors.has || !elementBehaviors.has('list')) {
                elementBehaviors.define('list', CollectionBehavior);
            }

            if (!elementBehaviors.has || !elementBehaviors.has('infoblock')) {
                elementBehaviors.define('infoblock', InfoblockBehavior);
            }
        } else {
            console.warn('CraftForms: element-behaviors not available, cannot register custom behaviors');
        }

        initiateAPI();
    }

    /**
     * Load script dynamically and return promise
     * @param {string} src - Script URL to load
     * @returns {Promise}
     */
    function loadScriptCore(src) {
        // Check if script is already loaded
        const existingScript = document.querySelector(`script[src="${src}"]`);
        if (existingScript) {
            //console.log('CraftForms: Script already loaded, skipping:', src);
            return Promise.resolve();
        }

        return new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.onload = () => {
                //console.log('CraftForms: Script loaded successfully:', src);
                // Initialize CraftForms if available
                if (window.CraftForms && window.CraftForms.init) {
                    try {
                        window.CraftForms.init();
                    } catch (error) {
                        console.error('CraftForms: Error initializing CraftForms:', error);
                    }
                }
                resolve();
            };
            script.onerror = (error) => {
                console.error('CraftForms: Failed to load script:', src, error);
                reject(error);
            };
            script.src = src;
            script.async = true;
            
            // Append to head for better loading behavior
            (document.head || document.documentElement).appendChild(script);
        });
    }

    return Object.freeze({
        init
    });
})();

document.addEventListener('readystatechange', () => {
    if (document.readyState === 'complete') {
        window.CraftFormsCustomElements.init();
    }
});
