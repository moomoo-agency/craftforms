import getTokens from '../../../packages/getTokens';

/**
 * Collect every expression string a transformation (smart variable) evaluates,
 * across its type-specific shapes — mirrors the branches read by the runtime's
 * _buildFinalPool()/_resolveDataStore() in craftforms-form.js.
 */
function collectExpressions(transformation) {
    if (!transformation) return [];
    const exprs = [];

    if (transformation.type === 'table') {
        if (transformation.colVar) exprs.push(String(transformation.colVar));
        if (transformation.rowVar) exprs.push(String(transformation.rowVar));
    } else if (transformation.type === 'conditional') {
        (transformation.conditions || []).forEach(c => {
            if (c?.when) exprs.push(String(c.when));
            if (c?.value != null && c.value !== '') exprs.push(String(c.value));
        });
        if (transformation.conditionDefault) exprs.push(String(transformation.conditionDefault));
    } else if (transformation.type === 'role') {
        (transformation.roleRules || []).forEach(r => {
            if (r?.value != null && r.value !== '') exprs.push(String(r.value));
        });
        if (transformation.value != null && transformation.value !== '') exprs.push(String(transformation.value));
    } else if (transformation.value != null && transformation.value !== '') {
        exprs.push(String(transformation.value));
    }

    return exprs;
}

/**
 * Field/variable names a smart variable's own expression(s) read from. Malformed
 * expressions are skipped rather than thrown — this is an advisory guard, not a validator.
 *
 * @param {object} transformation
 * @returns {Set<string>}
 */
export function getTransformationIdentifiers(transformation) {
    const ids = new Set();
    collectExpressions(transformation).forEach(expr => {
        try {
            getTokens(expr).forEach(t => ids.add(t));
        } catch (e) {
            // Ignore — advisory guard only.
        }
    });
    return ids;
}

/**
 * Does this smart variable's expression read from any of the given field names?
 * Used to flag a circular dependency: a rule that shows/hides field X based on a
 * smart variable whose own value is computed FROM field X will oscillate — the
 * runtime's fixed-point resolver may never settle on a stable show/hide state.
 *
 * @param {object} transformation
 * @param {string[]} fieldNames
 * @returns {string[]} the subset of fieldNames the expression actually references
 */
export function findCircularFieldRefs(transformation, fieldNames) {
    if (!transformation || !fieldNames?.length) return [];
    const ids = getTransformationIdentifiers(transformation);
    return fieldNames.filter(name => name && ids.has(name));
}
