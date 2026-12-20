/**
 * Format a card-option price for the block editor preview.
 *
 * Mirrors the frontend template built by PHP `format_option_price()`:
 * `+{{form.currency}}<formatted-number>`. The frontend fills `{{form.currency}}` with
 * the symbol of the form's currency (the site currency; the WooCommerce currency on a
 * product page). The visitor never typed that tag, so the editor shows the site
 * currency's symbol too, worked out the same way (`Intl`, as the web component's
 * `_priceData()`). Only without a currency (old editor data) is the tag kept.
 *
 * The number is formatted per the site `craftforms_number_format` setting, exposed to
 * the editor via `window.craftformsBlocksData.numberFormat`. This is a direct port of
 * the web component's `_formatPrice` (src/webcomponents/craftforms-form.js), which
 * produces output identical to PHP `format_option_price()`.
 *
 * @param {number|string} price Raw option price.
 * @return {string} e.g. `+$1,234.50`
 */
export function formatCardPrice(price) {
    const format = window.craftformsBlocksData?.numberFormat || 'dot_comma';
    const n = parseFloat(price);
    const num = isNaN(n) ? '0.00' : formatNumber(n, format);
    return `+${currencySymbol(window.craftformsBlocksData?.currency)}${num}`;
}

/**
 * The symbol the frontend puts in `{{form.currency}}` for a currency code ("USD" → "$").
 * The tag itself when there is no code, the code when the browser doesn't know it.
 *
 * @param {string} code ISO 4217 code.
 * @return {string}
 */
export function currencySymbol(code) {
    if (!code) {
        return '{{form.currency}}';
    }
    try {
        return new Intl.NumberFormat('en', {
            style: 'currency',
            currency: code,
            minimumFractionDigits: 0,
            maximumFractionDigits: 0,
        }).formatToParts(0).find((p) => p.type === 'currency')?.value ?? code;
    } catch (e) {
        return code;
    }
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
