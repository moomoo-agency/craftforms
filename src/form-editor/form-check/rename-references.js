import { tokenize } from 'expression-language';
import { buildRuleExpr, buildRuntimeLogic, isMultiValueField } from '../../blocks/form/components/condition-compiler';

/**
 * Rename everywhere (2.5.6): when a Field Name changes, the settings that still
 * use the old name. planRename() finds them and builds the edits; the editor
 * offers them in a notice (FieldRenameNotices.js) and applies them on a click.
 *
 * Pure: blocks + form meta in, edits out. Nothing here touches the editor.
 * See kb/craftforms/features/FORM_CHECK.md § Rename everywhere.
 */

const esc = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The expression with every variable `from` renamed to `to`. Functions, properties
 * after a dot and strings keep their text. An expression the tokenizer can't read
 * is renamed by a stricter text match: a whole word, not after a dot or a quote,
 * not a function call.
 *
 * @param {string} expr
 * @param {string} from
 * @param {string} to
 * @returns {string}
 */
export function renameInExpression(expr, from, to) {
    if (!expr || typeof expr !== 'string' || !from || expr.indexOf(from) === -1) {
        return expr;
    }
    let tokens;
    try {
        tokens = tokenize(expr).tokens;
    } catch (e) {
        // Text from a RichText attribute can hold entities (&#039;) the tokenizer refuses.
        return expr.replace(new RegExp(`(?<![\\w.'";])${esc(from)}(?![\\w(])`, 'g'), to);
    }
    const starts = [];
    tokens.forEach((t, i) => {
        if (t.type !== 'name' || t.value !== from) return;
        const prev = tokens[i - 1];
        const next = tokens[i + 1];
        if (next && next.type === 'punctuation' && next.value === '(') return;
        if (prev && prev.type === 'punctuation' && prev.value === '.') return;
        if (next && next.type === 'punctuation' && next.value === ':'
            && prev && prev.type === 'punctuation' && (prev.value === '{' || prev.value === ',')) return;
        // Token cursors are 1-based.
        const at = t.cursor - 1;
        if (expr.substr(at, from.length) === from) starts.push(at);
    });
    let out = expr;
    starts.sort((a, b) => b - a).forEach((at) => {
        out = out.slice(0, at) + to + out.slice(at + from.length);
    });
    return out;
}

// {{field.x}}, {{field.x.label}}, {{formatted.x}}, {{error.x}}, {{transformations.x}}
// and the older {{email.x}}: the second part is a field name.
const TAG_NAMESPACES = ['field', 'email', 'formatted', 'error', 'transformations'];

/**
 * The template text with `from` renamed to `to` in {{namespace.from}} tags and in
 * the expressions of {{#if …}}, {{#unless …}} and {{else if …}}.
 *
 * @param {string} text
 * @param {string} from
 * @param {string} to
 * @returns {string}
 */
export function renameInTemplate(text, from, to) {
    if (!text || typeof text !== 'string' || text.indexOf('{{') === -1 || text.indexOf(from) === -1) {
        return text;
    }
    return text
        .replace(
            new RegExp(`(\\{\\{\\s*(?:${TAG_NAMESPACES.join('|')})\\.)${esc(from)}(?![\\w])`, 'g'),
            (m, head) => head + to
        )
        .replace(
            /(\{\{\s*(?:#if|#unless|else\s+if)\s+)([^}]*)(\}\})/g,
            (m, head, expr, tail) => head + renameInExpression(expr, from, to) + tail
        );
}

const flat = (blocks) => (blocks || []).flatMap(b => [b, ...flat(b.innerBlocks)]);

// "visit_date.date" in a rule reads visit_date: keep the part after the dot.
const renameRoot = (name, from, to) => {
    const s = String(name ?? '');
    if (s === from) return to;
    return s.startsWith(from + '.') ? to + s.slice(from.length) : s;
};

/**
 * A Field Conditions-shaped rule ({conditions | conditionField, …}) with `from`
 * renamed in what it reads. Returns the same object when nothing changed.
 */
function renameRuleReads(rule, from, to) {
    if (!rule || typeof rule !== 'object') return rule;
    let changed = false;
    const next = { ...rule };
    if (Array.isArray(rule.conditions)) {
        next.conditions = rule.conditions.map((c) => {
            if (!c) return c;
            const field = renameRoot(c.field, from, to);
            const valueField = c.valueSource === 'field' ? renameRoot(c.valueField, from, to) : c.valueField;
            if (field === (c.field ?? '') && valueField === c.valueField) return c;
            changed = true;
            return { ...c, field, valueField };
        });
    }
    if (rule.conditionField) {
        const cf = renameRoot(rule.conditionField, from, to);
        if (cf !== rule.conditionField) { next.conditionField = cf; changed = true; }
    }
    return changed ? next : rule;
}

/** Fields of the form as the condition compiler reads them (multi-value checks). */
function formFields(blocks) {
    return flat(blocks)
        .filter(b => typeof b?.attributes?.name === 'string' && b.attributes.name && b.name !== 'craftforms/section')
        .map(b => ({ name: b.attributes.name, type: b.name, multiple: !!b.attributes.multiple }));
}

/** A rich text value as a string: RichTextData (WP 6.5+) or a plain string. */
const asText = (v) => (v && typeof v === 'object' && typeof v.toHTMLString === 'function') ? v.toHTMLString() : v;

/**
 * Every string inside `value` passed through `fn`; objects and arrays copied only
 * where something changed. `onObject` may replace an object first (mappings, rules).
 */
function deepMap(value, fn, onObject) {
    const text = asText(value);
    if (typeof text === 'string') {
        const out = fn(text);
        return out === text ? value : out;
    }
    if (Array.isArray(value)) {
        let changed = false;
        const out = value.map((v) => {
            const n = deepMap(v, fn, onObject);
            if (n !== v) changed = true;
            return n;
        });
        return changed ? out : value;
    }
    if (value && typeof value === 'object') {
        const base = onObject ? onObject(value) : value;
        let changed = base !== value;
        const out = { ...base };
        Object.keys(base).forEach((k) => {
            const n = deepMap(base[k], fn, onObject);
            if (n !== base[k]) { out[k] = n; changed = true; }
        });
        return changed ? out : value;
    }
    return value;
}

/**
 * The edits that rename field (or section) `from` to `to` in a form's settings.
 *
 * @param {Object}   args
 * @param {Object[]} args.blocks  The editor's block tree (after the rename).
 * @param {Object}   args.meta    The form meta.
 * @param {string}   args.from
 * @param {string}   args.to
 * @param {boolean}  [args.section] A Section was renamed: only rule targets "section:<name>" change.
 * @returns {{ places: Object<string, number>, count: number, meta: Object|null, blocks: {clientId: string, attributes: Object}[] }}
 *   places: how many settings change per area (keys below), meta: the new form meta or null.
 */
export function planRename({ blocks, meta, from, to, section = false }) {
    const places = {};
    const add = (key, n = 1) => { places[key] = (places[key] || 0) + n; };
    const formMeta = meta || {};
    const nextMeta = { ...formMeta };
    let metaChanged = false;
    const blockEdits = [];
    const fields = formFields(blocks);
    const multi = new Set(fields.filter(isMultiValueField).map(f => f.name === from ? to : f.name));

    if (!from || !to || from === to) {
        return { places, count: 0, meta: null, blocks: [] };
    }

    // Field Conditions: targets, option targets, what the rules read; then the
    // runtime logic the form and the server use is compiled again.
    const rules = Array.isArray(formMeta.conditionalLogicRules) ? formMeta.conditionalLogicRules : [];
    let rulesChanged = 0;
    const nextRules = rules.map((r) => {
        if (!r) return r;
        let n = section ? r : renameRuleReads(r, from, to);
        const target = section ? `section:${from}` : from;
        const targetTo = section ? `section:${to}` : to;
        if (Array.isArray(n.targets) && n.targets.includes(target)) {
            n = { ...n, targets: n.targets.map(t => (t === target ? targetTo : t)) };
        }
        if (!section && n.targetField === from) {
            n = { ...n, targetField: to };
        }
        if (n !== r) rulesChanged++;
        return n;
    });
    if (rulesChanged) {
        const fieldsAfter = fields.map(f => ({ ...f, name: f.name === from ? to : f.name }));
        Object.assign(nextMeta, { conditionalLogicRules: nextRules }, buildRuntimeLogic(nextRules, fieldsAfter));
        metaChanged = true;
        add('conditions', rulesChanged);
    }

    if (section) {
        return { places, count: rulesChanged, meta: metaChanged ? nextMeta : null, blocks: [] };
    }

    // Price formula.
    if (typeof formMeta.formula === 'string') {
        const f = renameInExpression(formMeta.formula, from, to);
        if (f !== formMeta.formula) { nextMeta.formula = f; metaChanged = true; add('formula'); }
    }

    // Smart variables.
    const vars = Array.isArray(formMeta.transformations) ? formMeta.transformations : [];
    let varsChanged = 0;
    const nextVars = vars.map((t) => {
        if (!t) return t;
        const n = { ...t };
        const ex = (v) => (typeof v === 'string' ? renameInExpression(v, from, to) : v);
        switch (t.type) {
            case 'table':
                if (t.colVar === from && !t.colVarIsLiteral) n.colVar = to;
                if (t.rowVar === from) n.rowVar = to;
                break;
            case 'linked':
                if (t.linkedField === from) n.linkedField = to;
                break;
            case 'conditional':
                n.conditions = (t.conditions || []).map(c => (c ? { ...c, when: ex(c.when), value: ex(c.value) } : c));
                n.conditionDefault = ex(t.conditionDefault);
                break;
            case 'role':
                n.roleRules = (t.roleRules || []).map(r => (r ? { ...r, value: ex(r.value) } : r));
                n.value = ex(t.value);
                break;
            case 'dynamic':
                break;
            default:
                n.value = ex(t.value);
        }
        if (JSON.stringify(n) === JSON.stringify(t)) return t;
        varsChanged++;
        return n;
    });
    if (varsChanged) { nextMeta.transformations = nextVars; metaChanged = true; add('smartVariables', varsChanged); }

    // Field Links.
    const links = Array.isArray(formMeta.fieldLinks) ? formMeta.fieldLinks : [];
    let linksChanged = 0;
    const nextLinks = links.map((l) => {
        if (!l) return l;
        const n = {
            ...l,
            trigger: l.trigger === from ? to : l.trigger,
            target: l.target === from ? to : l.target,
            ...(typeof l.expression === 'string' ? { expression: renameInExpression(l.expression, from, to) } : {}),
        };
        ['a', 'b'].forEach((k) => { if (l[k] === from) n[k] = to; });
        if (JSON.stringify(n) === JSON.stringify(l)) return l;
        linksChanged++;
        return n;
    });
    if (linksChanged) { nextMeta.fieldLinks = nextLinks; metaChanged = true; add('fieldLinks', linksChanged); }

    // Submit Actions: {{tags}}, field mappings ({formField}; an integration's
    // {target, source, value}), "Run only if" ({field, value}).
    const actions = Array.isArray(formMeta.submitActions) ? formMeta.submitActions : [];
    let actionsChanged = 0;
    const nextActions = actions.map((a) => {
        if (!a || !a.settings) return a;
        const settings = deepMap(
            a.settings,
            (s) => renameInTemplate(s, from, to),
            (o) => {
                if (o.formField === from) return { ...o, formField: to };
                // An integration's row: {target, source: field|static|template, value} (2.6.9).
                if (typeof o.target === 'string' && (o.source || 'field') === 'field' && o.value === from) return { ...o, value: to };
                const keys = Object.keys(o);
                if (o.field === from && keys.every(k => k === 'field' || k === 'value')) return { ...o, field: to };
                return o;
            }
        );
        if (settings === a.settings) return a;
        actionsChanged++;
        return { ...a, settings };
    });
    if (actionsChanged) { nextMeta.submitActions = nextActions; metaChanged = true; add('submitActions', actionsChanged); }

    // Blocks.
    const recompile = (rule) => {
        const n = renameRuleReads(rule, from, to);
        return n === rule ? rule : { ...n, expr: buildRuleExpr(n, multi) };
    };
    flat(blocks).forEach((b) => {
        const attrs = b.attributes || {};
        const patch = {};
        if (b.name === 'craftforms/value-presets' && Array.isArray(attrs.presets)) {
            let n = 0;
            const presets = attrs.presets.map((p) => {
                if (!p || !Array.isArray(p.targets) || !p.targets.some(t => t?.field === from)) return p;
                n++;
                return { ...p, targets: p.targets.map(t => (t?.field === from ? { ...t, field: to } : t)) };
            });
            if (n) { patch.presets = presets; add('presets', n); }
        }
        if (b.name === 'craftforms/payment') {
            if (attrs.paymentConditions) {
                const pc = recompile(attrs.paymentConditions);
                if (pc !== attrs.paymentConditions) { patch.paymentConditions = pc; add('payment'); }
            }
            const cm = attrs.customerMapping;
            if (cm && typeof cm === 'object' && Object.values(cm).includes(from)) {
                patch.customerMapping = Object.fromEntries(Object.entries(cm).map(([k, v]) => [k, v === from ? to : v]));
                add('payment');
            }
            if (attrs.receiptQuantity && attrs.receiptQuantity === from) {
                patch.receiptQuantity = to;
                add('payment');
            }
            // Period per choice (2.6.4): the field whose choice picks the billing period.
            if (attrs.intervalField && attrs.intervalField === from) {
                patch.intervalField = to;
                add('payment');
            }
        }
        if (b.name === 'craftforms/step' && Array.isArray(attrs.rules)) {
            let n = 0;
            const stepRules = attrs.rules.map((r) => {
                const x = recompile(r);
                if (x !== r) n++;
                return x;
            });
            if (n) { patch.rules = stepRules; add('steps', n); }
        }
        // {{tags}} in any text of any block (InfoBlock, Confirmation, labels…).
        let tags = 0;
        Object.keys(attrs).forEach((k) => {
            if (k in patch || k === 'name') return;
            const n = deepMap(attrs[k], (s) => renameInTemplate(s, from, to));
            if (n !== attrs[k]) { patch[k] = n; tags++; }
        });
        if (tags) add('tags', tags);
        if (Object.keys(patch).length) blockEdits.push({ clientId: b.clientId, attributes: patch });
    });

    const count = Object.values(places).reduce((s, n) => s + n, 0);
    return { places, count, meta: metaChanged ? nextMeta : null, blocks: blockEdits };
}
