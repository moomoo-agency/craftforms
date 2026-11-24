/**
 * HTML sanitizers for live templates rendered on the frontend.
 *
 * Templates are authored in the form editor, and that includes roles without
 * unfiltered_html (shop_manager has craftforms_access by default). kses never
 * sees them as HTML: annotations and badges are stored in a data-cf-template
 * attribute, and InfoBlock / Collection templates are unescaped from text
 * before rendering. So the rendered HTML is cleaned here, right before it is
 * inserted into the page.
 *
 * Parsing happens in a <template>, whose content is inert: nothing loads and
 * no handler runs while it is cleaned.
 */

// Option annotations and preset badges: basic inline formatting only.
const BASIC_TAGS = new Set([
    'B', 'STRONG', 'I', 'EM', 'U', 'S', 'DEL', 'INS', 'MARK', 'SMALL', 'SUB', 'SUP',
    'BR', 'SPAN', 'CODE', 'ABBR',
]);
const BASIC_ATTRS = new Set(['class', 'title']);
const BASIC_DROP_TAGS = new Set(['STYLE', 'TEMPLATE']);

// Removed together with their content. Basic mode also drops STYLE and TEMPLATE.
const DROP_TAGS = new Set([
    'SCRIPT', 'IFRAME', 'FRAME', 'FRAMESET', 'OBJECT', 'EMBED', 'APPLET',
    'BASE', 'META', 'LINK', 'NOSCRIPT',
    // SVG/MathML animation can rewrite href to javascript: after cleaning.
    'ANIMATE', 'SET', 'ANIMATEMOTION', 'ANIMATETRANSFORM', 'FOREIGNOBJECT', 'MATH',
]);

const URL_ATTRS = new Set(['href', 'src', 'action', 'formaction', 'xlink:href', 'poster', 'background', 'cite']);
const SAFE_URL = /^(?:(?:https?|mailto|tel):|[^a-z]|[a-z0-9+.-]+(?:[^a-z0-9+.:-]|$))/i;
const SAFE_DATA_URL = /^data:image\/(?:png|gif|jpe?g|webp|avif);/i;

function isSafeUrl(value) {
    // Browsers ignore control characters and whitespace inside the scheme ("java\tscript:").
    const url = value.replace(/[\u0000- \u007F]+/g, '');
    return SAFE_URL.test(url) || SAFE_DATA_URL.test(url);
}

function parse(html) {
    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    return tpl;
}

function unwrap(el) {
    el.replaceWith(...el.childNodes);
}

function cleanAttributes(el, allowed) {
    [...el.attributes].forEach(({ name, value }) => {
        const key = name.toLowerCase();
        if (allowed && !allowed.has(key)) {
            el.removeAttribute(name);
        } else if (key.startsWith('on') || key === 'srcdoc' || key === 'formaction') {
            el.removeAttribute(name);
        } else if (URL_ATTRS.has(key) && !isSafeUrl(value)) {
            el.removeAttribute(name);
        }
    });
}

function walk(root, basic) {
    // Children first, so unwrapping a node never skips its descendants.
    [...root.children].forEach(el => walk(el, basic));
    [...root.children].forEach(el => {
        const tag = el.tagName.toUpperCase();
        if (DROP_TAGS.has(tag) || (basic && BASIC_DROP_TAGS.has(tag))) {
            el.remove();
        } else if (tag === 'TEMPLATE') {
            walk(el.content, basic);
            cleanAttributes(el, null);
        } else if (basic && !BASIC_TAGS.has(tag)) {
            unwrap(el);
        } else {
            cleanAttributes(el, basic ? BASIC_ATTRS : null);
        }
    });
}

/**
 * Keeps basic inline formatting (bold, italic, span, br…) with class/title
 * attributes. Other tags are unwrapped to their text.
 */
export function sanitizeBasicHtml(html) {
    if (!html) return '';
    const tpl = parse(String(html));
    walk(tpl.content, true);
    return tpl.innerHTML;
}

/**
 * Keeps regular markup (tables, images, links, custom elements, data-*), drops
 * scripts/embeds, event handler attributes and javascript:-style URLs.
 */
export function sanitizeRichHtml(html) {
    if (!html) return '';
    const tpl = parse(String(html));
    walk(tpl.content, false);
    return tpl.innerHTML;
}
