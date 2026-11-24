/**
 * format_price(value): a number written the way this site writes prices
 * (Settings → Currency → Number format), always with two decimals, the same
 * as {{form.price}}: 1,205.05 · 1.205,05 · 1 205,05 · 1 205.05.
 *
 *   {{form.currency}} {{ format_price(field.total) }}   →   € 1.205,05
 *
 * Mirrors craftforms_format_price() in PHP, so an InfoBlock and an email show
 * the same text. A value that isn't a number (empty, text) gives 0.00.
 */

const FORMATS = {
    dot_comma: ['.', ','],
    comma_dot: [',', '.'],
    comma_space: [',', ' '],
    dot_space: ['.', ' '],
};

/** The site's number format: printed by PHP for the page, the editor or admin, or carried by the form. */
export function siteNumberFormat() {
    if (typeof window === 'undefined') {
        return 'dot_comma';
    }
    const fromData = window.craftformsData?.numberFormat
        || window.craftformsBlocksData?.numberFormat
        || window.craftformsFormat?.numberFormat;
    if (fromData) {
        return fromData;
    }
    const form = typeof document !== 'undefined' && document.querySelector('craftforms-form[data-number-format]');
    return (form && form.dataset.numberFormat) || 'dot_comma';
}

/**
 * A value as a number. Text typed in the site's format ("1.205,05", "9,5") is read
 * in that format, by the rule the form and the submit price use (localizedNumber()
 * in the form component, Formula_Evaluator::localized_number() in PHP); anything else
 * ("1205.05") as it is. Spaces are dropped (a thousands mark in two formats).
 */
export function toNumber(value, format) {
    if (typeof value === 'number') {
        return Number.isFinite(value) ? value : 0;
    }
    if (typeof value !== 'string') {
        const n = Number(value);
        return Number.isFinite(n) ? n : 0;
    }
    let s = value.trim().replace(/[ \u00a0]/g, '');
    if (format === 'comma_dot' || format === 'comma_space') {
        if (/^-?\d+,\d+$/.test(s)) {
            s = s.replace(',', '.');
        } else if (format === 'comma_dot' && /^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) {
            s = s.replace(/\./g, '').replace(',', '.');
        }
    } else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) {
        s = s.replace(/,/g, '');
    }
    const n = Number(s);
    return s !== '' && Number.isFinite(n) ? n : 0;
}

/**
 * Rounded to cents, half away from zero, as PHP's round(): 1.005 → 1.01 (a plain
 * Math.round(n * 100) gives 1.00, since 1.005 is stored as 1.00499…).
 */
function roundCents(n) {
    const abs = Math.abs(n);
    if (abs < 0.000001) {
        return 0;
    }
    const cents = Math.round(Number(abs.toFixed(10) + 'e2'));
    return Math.sign(n) * Number(cents + 'e-2');
}

export function formatPrice(value, format = 'dot_comma') {
    const [dec, thousands] = FORMATS[format] || FORMATS.dot_comma;
    // Rounded first, so a value that rounds to 0 shows no minus sign.
    const n = roundCents(toNumber(value, format));
    const negative = n < 0;
    const [intPart, decPart] = Math.abs(n).toFixed(2).split('.');
    const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, thousands);
    return (negative ? '-' : '') + grouped + dec + decPart;
}

export default function (context, value) {
    return formatPrice(value, siteNumberFormat());
}
