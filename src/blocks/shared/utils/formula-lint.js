// Use the runtime wp.i18n global rather than importing '@wordpress/i18n' — this module is
// shared by both the Gutenberg bundle and the admin bundle, and the admin webpack config
// does not resolve the package import (admin code reads `wp.i18n` off the global instead).
const __ = (typeof wp !== 'undefined' && wp.i18n && wp.i18n.__) ? wp.i18n.__ : (s) => s;

/**
 * Lint a formula / smart-variable expression for common authoring mistakes that
 * evaluate silently-wrong rather than erroring. Returns an array of human-readable
 * warning strings (empty when the expression looks fine).
 *
 * These are advisory only — the expression still runs. The guard exists because the
 * evaluator is a Symfony ExpressionLanguage port whose operator set differs from the
 * "^ = power" convention people expect from Excel / calculators / most CPO plugins.
 *
 * @param {string} expr
 * @returns {string[]}
 */
export function lintFormula(expr) {
    const warnings = [];
    if (!expr || typeof expr !== 'string') {
        return warnings;
    }

    // `^` is BITWISE XOR here (low precedence, integer-coercing), NOT exponentiation.
    // This is the single most common trap: `(a)^2` silently returns garbage.
    if (expr.indexOf('^') !== -1) {
        warnings.push(
            __(
                '“^” is the bitwise XOR operator here, not a power. For exponentiation use ** or pow() — e.g. (base)**2 or pow(base, 2).',
                'craftforms'
            )
        );
    }

    // {{ name }} is the tag syntax of texts and emails. In a formula the braces start a
    // hash, so the whole formula fails: the price can't be worked out and the form
    // can't be sent (accionatura.cat, 2026-12-12).
    if (/\{\{[^}]*\}\}/.test(expr)) {
        warnings.push(
            __(
                'Formulas use plain names, without {{ }}: write amount * 2, not {{ amount }} * 2. With the braces the formula can’t be calculated.',
                'craftforms'
            )
        );
    }

    return warnings;
}

/**
 * Convenience: lint several expression strings at once (e.g. every condition of a
 * conditional variable) and return the de-duplicated union of warnings.
 *
 * @param {Array<string|undefined|null>} exprs
 * @returns {string[]}
 */
export function lintFormulas(exprs) {
    const seen = new Set();
    (exprs || []).forEach(e => lintFormula(e).forEach(w => seen.add(w)));
    return [...seen];
}

const BOOLEAN_FUNCTIONS = [
    'is_empty', 'is_null', 'is_numeric', 'is_email', 'is_url', 'is_int', 'is_float',
    'is_date_between', 'is_time_between'
];

// Heuristic: does this expression look like a boolean guard (an IF condition) rather
// than a result to use as a value? Skips ternaries (`cond ? a : b`) and anything doing
// arithmetic/concatenation, since those are legitimate value formulas that may happen
// to contain a comparison.
function looksLikeBooleanGuard(expr) {
    const s = (typeof expr === 'string' ? expr : '').trim();
    if (!s || s.includes('?')) {
        return false;
    }
    if (/\|\||&&/.test(s)) {
        return true;
    }
    const soleBooleanCall = new RegExp(`^!?\\s*(${BOOLEAN_FUNCTIONS.join('|')})\\s*\\([^)]*\\)\\s*$`);
    if (soleBooleanCall.test(s)) {
        return true;
    }
    if (/[+\-*/~]/.test(s)) {
        return false;
    }
    return /(==|!=|>=|<=|>|<)/.test(s);
}

/**
 * Lint an expression that is used as a VALUE (e.g. a condition's THEN result, a
 * conditional variable's ELSE/default, or a fallback value) rather than a condition
 * guard. Adds a warning when the expression looks like it evaluates to a plain
 * true/false instead of the value the author most likely intended to use.
 *
 * @param {string} expr
 * @returns {string[]}
 */
export function lintValueExpr(expr) {
    const warnings = lintFormula(expr);
    if (looksLikeBooleanGuard(expr)) {
        warnings.push(
            __(
                'This looks like a condition (it evaluates to true/false), not a value. Move it into an “IF” condition, and put the actual value/formula to use here instead.',
                'craftforms'
            )
        );
    }
    return warnings;
}

/**
 * Convenience: lintValueExpr() over several strings, de-duplicated union of warnings.
 *
 * @param {Array<string|undefined|null>} exprs
 * @returns {string[]}
 */
export function lintValueExprs(exprs) {
    const seen = new Set();
    (exprs || []).forEach(e => lintValueExpr(e).forEach(w => seen.add(w)));
    return [...seen];
}
