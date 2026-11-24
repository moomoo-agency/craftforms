/**
 * Conditional text ({{#if}} sections, {{tag|fallback}}) lives in its own file,
 * shared by craftforms-form.js (option annotations, preset badges) and
 * custom-elements.js (InfoBlocks). Most texts use neither, so the file is only
 * fetched when one does.
 */
const SECTION = /\{\{\s*#if\s/;
// Same shape as FALLBACK_TAG in template-logic.js.
const FALLBACK = /\{\{(?![#^/!>{&])\s*[\w.-]+\s*\|(?!\|)[^}]*\}\}/;

export const needsTemplateLogic = text =>
    typeof text === 'string' && text.indexOf('{{') !== -1 && (SECTION.test(text) || FALLBACK.test(text));

let templateLogic = null;
let loading = null;

/** The loaded module ({ renderTemplateLogic, … }), or null while it isn't. */
export const loadedTemplateLogic = () => templateLogic;

export const loadTemplateLogic = () => loading || (loading = import(
    /* webpackChunkName: "craftforms-template-logic" */ './template-logic'
).then((m) => {
    templateLogic = m;
    return m;
}, (e) => {
    loading = null; // let the next render try again
    throw e;
}));
