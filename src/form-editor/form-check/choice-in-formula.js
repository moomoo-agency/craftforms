import { tokenize } from 'expression-language';

/**
 * A choice field used as a number in the price formula while its choices are texts
 * (2.6.9; accionatura.cat, 2026-12-31: formula "quota", choices "anual" and "mensual").
 * An option's Price is not the field's value: it reaches a formula only through a
 * Linked smart variable, so the page showed 0 and the server refused the form.
 *
 * Pure: nothing here touches the editor. See kb/craftforms/features/CHECK_FORM_2.6.1.md.
 */

const SINGLE_CHOICE = new Set(['craftforms/radio-field', 'craftforms/select-field']);
const MATH = new Set(['+', '-', '*', '/', '%', '**']);
// Functions whose arguments are numbers; in any other a text can be right.
const MATH_FUNCTIONS = new Set(['round', 'ceil', 'floor', 'abs', 'sqrt', 'pow', 'min', 'max']);

const isNumber = (v) => v !== '' && !Number.isNaN(Number(v));
const hasPrice = (o) => o && o.price !== undefined && o.price !== null && o.price !== '' && !Number.isNaN(parseFloat(o.price));

/**
 * Where the formula uses `name` as a number: as the result, in arithmetic, or in a math
 * function. A comparison (quota == "anual"), a condition (quota ? 1 : 2), text joining
 * (~), a list and any other function don't count.
 *
 * @param {string} formula
 * @param {string} name
 * @returns {number[]} Start positions, 0-based.
 */
export function numberUses(formula, name) {
    let tokens;
    try {
        tokens = tokenize(formula).tokens;
    } catch (e) {
        return [];
    }
    const at = [];
    // Open brackets: true where a value inside is a number.
    const stack = [true];
    tokens.forEach((t, i) => {
        const prev = tokens[i - 1];
        const next = tokens[i + 1];
        if (t.type === 'punctuation' && ['(', '[', '{'].includes(t.value)) {
            const inside = t.value === '('
                && (prev?.type === 'name' ? MATH_FUNCTIONS.has(prev.value) : true);
            stack.push(inside && stack[stack.length - 1]);
            return;
        }
        if (t.type === 'punctuation' && [')', ']', '}'].includes(t.value)) {
            stack.pop();
            return;
        }
        if (t.type !== 'name' || t.value !== name || !stack[stack.length - 1]) return;
        const before = !prev
            || (prev.type === 'operator' && MATH.has(prev.value))
            || (prev.type === 'punctuation' && ['(', ',', '?', ':'].includes(prev.value));
        const after = !next || next.type === 'end of expression'
            || (next.type === 'operator' && MATH.has(next.value))
            || (next.type === 'punctuation' && [')', ',', ':'].includes(next.value));
        // Token cursors are 1-based.
        if (before && after) at.push(t.cursor - 1);
    });
    return at;
}

/**
 * @param {Object}      args
 * @param {string}      args.formula
 * @param {Object[]}    args.blocks Every block of the form, flat.
 * @param {Set<string>} args.taken  Smart variable names: one with the field's name replaces its value.
 * @param {Object[]}    [args.transformations] The form's own smart variables: a price variable it has is used again.
 * @returns {{name: string, sample: string, fix: Object|null}[]} fix: the formula with the option
 *   prices ({where, from, to, newVar}), or null when the options have none.
 */
export function textChoicesAsNumbers({ formula, blocks, taken, transformations = [] }) {
    if (!formula) return [];
    const out = [];
    blocks.forEach((b) => {
        const a = b?.attributes || {};
        if (!SINGLE_CHOICE.has(b?.name) || !a.name || a.multiple || a.optionsSource || taken.has(a.name)) return;
        const options = Array.isArray(a.options) ? a.options : [];
        const values = options.map((o) => String(o?.value ?? o?.label ?? '').trim()).filter(Boolean);
        // One number among them (5, 10, "other"): the formula can be right for the rest.
        if (!values.length || values.some(isNumber) || out.some((o) => o.name === a.name)) return;
        const uses = numberUses(formula, a.name);
        if (!uses.length) return;

        let fix = null;
        if (options.some(hasPrice)) {
            const existing = transformations.find((t) => t?.type === 'linked' && t.name && t.linkedField === a.name && t.lookupColumn === 'price');
            const used = (n) => taken.has(n) || blocks.some((x) => x?.attributes?.name === n);
            let varName = existing ? existing.name : `${a.name}_price`;
            for (let n = 2; !existing && used(varName); n++) varName = `${a.name}_price_${n}`;
            let to = formula;
            [...uses].reverse().forEach((i) => {
                to = to.slice(0, i) + varName + to.slice(i + a.name.length);
            });
            fix = {
                where: 'formula',
                from: formula,
                to,
                // The variable "Build price from options" makes.
                newVar: existing ? null : {
                    name: varName,
                    type: 'linked',
                    linkedField: a.name,
                    lookupColumn: 'price',
                    lookupStrategy: 'exact',
                    defValue: '0',
                    expose: false,
                    submissionLabel: '',
                },
            };
        }
        out.push({ name: a.name, sample: values[0], fix });
    });
    return out;
}
