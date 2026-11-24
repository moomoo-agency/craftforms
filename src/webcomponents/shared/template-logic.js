/**
 * {{#if}} sections and {{tag|fallback}} values for live templates (InfoBlock,
 * option annotations, preset badges). Same syntax and rules as the server
 * (includes/class-template-logic.php), which handles emails, PDFs and the
 * confirmation message:
 *
 *   {{#if service == 'repair'}} … {{else if service == 'install'}} … {{else}} … {{/if}}
 *   {{field.name|there}}   {{field.name|"there"}}
 *
 * Conditions use the Field Conditions expression language with the form's
 * values by name (fields and smart variables, raw option values). A condition
 * that fails to evaluate counts as false. Mustache renders what's left.
 */

const TOKEN = /\{\{\s*(?:(#if)\s+([\s\S]+?)|(else\s+if)\s+([\s\S]+?)|(else)|(\/if))\s*\}\}/g;
const FALLBACK_TAG = /\{\{(?![#^/!>{&])\s*([\w.-]+)\s*\|(?!\|)([^}]*)\}\}/g;

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#039': "'", '#39': "'", nbsp: ' ' };

function decodeEntities(text) {
    return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, code) => {
        if (code[0] === '#') {
            const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
            return Number.isFinite(n) ? String.fromCodePoint(n) : m;
        }
        return ENTITIES[code.toLowerCase()] ?? m;
    });
}

/** Editor-stored expressions may carry tags, entities and curly quotes. */
export function cleanExpression(expr) {
    return decodeEntities(String(expr).replace(/<[^>]*>/g, ''))
        .replace(/[‘’‚‛]/g, "'")
        .replace(/[“”„‟]/g, '"')
        .replace(/ /g, ' ')
        .trim();
}

/** Trim, decode, drop one pair of surrounding quotes. */
export function fallbackText(raw) {
    let text = decodeEntities(String(raw).trim()).replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
    if (text.length >= 2 && (text[0] === '"' || text[0] === "'") && text[text.length - 1] === text[0]) {
        text = text.slice(1, -1);
    }
    return text;
}

function tokenize(template) {
    const tokens = [];
    let offset = 0;
    TOKEN.lastIndex = 0;
    let m;
    while ((m = TOKEN.exec(template)) !== null) {
        if (m.index > offset) tokens.push(['text', template.slice(offset, m.index)]);
        offset = m.index + m[0].length;
        if (m[1]) tokens.push(['if', m[2], m[0]]);
        else if (m[3]) tokens.push(['elseif', m[4], m[0]]);
        else if (m[5]) tokens.push(['else', null, m[0]]);
        else tokens.push(['endif', null, m[0]]);
    }
    if (offset < template.length) tokens.push(['text', template.slice(offset)]);
    return tokens;
}

function parseNodes(tokens, state, inSection) {
    const children = [];
    while (state.i < tokens.length) {
        const token = tokens[state.i++];
        if (token[0] === 'text') {
            children.push(token[1]);
        } else if (token[0] === 'if') {
            children.push(parseIf(tokens, state, token[1]));
        } else if (inSection) {
            return [children, token];
        } else {
            children.push(token[2]); // stray else / /if: keep as written
        }
    }
    return [children, null];
}

function parseIf(tokens, state, expr) {
    const branches = [];
    let current = expr;
    for (;;) {
        const [children, end] = parseNodes(tokens, state, true);
        branches.push([current, children]);
        if (!end || end[0] === 'endif') break;
        current = end[0] === 'elseif' ? end[1] : null;
    }
    return ['if', branches];
}

function renderNodes(nodes, test) {
    let out = '';
    for (const node of nodes) {
        if (typeof node === 'string') {
            out += node;
            continue;
        }
        for (const [expr, children] of node[1]) {
            if (expr === null || test(expr)) {
                out += renderNodes(children, test);
                break;
            }
        }
    }
    return out;
}

/** Resolve the {{#if}} sections; `test(expr)` decides each condition. */
export function applySections(template, test) {
    if (typeof template !== 'string' || !/\{\{\s*#if\s/.test(template)) return template;
    const tokens = tokenize(template);
    return renderNodes(parseNodes(tokens, { i: 0 }, false)[0], test);
}

const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function lookup(data, path) {
    return path.split('.').reduce((obj, key) => (obj !== null && obj !== undefined ? obj[key] : undefined), data);
}

/** Fill {{path|fallback}} tags (HTML-escaped, as Mustache's {{ }} would). */
export function applyFallbacks(template, data) {
    if (typeof template !== 'string' || template.indexOf('|') === -1) return template;
    FALLBACK_TAG.lastIndex = 0;
    return template.replace(FALLBACK_TAG, (m, path, raw) => {
        const value = lookup(data, path);
        const empty = value === null || value === undefined || value === '' || (Array.isArray(value) && !value.length);
        if (empty) return escapeHtml(fallbackText(raw));
        return escapeHtml(Array.isArray(value) ? value.join(', ') : (typeof value === 'object' ? JSON.stringify(value) : value));
    });
}

/**
 * Names a condition can use: smart variables, then fields (both by name),
 * from the same data the template renders with.
 */
export function conditionScope(data) {
    if (!data || typeof data !== 'object') return {};
    return { ...(data.transformations || {}), ...(data.field || {}) };
}

/**
 * {{#if}} sections + fallbacks for a template rendered against `data`.
 * `expressionLanguage` is the form's (window.CraftForms.API.helpers); without
 * it every condition is false.
 */
const KEYWORDS = new Set(['and', 'or', 'not', 'in', 'matches', 'true', 'false', 'null', 'starts', 'ends', 'with', 'contains']);

/**
 * Names used by an expression that the data doesn't have, set to null — as the
 * server does (Formula_Evaluator::prepare_for_expr()), so `missing != 'a'` is
 * true on both sides instead of an error here.
 */
export function withMissingNames(expr, scope) {
    const out = { ...scope };
    const bare = expr.replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/g, ' ');
    const re = /(^|[^\w.])([A-Za-z_]\w*)(?!\s*\(|\w)/g;
    let m;
    while ((m = re.exec(bare)) !== null) {
        const name = m[2];
        if (!KEYWORDS.has(name) && !(name in out)) out[name] = null;
    }
    return out;
}

export function renderTemplateLogic(template, data, expressionLanguage) {
    if (typeof template !== 'string' || template.indexOf('{{') === -1) return template;
    const scope = conditionScope(data);
    const test = (expr) => {
        if (!expressionLanguage) return false;
        const clean = cleanExpression(expr);
        try {
            return !!expressionLanguage.evaluate(clean, withMissingNames(clean, scope));
        } catch (e) {
            return false;
        }
    };
    return applyFallbacks(applySections(template, test), data);
}
