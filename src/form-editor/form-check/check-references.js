import { tokenize } from 'expression-language';
import { __, _n, sprintf } from '@wordpress/i18n';
import { WC_SMART_VARS } from '../../blocks/shared/utils/wc-tags';
import { lintFormula } from '../../blocks/shared/utils/formula-lint';
import { textChoicesAsNumbers } from './choice-in-formula';

/**
 * Form check (2.5.6): settings that name a field or smart variable the form
 * doesn't have. Each one fails without an error: a price formula reading a
 * renamed field gives 0 and the form is sent without payment, a Value Presets
 * button fills nothing, a Field Conditions rule never matches. Since 2.6.1 the
 * form editor shows what this finds in the Check form sidebar
 * (form-check-sidebar.js), when the user asks; no notices.
 *
 * Pure: blocks + form meta in, problems out. Advisory only: nothing is blocked.
 * See kb/craftforms/features/FORM_CHECK.md.
 */

// Reserved words the tokenizer reports as names.
const LITERALS = new Set(['true', 'false', 'null']);

// Names every expression can read without a field: the "form" namespace
// (presentation values such as form.booking_capacity) and the WooCommerce
// product values a WooCommerce form gets.
const BUILT_IN = new Set(['form', ...WC_SMART_VARS.map(v => v.name)]);

/**
 * The variable names an expression reads: not function names, not property
 * names after a dot (visit_date.date reads visit_date), not hash keys
 * ({k: v} reads v). An expression that can't be read gives no names.
 *
 * @param {string} expr
 * @returns {string[]}
 */
export function expressionNames(expr) {
    if (!expr || typeof expr !== 'string') {
        return [];
    }
    let tokens;
    try {
        tokens = tokenize(expr).tokens;
    } catch (e) {
        return [];
    }
    const names = [];
    tokens.forEach((t, i) => {
        if (t.type !== 'name' || LITERALS.has(t.value)) {
            return;
        }
        const prev = tokens[i - 1];
        const next = tokens[i + 1];
        if (next && next.type === 'punctuation' && next.value === '(') {
            return; // function call
        }
        if (prev && prev.type === 'punctuation' && prev.value === '.') {
            return; // property
        }
        if (next && next.type === 'punctuation' && next.value === ':'
            && prev && prev.type === 'punctuation' && (prev.value === '{' || prev.value === ',')) {
            return; // hash key
        }
        if (!names.includes(t.value)) {
            names.push(t.value);
        }
    });
    return names;
}

const flat = (blocks) => (blocks || []).flatMap(b => [b, ...flat(b.innerBlocks)]);

// "visit_date.date" in a rule reads the field visit_date.
const rootName = (name) => String(name || '').split('.')[0].trim();

// Names that start with "_" are system values (_cf_request, _catalog_stock…)
// that the page or the server adds, never fields: they're not checked.
const isSystem = (name) => name.startsWith('_');

const quoteList = (names) => names.map(n => `“${n}”`).join(', ');

/**
 * Expressions and variable names one smart variable reads, by type.
 * 'dynamic' reads a post meta key or a site option, not a form value.
 */
function smartVariableReads(t) {
    const exprs = [];
    const names = [];
    switch (t.type) {
        case 'table':
            if (t.tableMode !== 'data') {
                if (t.colVar && !t.colVarIsLiteral) names.push(String(t.colVar));
                if (t.rowVar) names.push(String(t.rowVar));
            }
            break;
        case 'linked':
            if (t.linkedField) names.push(String(t.linkedField));
            break;
        case 'conditional':
            (t.conditions || []).forEach(c => {
                if (c?.when) exprs.push(String(c.when));
                if (c?.value != null && c.value !== '') exprs.push(String(c.value));
            });
            if (t.conditionDefault) exprs.push(String(t.conditionDefault));
            break;
        case 'role':
            (t.roleRules || []).forEach(r => {
                if (r?.value != null && r.value !== '') exprs.push(String(r.value));
            });
            if (t.value != null && t.value !== '') exprs.push(String(t.value));
            break;
        case 'dynamic':
            break;
        default:
            if (t.value != null && t.value !== '') exprs.push(String(t.value));
    }
    exprs.forEach(e => expressionNames(e).forEach(n => names.push(n)));
    return [...new Set(names.map(rootName).filter(Boolean))];
}

/** Field names a Field Conditions / Payment condition rule reads. */
function conditionReads(rule) {
    const names = [];
    if (Array.isArray(rule?.conditions) && rule.conditions.length) {
        rule.conditions.forEach(c => {
            if (c?.field) names.push(c.field);
            if (c?.valueSource === 'field' && c.valueField) names.push(c.valueField);
        });
    } else if (rule?.conditionField) {
        names.push(rule.conditionField);
    }
    return names.map(rootName).filter(Boolean);
}

/**
 * Find the settings of a form that name a field or smart variable it doesn't have.
 *
 * @param {Object}   args
 * @param {Object[]} args.blocks  The editor's block tree.
 * @param {Object}   args.meta    The form meta (_craftforms_form_meta).
 * @param {Object}   [args.site]  From the server (window.craftformsFormCheck):
 *                                itemVars: smart variable names of the catalog items that use this form,
 *                                items: how many catalog items use it.
 * @returns {{id: string, message: string, clientId?: string, fix?: Object}[]}
 */
export function checkFormReferences({ blocks, meta, site = {} }) {
    const all = flat(blocks);
    const formMeta = meta || {};
    const transformations = Array.isArray(formMeta.transformations) ? formMeta.transformations : [];

    const fields = new Set();
    const sections = new Set();
    all.forEach(b => {
        const name = b?.attributes?.name;
        if (typeof name !== 'string' || !name) return;
        (b.name === 'craftforms/section' ? sections : fields).add(name);
    });
    const smartVars = new Set(transformations.map(t => t?.name).filter(Boolean));
    (site.itemVars || []).forEach(n => smartVars.add(n));

    const isValue = (name) => isSystem(name) || BUILT_IN.has(name) || fields.has(name) || smartVars.has(name);
    const missingValues = (names) => [...new Set(names)].filter(n => n && !isValue(n));
    const missingFields = (names) => [...new Set(names)].filter(n => n && !isSystem(n) && !fields.has(n));

    const problems = [];

    // 1. Price formula.
    const formula = typeof formMeta.formula === 'string' ? formMeta.formula.trim() : '';
    const formulaMissing = missingValues(expressionNames(formula));
    if (formulaMissing.length) {
        problems.push({
            id: 'formula',
            message: sprintf(
                /* translators: %s: quoted names, e.g. “donation” */
                _n(
                    'The price formula uses %s, but this form has no field or smart variable with that name, so the price comes out as 0 and visitors send the form without paying. Rename the field back, or change the formula in the Pricing panel.',
                    'The price formula uses %s, but this form has no fields or smart variables with these names, so the price comes out wrong and visitors may send the form without paying. Rename the fields back, or change the formula in the Pricing panel.',
                    formulaMissing.length,
                    'craftforms'
                ),
                quoteList(formulaMissing)
            ),
        });
    }

    // 1b. Formula mistakes that evaluate wrong or not at all ({{ }}, ^).
    const lint = lintFormula(formula);
    if (lint.length) {
        problems.push({
            id: 'formula-syntax',
            message: __('Check the price formula in the Pricing panel:', 'craftforms') + ' ' + lint.join(' '),
        });
    }

    // 1c. A Radio or Dropdown field used as a number while its choices are texts
    // ("quota" with the choices "anual" and "mensual"): no price on the page, and the
    // server refuses the form (2.6.9).
    textChoicesAsNumbers({ formula, blocks: all, taken: smartVars, transformations }).forEach(({ name, sample, fix }) => {
        problems.push({
            id: `formula-choice-${name}`,
            fix,
            message: sprintf(
                /* translators: 1: quoted field name, 2: quoted choice value, e.g. “yearly” */
                __('The price formula uses %1$s as a number, but the choices of this field are texts, such as %2$s. The price can’t be worked out and the form can’t be sent.', 'craftforms'),
                quoteList([name]),
                quoteList([sample])
            ) + ' ' + (fix
                ? __('The prices of the options reach the formula through a smart variable.', 'craftforms')
                : __('Give the options a price and use “Build price from options” in the Pricing panel, or compare the choice in the formula.', 'craftforms')),
        });
    });

    // 2. A Payment block with nothing to charge.
    const payment = all.find(b => b.name === 'craftforms/payment');
    // A choice field listing catalog items ("Choices from: Catalog") prices the form
    // with the picked item's price, no formula needed.
    const itemPicker = all.some(b => b?.attributes?.optionsSource === 'catalog'
        && Array.isArray(b.attributes.catalogItems) && b.attributes.catalogItems.length > 0);
    if (payment && !formula && !(site.items > 0) && !itemPicker) {
        problems.push({
            id: 'payment-no-price',
            clientId: payment.clientId,
            message: __('This form has a Payment block but no price formula, so there is nothing to charge and visitors send the form without paying. Add a formula in the Pricing panel.', 'craftforms'),
        });
    }

    // 3. Payment condition ("Payment is needed when…").
    if (payment) {
        const missing = missingValues(conditionReads(payment.attributes?.paymentConditions));
        if (missing.length) {
            problems.push({
                id: 'payment-condition',
                clientId: payment.clientId,
                message: sprintf(
                    /* translators: %s: quoted names */
                    __('The Payment block’s “Payment is needed when…” rule uses %s, which this form doesn’t have, so it can’t decide correctly when to ask for payment. Choose the field again in the Payment block.', 'craftforms'),
                    quoteList(missing)
                ),
            });
        }
    }

    // 3b. Period per choice (2.6.4): the field whose choice picks the billing period,
    // and the choices the period map names. A missing field or a choice no longer
    // on the field silently bills on the block's own period.
    const intervalField = payment && typeof payment.attributes?.intervalField === 'string'
        ? payment.attributes.intervalField : '';
    if (intervalField && !isSystem(intervalField)) {
        const periodField = all.find(b => b?.attributes?.name === intervalField && b.name !== 'craftforms/section');
        if (!periodField) {
            problems.push({
                id: 'payment-period-field',
                clientId: payment.clientId,
                message: sprintf(
                    /* translators: %s: quoted field name */
                    __('The Payment block takes the billing period from %s, which this form doesn’t have, so every customer is billed on the block’s own period. Choose the field again in the Payment block (Billing → Period comes from a field).', 'craftforms'),
                    quoteList([intervalField])
                ),
            });
        } else {
            const a = periodField.attributes || {};
            const choices = new Set((Array.isArray(a.options) ? a.options : [])
                .map(o => String(o?.value ?? o?.label ?? '')));
            if (a.optionsSource === 'catalog' && Array.isArray(a.catalogItems)) {
                a.catalogItems.forEach(id => choices.add(String(id)));
            }
            const map = payment.attributes?.intervalMap;
            const stale = map && typeof map === 'object' && !Array.isArray(map)
                ? Object.keys(map).filter(k => !choices.has(k))
                : [];
            if (stale.length) {
                problems.push({
                    id: 'payment-period-choices',
                    clientId: payment.clientId,
                    message: sprintf(
                        /* translators: 1: quoted choice values, 2: field label or name */
                        _n(
                            'The Payment block sets a billing period for the choice %1$s, but the field “%2$s” no longer has it (its value was changed or the choice was removed). Customers who pick the new choice are billed on the block’s own period. Set the period again in the Payment block (Billing → Period comes from a field).',
                            'The Payment block sets billing periods for the choices %1$s, but the field “%2$s” no longer has them (their values were changed or the choices were removed). Customers who pick the new choices are billed on the block’s own period. Set the periods again in the Payment block (Billing → Period comes from a field).',
                            stale.length,
                            'craftforms'
                        ),
                        quoteList(stale),
                        a.label || intervalField
                    ),
                });
            }
        }
    }

    // 4. Value Presets buttons: they fill fields.
    all.filter(b => b.name === 'craftforms/value-presets').forEach(b => {
        const missing = missingFields(
            (b.attributes?.presets || []).flatMap(p => (p?.targets || []).map(t => t?.field))
        );
        if (missing.length) {
            problems.push({
                id: `presets-${b.clientId}`,
                clientId: b.clientId,
                message: sprintf(
                    /* translators: %s: quoted field names */
                    _n(
                        'Value Presets buttons fill %s, but this form has no field with that name, so a click does nothing. Choose the field again in the Value Presets block.',
                        'Value Presets buttons fill %s, but this form has no fields with these names, so a click does nothing for them. Choose the fields again in the Value Presets block.',
                        missing.length,
                        'craftforms'
                    ),
                    quoteList(missing)
                ),
            });
        }
    });

    // 5. Smart variables.
    const varProblems = [];
    transformations.forEach(t => {
        if (!t?.name) return;
        const missing = missingValues(smartVariableReads(t)).filter(n => n !== t.name);
        if (missing.length) {
            varProblems.push(sprintf(
                /* translators: 1: smart variable name, 2: quoted names it reads */
                __('“%1$s” uses %2$s', 'craftforms'),
                t.name,
                quoteList(missing)
            ));
        }
    });
    if (varProblems.length) {
        problems.push({
            id: 'smart-variables',
            message: sprintf(
                /* translators: %s: list such as “total” uses “donation” */
                __('Smart variables read values this form doesn’t have: %s. They come out empty. Fix them in the Smart Variables panel.', 'craftforms'),
                varProblems.join('; ')
            ),
        });
    }

    // 6. Field Conditions: what rules read, and the fields / sections they change.
    const rules = Array.isArray(formMeta.conditionalLogicRules) ? formMeta.conditionalLogicRules : [];
    const readMissing = missingValues(rules.flatMap(conditionReads));
    const targetMissing = [...new Set(rules.flatMap(r => [
        ...(r?.action === 'show-element' || r?.action === 'hide-element' || r?.action === 'block-submit'
            ? []
            : (r?.targets || [])),
        ...((r?.action === 'show-option' || r?.action === 'hide-option') && r?.targetField ? [r.targetField] : []),
    ]))].filter(t => {
        const s = String(t || '');
        if (!s) return false;
        if (s.startsWith('section:')) return !sections.has(s.slice(8));
        return !isSystem(s) && !fields.has(s);
    }).map(t => String(t).replace(/^section:/, ''));
    const conditionMissing = [...new Set([...readMissing, ...targetMissing])];
    if (conditionMissing.length) {
        problems.push({
            id: 'field-conditions',
            message: sprintf(
                /* translators: %s: quoted names */
                __('Field Conditions rules use %s, which this form doesn’t have. These rules don’t work. Open Field Conditions: the missing names show “(not in this form)”.', 'craftforms'),
                quoteList(conditionMissing)
            ),
        });
    }

    // 7. Step jump rules (Steps block).
    all.filter(b => b.name === 'craftforms/step' && Array.isArray(b.attributes?.rules)).forEach(b => {
        const missing = missingValues(b.attributes.rules.flatMap(conditionReads));
        if (missing.length) {
            problems.push({
                id: `step-rules-${b.clientId}`,
                clientId: b.clientId,
                message: sprintf(
                    /* translators: 1: step title, 2: quoted names */
                    __('Jump rules of the step “%1$s” use %2$s, which this form doesn’t have. These rules don’t work. Edit them in the Steps block’s step map.', 'craftforms'),
                    b.attributes.title || b.attributes.stepId || '',
                    quoteList(missing)
                ),
            });
        }
    });

    // 8. Field Links.
    const links = Array.isArray(formMeta.fieldLinks) ? formMeta.fieldLinks : [];
    const linkMissing = [...new Set(links.filter(l => l && l.enabled !== false).flatMap(l => [
        ...missingFields([l.trigger, l.target].map(rootName)),
        ...missingValues(expressionNames(String(l.expression || ''))).filter(n => n !== 'previous'),
    ]))];
    if (linkMissing.length) {
        problems.push({
            id: 'field-links',
            message: sprintf(
                /* translators: %s: quoted names */
                __('Field Links use %s, which this form doesn’t have. These links don’t work. Fix them in the Field Links panel.', 'craftforms'),
                quoteList(linkMissing)
            ),
        });
    }

    return problems;
}
