/**
 * Check form (2.6.1): tag helpers shared by the editors. Same rules as
 * Form_Check::replace_tag_name() on the server: only inside {{…}}, only in the
 * groups that name a form value.
 */
const GROUPS = '(field|email|formatted)';

const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Change the tag name `from` to `to` in a text ({{field.Email}} → {{field.email}}). */
export function replaceTagName(text, from, to) {
    if (typeof text !== 'string' || !from || text.indexOf('{{') === -1) {
        return text;
    }
    const inner = new RegExp(`(^|[^A-Za-z0-9_.])${GROUPS}\\.${escapeRe(from)}(?![A-Za-z0-9_-])`, 'g');
    return text.replace(/\{\{[\s\S]*?\}\}/g, (tag) => tag.replace(inner, (m, before, group) => `${before}${group}.${to}`));
}

/**
 * Apply replaceTagName to every string in a value (objects and arrays walked).
 * Returns the same value when nothing changed, so callers can skip an update.
 */
export function replaceInValue(value, from, to) {
    if (typeof value === 'string') {
        return replaceTagName(value, from, to);
    }
    // RichTextData (block text since WP 6.5): its HTML as a string.
    if (value && typeof value === 'object' && typeof value.toHTMLString === 'function') {
        const html = value.toHTMLString();
        const next = replaceTagName(html, from, to);
        return next === html ? value : next;
    }
    if (Array.isArray(value)) {
        let changed = false;
        const out = value.map((v) => {
            const n = replaceInValue(v, from, to);
            if (n !== v) changed = true;
            return n;
        });
        return changed ? out : value;
    }
    if (value && typeof value === 'object') {
        let changed = false;
        const out = {};
        Object.keys(value).forEach((k) => {
            out[k] = replaceInValue(value[k], from, to);
            if (out[k] !== value[k]) changed = true;
        });
        return changed ? out : value;
    }
    return value;
}
