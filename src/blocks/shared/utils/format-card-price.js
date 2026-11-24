/**
 * Format a card-option price for the block editor preview.
 *
 * Mirrors the frontend template built by PHP `format_option_price()`:
 * `+{{form.currency}}<formatted-number>`. The `{{form.currency}}` merge tag is left
 * unresolved on purpose — like other dynamic-tag elements, it is shown literally in
 * the editor and only resolved to the currency symbol on the frontend.
 *
 * The number is formatted per the site `craftforms_number_format` setting, exposed to
 * the editor via `window.craftformsBlocksData.numberFormat`. This is a direct port of
 * the web component's `_formatPrice` (src/webcomponents/craftforms-form.js), which
 * produces output identical to PHP `format_option_price()`.
 *
 * @param {number|string} price Raw option price.
 * @return {string} e.g. `+{{form.currency}}1,234.50`
 */
export function formatCardPrice(price) {
    const format = window.craftformsBlocksData?.numberFormat || 'dot_comma';
    const n = parseFloat(price);
    const num = isNaN(n) ? '0.00' : formatNumber(n, format);
    return `+{{form.currency}}${num}`;
}

function formatNumber(n, format) {
    const [intPart, decPart] = n.toFixed(2).split('.');
    const thousands = (s, sep) => s.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
    const NBSP = String.fromCharCode(0xa0);
    switch (format) {
        case 'comma_dot':   return thousands(intPart, '.') + ',' + decPart;
        case 'comma_space': return thousands(intPart, NBSP) + ',' + decPart;
        case 'dot_space':   return thousands(intPart, NBSP) + '.' + decPart;
        default:            return thousands(intPart, ',') + '.' + decPart;
    }
}

/**
 * Plain formatted number (no currency, no sign) per the site number format,
 * for editor previews such as the price builder's example total.
 *
 * @param {number|string} price
 * @return {string} e.g. `1,234.50`
 */
export function formatPriceNumber(price) {
    const format = window.craftformsBlocksData?.numberFormat || 'dot_comma';
    const n = parseFloat(price);
    return isNaN(n) ? '0.00' : formatNumber(n, format);
}
