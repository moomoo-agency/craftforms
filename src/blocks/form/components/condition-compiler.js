/**
 * Field-condition rules as expressions: the same compiler for the Field Conditions
 * modal (PRO), step jump rules and block / text "Show if" (free). Kept apart from
 * the modal so the free editor uses it without the modal.
 */
const NUMERIC_OPS = {
    'greater-than':  '>',
    'less-than':     '<',
    'greater-equal': '>=',
    'less-equal':    '<=',
};

/**
 * Compute the right-hand operand for a comparison.
 * - field-to-field    → raw field name (unquoted → reference in the value pool)
 * - numeric operator  → raw numeric literal (unquoted → numeric comparison)
 * - otherwise         → quoted string literal
 */
function buildRhs(op, value, valueSource, valueField) {
    if (valueSource === 'field' && valueField) return valueField;
    if (NUMERIC_OPS[op]) return String(value === '' || value == null ? 0 : value);
    return `'${value}'`;
}

/**
 * Whether a form field holds a LIST of values (checkbox group, multi-select). Such a field
 * must be compared with includes(): `field == 'x'` only happens to work in the browser (JS
 * loose equality turns ['x'] into 'x') and is false on the server, which then treats the
 * condition as unmet — e.g. drops a "show when ticked" field's value from the submission.
 */
export function isMultiValueField(fieldObj) {
    return fieldObj?.type === 'craftforms/checkboxes-field'
        || (fieldObj?.type === 'craftforms/select-field' && !!fieldObj?.multiple);
}

/**
 * Case-insensitive "text contains" over a single-value field. The !!field guard keeps an
 * empty field from matching: the client's lower() stringifies null to "null".
 * Mirrored in PHP by WC_Product_Page::build_single_condition_expr().
 */
function buildContainsExpr(field, value) {
    return `(!!${field} && includes(${containsLiteral(value)}, lower(${field})))`;
}

/**
 * Lower-cased string literal for a contains needle. Quotes with whichever quote mark the
 * text doesn't contain: the client lexer keeps backslash escapes (`'o\'brien'` stays
 * o\'brien) while the server strips them, so escaping would break browser/server parity.
 */
function containsLiteral(value) {
    const text = String(value ?? '').toLowerCase();
    if (!text.includes("'")) return `'${text}'`;
    if (!text.includes('"')) return `"${text}"`;
    return `'${text.replace(/'/g, '')}'`; // both kinds of quote: match without the apostrophes
}

/**
 * Build a single-condition expression string.
 */
function buildSingleConditionExpr(field, op, value, values = [], valueSource = 'value', valueField = '', isMulti = false) {
    if (NUMERIC_OPS[op]) {
        return `${field} ${NUMERIC_OPS[op]} ${buildRhs(op, value, valueSource, valueField)}`;
    }
    if (isMulti && valueSource !== 'field') {
        switch (op) {
            case 'equals':     return `includes('${value}', ${field})`;
            case 'not-equals': return `!includes('${value}', ${field})`;
            case 'one-of': {
                const parts = values.map(v => `includes('${v}', ${field})`);
                return parts.length > 1 ? `(${parts.join(' || ')})` : (parts[0] || 'false');
            }
        }
    }
    switch (op) {
        case 'equals':      return `${field} == ${buildRhs(op, value, valueSource, valueField)}`;
        case 'not-equals':  return `${field} != ${buildRhs(op, value, valueSource, valueField)}`;
        case 'contains':     return buildContainsExpr(field, value);
        case 'not-contains': return `!${buildContainsExpr(field, value)}`;
        case 'is-empty':    return `!${field}`;
        case 'is-not-empty': return `!!${field}`;
        case 'one-of': {
            const parts = values.map(v => `${field} == '${v}'`);
            return parts.length > 1 ? `(${parts.join(' || ')})` : (parts[0] || 'false');
        }
        case 'any-of': {
            const parts = values.map(v => `includes('${v}', ${field})`);
            return parts.length > 1 ? `(${parts.join(' || ')})` : (parts[0] || 'false');
        }
        case 'all-of': {
            const parts = values.map(v => `includes('${v}', ${field})`);
            return parts.length > 1 ? `(${parts.join(' && ')})` : (parts[0] || 'false');
        }
        case 'none-of': {
            const parts = values.map(v => `!includes('${v}', ${field})`);
            return parts.length > 1 ? `(${parts.join(' && ')})` : (parts[0] || 'true');
        }
        default: return `${field} == ${buildRhs(op, value, valueSource, valueField)}`;
    }
}

/**
 * Build the full expression for a rule, supporting multi-condition (AND/OR).
 * Falls back to legacy single-condition format for backward compat.
 */
export function buildRuleExpr(rule, multiFields = new Set()) {
    if (rule.conditions && rule.conditions.length > 0) {
        const parts = rule.conditions.map(c =>
            buildSingleConditionExpr(c.field, c.operator, c.value || '', c.values || [], c.valueSource || 'value', c.valueField || '', multiFields.has(c.field))
        );
        if (parts.length === 1) return parts[0];
        const joiner = rule.conditionLogic === 'or' ? ' || ' : ' && ';
        return `(${parts.join(joiner)})`;
    }
    // Legacy single-condition
    return buildSingleConditionExpr(
        rule.conditionField, rule.operator,
        rule.conditionValue || '', rule.conditionValues || [],
        'value', '', multiFields.has(rule.conditionField)
    );
}
