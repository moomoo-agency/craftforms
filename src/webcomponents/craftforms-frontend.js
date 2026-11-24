// tools
import removeEmpty from '../helpers/removeEmpty';
import isSelectorValid from '../helpers/isSelectorValid';
import mustache from '../packages/mustachejs';
import getTokens from '../packages/getTokens';
import expressionLanguageExtended from '../packages/expressionLanguageExtended';
import { createListenerTracker } from '../helpers/listenerTracker';

window.CraftForms = (function () {
    const API = {
        helpers: {}
    };
    let variablesCache = {};

    /**
     * Initiate API
     *
     * @returns {void}
     */
    function initiateAPI() {
        API.helpers = {
            isSelectorValid, removeEmpty, mustache, getTokens, createListenerTracker,
            expressionLanguage: expressionLanguageExtended,
        };

        const event = new CustomEvent('craftforms.frontend.api.ready');
        document.dispatchEvent(event);
    }

    /**
     * Init
     *
     * @returns {void}
     */
    function init() {
        initiateAPI();
    }

    function setCachedVar(name, val) {
        variablesCache[name] = val;
    }

    function getCachedVar(name) {
        return variablesCache[name];
    }

    function flushCache() {
        variablesCache = {};
    }

    return Object.freeze({
        flushCache,
        setCachedVar,
        getCachedVar,
        init,
        API
    });
})();

document.addEventListener('readystatechange', () => {
    if (document.readyState === 'complete') {
        window.CraftForms.init();
    }
});