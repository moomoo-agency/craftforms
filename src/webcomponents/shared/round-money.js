/**
 * CraftForms' one rounding rule, as the server has it (Formula_Evaluator::round_value()):
 * clean the value to 15 significant digits, then round half away from zero.
 *
 * Number#toFixed(2) and Math.round(x * 100) / 100 work on the binary value, so an amount
 * that is exactly half a cent in decimal comes out a cent low: 585.775 is stored as
 * 585.77499999…, toFixed gives 585.77 while the server gives 585.78. The same happens to
 * sums that land a hair below the half (16.2 + 0.825 = 17.024999999999995). The submitted
 * price then differs from the server's and the submission is rejected (price_mismatch).
 *
 * @param {number|string} value
 * @param {number} precision Decimals; negative rounds to tens, hundreds…
 * @returns {number} NaN or ±Infinity stay as they are.
 */
export function roundTo(value, precision = 0) {
    const n = Number(value);
    if (!Number.isFinite(n)) return n;
    const p = Math.trunc(Number(precision)) || 0;
    const f = Math.pow(10, Math.abs(p));
    const clean = Number(Math.abs(n).toPrecision(15));
    const scaled = Number((p >= 0 ? clean * f : clean / f).toPrecision(15));
    const r = Math.round(scaled);
    const out = p >= 0 ? r / f : r * f;
    return n < 0 && out !== 0 ? -out : out;
}

/**
 * A money amount rounded to 2 decimals (roundTo()); 0 for anything that is not a number.
 *
 * @param {number|string} value
 * @returns {number}
 */
export function roundMoney(value) {
    const n = roundTo(value, 2);
    return Number.isFinite(n) ? n : 0;
}
