/**
 * Field Conditions rule model, shared by the form editor's Field Conditions modal,
 * the WooCommerce product panel and the Flows condition step.
 *
 * The SAVED rule shape is fixed — it is what the form meta / product meta already
 * store and what buildRuleExpr() (JS) and WC_Product_Page (PHP) read:
 *
 *   form: { action, message, targets, cssSelector, targetField, targetOptions,
 *           conditions, conditionLogic, conditionField, operator, conditionValue,
 *           conditionValues, id }
 *   wc:   the same without `message`; its conditions carry no valueSource/valueField
 *         (the product-page evaluator has no field-to-field or numeric comparison).
 *
 * The editor works on a "draft" ({ action, targets, …, conditions, conditionLogic })
 * and serializes it back with serializeRule(), in the key order the old editors used.
 * A rule the user never changes is never re-serialized, so it round-trips untouched.
 */

const { __, sprintf } = window.wp.i18n;

export const MODE_FORM = 'form';
export const MODE_WC = 'wc';

export function generateConditionId() {
    return 'c_' + Math.random().toString(36).substring(2, 9);
}

export function generateRuleId() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = Math.random() * 16 | 0;
        const v = c === 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
    });
}

export const CHIP_OPERATORS = ['one-of', 'any-of', 'all-of', 'none-of'];
export const VALUE_HIDDEN_OPERATORS = ['is-empty', 'is-not-empty'];
export const NUMERIC_OPERATORS = ['greater-than', 'less-than', 'greater-equal', 'less-equal'];
// Operators with a single right-hand operand: in the form editor these can compare
// against a typed value or another field.
export const VALUE_OPERATORS = ['equals', 'not-equals', ...NUMERIC_OPERATORS];
export const CONTAINS_OPERATORS = ['contains', 'not-contains'];

export const isElementAction = (action) => action === 'show-element' || action === 'hide-element';
export const isOptionAction = (action) => action === 'show-option' || action === 'hide-option';
export const isBlockAction = (action) => action === 'block-submit';

export function actionOptions(mode) {
    const options = [
        { value: 'show', label: __('Show', 'craftforms') },
        { value: 'hide', label: __('Hide', 'craftforms') },
        { value: 'disable', label: __('Disable', 'craftforms') },
        { value: 'enable', label: __('Enable', 'craftforms') },
        { value: 'show-option', label: __('Show choices', 'craftforms') },
        { value: 'hide-option', label: __('Hide choices', 'craftforms') },
        { value: 'show-element', label: __('Show element', 'craftforms') },
        { value: 'hide-element', label: __('Hide element', 'craftforms') },
    ];
    if (mode === MODE_FORM) {
        options.push({ value: 'block-submit', label: __('Block submission', 'craftforms') });
    }
    return options;
}

export function isNumberField(fieldObj) {
    if (fieldObj?.type === 'craftforms/range-slider-field' || fieldObj?.type === 'row-number') return true;
    return fieldObj?.type === 'craftforms/text-input-field'
        && ['number', 'range'].includes(fieldObj?.inputType);
}

const hasOptions = (fieldObj) => (fieldObj?.options?.length || 0) > 0;

/** Operators offered for a condition on `fieldObj`, labelled to read as a sentence. */
export function operatorOptions(fieldObj, mode) {
    const text = [
        { value: 'equals', label: __('is', 'craftforms') },
        { value: 'not-equals', label: __('is not', 'craftforms') },
        { value: 'contains', label: __('contains', 'craftforms') },
        { value: 'not-contains', label: __('does not contain', 'craftforms') },
        { value: 'is-empty', label: __('is empty', 'craftforms') },
        { value: 'is-not-empty', label: __('is not empty', 'craftforms') },
    ];
    const numeric = [
        { value: 'greater-than', label: __('is greater than', 'craftforms') },
        { value: 'less-than', label: __('is less than', 'craftforms') },
        { value: 'greater-equal', label: __('is at least', 'craftforms') },
        { value: 'less-equal', label: __('is at most', 'craftforms') },
    ];
    const choices = [
        { value: 'one-of', label: __('is one of', 'craftforms') },
        { value: 'any-of', label: __('includes any of', 'craftforms') },
        { value: 'all-of', label: __('includes all of', 'craftforms') },
        { value: 'none-of', label: __('is none of', 'craftforms') },
        { value: 'is-empty', label: __('is empty', 'craftforms') },
        { value: 'is-not-empty', label: __('is not empty', 'craftforms') },
    ];

    // A value the placement sets (Request type): one of a few, never a list.
    if (fieldObj?.isSystem) {
        return [{ value: 'equals', label: __('is', 'craftforms') }, { value: 'not-equals', label: __('is not', 'craftforms') }];
    }
    if (hasOptions(fieldObj)) {
        // The product-page evaluator never offered equals/not-equals on choice fields.
        return mode === MODE_FORM
            ? [{ value: 'equals', label: __('is', 'craftforms') }, { value: 'not-equals', label: __('is not', 'craftforms') }, ...choices]
            : choices;
    }
    if (mode === MODE_FORM && isNumberField(fieldObj)) {
        return [...text, ...numeric];
    }
    return text;
}

export function emptyCondition(mode) {
    return mode === MODE_FORM
        ? { id: generateConditionId(), field: '', operator: 'equals', value: '', values: [], valueSource: 'value', valueField: '' }
        : { id: generateConditionId(), field: '', operator: 'equals', value: '', values: [] };
}

function migrateToConditions(rule, mode) {
    if (rule?.conditions?.length > 0) {
        return mode === MODE_FORM
            ? rule.conditions.map((c) => ({ valueSource: 'value', valueField: '', ...c }))
            : rule.conditions;
    }
    if (!rule?.conditionField) return [emptyCondition(mode)];
    const legacy = {
        id: generateConditionId(),
        field: rule.conditionField,
        operator: rule.operator || 'equals',
        value: rule.conditionValue || '',
        values: rule.conditionValues || [],
    };
    return [mode === MODE_FORM ? { ...legacy, valueSource: 'value', valueField: '' } : legacy];
}

/** Editable draft for a saved rule (or a new one when `rule` is null). */
export function toDraft(rule, mode) {
    return {
        action: rule?.action || 'show',
        targets: rule?.targets || [],
        cssSelector: rule?.cssSelector || '',
        targetField: rule?.targetField || '',
        targetOptions: rule?.targetOptions || [],
        message: rule?.message || '',
        conditions: migrateToConditions(rule, mode),
        conditionLogic: rule?.conditionLogic || 'and',
    };
}

/** Draft → saved rule, byte-for-byte the shape the old Save Rule buttons produced. */
export function serializeRule(draft, mode) {
    const { action, targets, cssSelector, targetField, targetOptions, message, conditions, conditionLogic } = draft;
    const element = isElementAction(action);
    const option = isOptionAction(action);
    const block = mode === MODE_FORM && isBlockAction(action);
    const primary = conditions[0] || {};

    const rule = { action };
    if (mode === MODE_FORM) {
        rule.message = block ? message.trim() : '';
    }
    return Object.assign(rule, {
        targets: (element || option || block) ? [] : targets,
        cssSelector: element ? cssSelector.trim() : '',
        targetField: option ? targetField : '',
        targetOptions: option ? targetOptions : [],
        conditions,
        conditionLogic: conditions.length > 1 ? conditionLogic : 'and',
        conditionField: primary.field || '',
        operator: primary.operator || 'equals',
        conditionValue: primary.value || '',
        conditionValues: primary.values || [],
    });
}

/** A new rule, serialized and ready to append to the list. */
export function createRule(mode) {
    return { ...serializeRule(toDraft(null, mode), mode), id: generateRuleId() };
}

/** Deep copy with fresh ids, for "Duplicate". */
export function duplicateRule(rule) {
    const copy = JSON.parse(JSON.stringify(rule));
    if (Array.isArray(copy.conditions)) {
        copy.conditions = copy.conditions.map((c) => ({ ...c, id: generateConditionId() }));
    }
    if ('id' in copy) copy.id = generateRuleId();
    return copy;
}

/**
 * Problems that keep a draft from saving — the same checks the old editors used
 * to disable "Save Rule", per mode. Each entry: { key, message }.
 */
export function validateDraft(draft, mode, { conditionsOnly = false } = {}) {
    const problems = [];
    const { action, targets, cssSelector, targetField, targetOptions, message, conditions } = draft;

    if (!conditionsOnly) {
        if (mode === MODE_FORM && isBlockAction(action)) {
            if (message.trim() === '') problems.push({ key: 'target', message: __('Write the message visitors see while submission is blocked.', 'craftforms') });
        } else if (isOptionAction(action)) {
            if (!targetField || targetOptions.length === 0) problems.push({ key: 'target', message: __('Choose a field and at least one of its choices.', 'craftforms') });
        } else if (isElementAction(action)) {
            if (cssSelector.trim() === '') problems.push({ key: 'target', message: __('Enter a CSS selector.', 'craftforms') });
        } else if (targets.length === 0) {
            problems.push({ key: 'target', message: __('Choose at least one field.', 'craftforms') });
        }
    }

    if (conditions.length === 0) {
        problems.push({ key: 'conditions', message: __('Add at least one condition.', 'craftforms') });
    }

    conditions.forEach((c, i) => {
        const n = i + 1;
        const key = `condition-${c.id || i}`;
        if (!c.field) {
            /* translators: %d: condition number */
            problems.push({ key, message: sprintf(__('Condition %d: choose a field.', 'craftforms'), n) });
            return;
        }
        if (CHIP_OPERATORS.includes(c.operator) && (!c.values || c.values.length === 0)) {
            /* translators: %d: condition number */
            problems.push({ key, message: sprintf(__('Condition %d: choose at least one value.', 'craftforms'), n) });
            return;
        }
        if (CONTAINS_OPERATORS.includes(c.operator) && String(c.value ?? '').trim() === '') {
            /* translators: %d: condition number */
            problems.push({ key, message: sprintf(__('Condition %d: enter the text to look for.', 'craftforms'), n) });
            return;
        }
        if (mode === MODE_FORM && VALUE_OPERATORS.includes(c.operator)) {
            if (c.valueSource === 'field') {
                /* translators: %d: condition number */
                if (!c.valueField) problems.push({ key, message: sprintf(__('Condition %d: choose the field to compare with.', 'craftforms'), n) });
            } else if (NUMERIC_OPERATORS.includes(c.operator)) {
                if (c.value === '' || c.value == null || isNaN(parseFloat(c.value))) {
                    /* translators: %d: condition number */
                    problems.push({ key, message: sprintf(__('Condition %d: enter a number.', 'craftforms'), n) });
                }
            } else if (c.value === '' || c.value == null) {
                /* translators: %d: condition number */
                problems.push({ key, message: sprintf(__('Condition %d: enter a value.', 'craftforms'), n) });
            }
        }
    });

    return problems;
}

export function isRuleValid(rule, mode) {
    return validateDraft(toDraft(rule, mode), mode).length === 0;
}

// ── Plain-language summary ─────────────────────────────────────────────────

function listFormat(items, type) {
    if (items.length <= 1) return items[0] || '';
    try {
        const locale = (document.documentElement.lang || 'en').replace('_', '-');
        return new Intl.ListFormat(locale, { style: 'long', type }).format(items);
    } catch (e) {
        return items.join(', ');
    }
}

export function fieldLabel(fields, name) {
    return fields.find((f) => f.name === name)?.label || name || '';
}

export function optionLabel(fields, fieldName, value) {
    const opt = fields.find((f) => f.name === fieldName)?.options?.find((o) => (o.value ?? o.label) === value);
    return opt?.label || value;
}

/* translators: %s: a value typed or chosen in a condition, shown in quotes */
const quote = (text) => sprintf(__('“%s”', 'craftforms'), text);

const CONDITION_TEMPLATES = () => ({
    /* translators: 1: field name, 2: value */
    'equals': __('%1$s is %2$s', 'craftforms'),
    /* translators: 1: field name, 2: value */
    'not-equals': __('%1$s is not %2$s', 'craftforms'),
    /* translators: 1: field name, 2: text */
    'contains': __('%1$s contains %2$s', 'craftforms'),
    /* translators: 1: field name, 2: text */
    'not-contains': __('%1$s does not contain %2$s', 'craftforms'),
    /* translators: %1$s: field name */
    'is-empty': __('%1$s is empty', 'craftforms'),
    /* translators: %1$s: field name */
    'is-not-empty': __('%1$s is not empty', 'craftforms'),
    /* translators: 1: field name, 2: list of choices joined with "or" */
    'one-of': __('%1$s is %2$s', 'craftforms'),
    /* translators: 1: field name, 2: list of choices joined with "or" */
    'any-of': __('%1$s includes %2$s', 'craftforms'),
    /* translators: 1: field name, 2: list of choices joined with "and" */
    'all-of': __('%1$s includes %2$s', 'craftforms'),
    /* translators: 1: field name, 2: list of choices joined with "or" */
    'none-of': __('%1$s is not %2$s', 'craftforms'),
    /* translators: 1: field name, 2: number or field */
    'greater-than': __('%1$s is greater than %2$s', 'craftforms'),
    /* translators: 1: field name, 2: number or field */
    'less-than': __('%1$s is less than %2$s', 'craftforms'),
    /* translators: 1: field name, 2: number or field */
    'greater-equal': __('%1$s is at least %2$s', 'craftforms'),
    /* translators: 1: field name, 2: number or field */
    'less-equal': __('%1$s is at most %2$s', 'craftforms'),
});

const ACTION_TEMPLATES = () => ({
    /* translators: 1: list of fields, 2: the conditions */
    'show': __('Show %1$s when %2$s', 'craftforms'),
    /* translators: 1: list of fields, 2: the conditions */
    'hide': __('Hide %1$s when %2$s', 'craftforms'),
    /* translators: 1: list of fields, 2: the conditions */
    'disable': __('Disable %1$s when %2$s', 'craftforms'),
    /* translators: 1: list of fields, 2: the conditions */
    'enable': __('Enable %1$s when %2$s', 'craftforms'),
    /* translators: 1: CSS selector, 2: the conditions */
    'show-element': __('Show elements matching %1$s when %2$s', 'craftforms'),
    /* translators: 1: CSS selector, 2: the conditions */
    'hide-element': __('Hide elements matching %1$s when %2$s', 'craftforms'),
    /* translators: 1: list of choices, 2: field name, 3: the conditions */
    'show-option': __('Show %1$s in %2$s when %3$s', 'craftforms'),
    /* translators: 1: list of choices, 2: field name, 3: the conditions */
    'hide-option': __('Hide %1$s in %2$s when %3$s', 'craftforms'),
    /* translators: %1$s: the conditions */
    'block-submit': __('Block submission when %1$s', 'craftforms'),
});

/**
 * Split a translated template on its %n$s placeholders, so the parts can be
 * rendered as React nodes (bold names) while translators keep full sentences.
 * Returns an array of strings and { arg: n } markers.
 */
export function splitTemplate(template) {
    const out = [];
    const re = /%(\d+)\$s/g;
    let last = 0;
    let m;
    while ((m = re.exec(template)) !== null) {
        if (m.index > last) out.push(template.slice(last, m.index));
        out.push({ arg: Number(m[1]) });
        last = re.lastIndex;
    }
    if (last < template.length) out.push(template.slice(last));
    return out;
}

const MISSING = '…';

/**
 * Structured summary of one condition: { template, args } where args are
 * { text, strong } pieces. Rendering stays in the view.
 */
export function describeCondition(cond, fields) {
    const templates = CONDITION_TEMPLATES();
    const template = templates[cond.operator] || templates.equals;
    const field = { text: fieldLabel(fields, cond.field) || MISSING, strong: true };

    let rhs;
    if (VALUE_HIDDEN_OPERATORS.includes(cond.operator)) {
        rhs = null;
    } else if (cond.valueSource === 'field' && VALUE_OPERATORS.includes(cond.operator)) {
        rhs = { text: fieldLabel(fields, cond.valueField) || MISSING, strong: true };
    } else if (CHIP_OPERATORS.includes(cond.operator)) {
        const labels = (cond.values || []).map((v) => quote(optionLabel(fields, cond.field, v)));
        rhs = { text: labels.length ? listFormat(labels, cond.operator === 'all-of' ? 'conjunction' : 'disjunction') : MISSING };
    } else {
        const v = cond.value;
        rhs = { text: v === '' || v == null ? MISSING : quote(optionLabel(fields, cond.field, v)) };
    }
    return { template, args: rhs ? [field, rhs] : [field] };
}

/**
 * Structured summary of a whole rule: { template, args } where one arg may be
 * { conditions: [...describeCondition], logic } for the view to join.
 */
export function describeRule(rule, fields, mode) {
    const templates = ACTION_TEMPLATES();
    const action = rule.action || 'show';
    const conditions = rule.conditions?.length > 0
        ? rule.conditions
        : [{ field: rule.conditionField, operator: rule.operator, value: rule.conditionValue, values: rule.conditionValues }];
    const condArg = {
        conditions: conditions.map((c) => describeCondition(c, fields)),
        logic: conditions.length > 1 && rule.conditionLogic === 'or' ? 'or' : 'and',
    };

    if (mode === MODE_FORM && isBlockAction(action)) {
        return { template: templates['block-submit'], args: [condArg] };
    }
    if (isElementAction(action)) {
        return { template: templates[action], args: [{ text: rule.cssSelector || MISSING, code: true }, condArg] };
    }
    if (isOptionAction(action)) {
        const opts = (rule.targetOptions || []).map((v) => quote(optionLabel(fields, rule.targetField, v)));
        return {
            template: templates[action],
            args: [
                { text: opts.length ? listFormat(opts, 'conjunction') : MISSING },
                { text: fieldLabel(fields, rule.targetField) || MISSING, strong: true },
                condArg,
            ],
        };
    }
    const names = (rule.targets || []).map((t) => fieldLabel(fields, t));
    return {
        template: templates[action] || templates.show,
        args: [{ text: names.length ? listFormat(names, 'conjunction') : MISSING, strong: true }, condArg],
    };
}

export { listFormat };
