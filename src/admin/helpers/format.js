/**
 * Shared date and money formatting for the admin screens.
 *
 * Dates follow the site's Settings > General date/time format and timezone
 * (via the wp-date script, enqueued as a dependency of every admin page).
 * Money follows CraftForms Settings > Ecommerce: currency and number format
 * (window.craftformsFormat, printed before each admin script).
 */

/**
 * A field label as plain text. Labels are rich text in the editor, so a stored
 * displayName can hold markup such as <strong>; React would show the tags.
 * DOMParser reads the text only (it runs no scripts and loads nothing).
 */
export const plainLabel = (label) => {
    const raw = String(label ?? '');
    if (!/[<&]/.test(raw)) {
        return raw.trim();
    }
    const text = typeof DOMParser !== 'undefined'
        ? new DOMParser().parseFromString(raw, 'text/html').body.textContent || ''
        : raw.replace(/<[^>]*>/g, '');
    return text.replace(/\s+/g, ' ').trim();
};

const wpDate = () => (typeof window !== 'undefined' ? window.wp?.date : undefined);

const formatSettings = () => (typeof window !== 'undefined' && window.craftformsFormat) || {};

const EMPTY = '—';

// Values arrive in three shapes:
//  - "2026-10-15 09:06:00": MySQL DATETIME in the SITE's timezone (post_date, current_time('mysql'));
//  - "2026-11-14": a calendar day (booking dates), which has no timezone at all;
//  - "2026-10-15T09:06:00+00:00" / "...Z": an absolute moment (DATE_ATOM, gmdate('c')).
// Only the last may go through `new Date()` as-is: the browser would read the first two
// as ITS local time, shifting times by the viewer's offset and booking days by one.
const isBlank = (value) => value === null || value === undefined || value === '' || value === '0000-00-00 00:00:00';

const DAY_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const NAIVE = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/;

/** The site's UTC offset as "+02:00" (fallback when wp.date can't parse in the site zone). */
const siteOffset = () => {
    const hours = Number(wpDate()?.getSettings?.().timezone?.offset) || 0;
    const sign = hours < 0 ? '-' : '+';
    const total = Math.round(Math.abs(hours) * 60);
    return `${sign}${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

/** An absolute Date for any of the three shapes, read in the site's timezone. */
const toSiteDate = (value) => {
    if (value instanceof Date || typeof value === 'number') {
        return new Date(value);
    }
    const str = String(value).trim();
    // Noon keeps a calendar day on the same day whatever the zone's DST shift.
    const naive = DAY_ONLY.test(str) ? `${str} 12:00:00` : (NAIVE.test(str) ? str.replace('T', ' ') : null);
    if (naive === null) {
        return new Date(str);
    }
    const date = wpDate();
    if (date?.getDate) {
        // wp.date's getDate() parses a zone-less string in the site's timezone.
        return date.getDate(naive);
    }
    return new Date(`${naive.replace(' ', 'T')}${siteOffset()}`);
};

const fallback = (value, options) => {
    const date = toSiteDate(value);
    return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString(undefined, options);
};

const format = (value, kind) => {
    if (isBlank(value)) {
        return EMPTY;
    }
    const date = wpDate();
    if (date?.dateI18n && date?.getSettings) {
        const { formats = {} } = date.getSettings();
        const dayOnly = typeof value === 'string' && DAY_ONLY.test(value.trim());
        const pattern = kind === 'date' || dayOnly
            ? (formats.date || 'F j, Y')
            : `${formats.date || 'F j, Y'} ${formats.time || 'g:i a'}`;
        const moment = toSiteDate(value);
        if (Number.isNaN(moment.getTime())) {
            return String(value);
        }
        // An absolute moment, so dateI18n renders it in the site's timezone.
        return date.dateI18n(pattern, moment);
    }
    return fallback(value, kind === 'date'
        ? { year: 'numeric', month: 'short', day: 'numeric' }
        : { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
};

/**
 * Compact date and time for dense lists: short month, the year only when it
 * isn't this year, the site's time format ("Oct 15, 9:06 am" / "Oct 15, 2025, 9:06 am").
 * Month names stay localized (wp.date's dateI18n).
 */
export const formatDateTimeShort = (value) => {
    if (isBlank(value)) {
        return EMPTY;
    }
    const date = wpDate();
    const moment = toSiteDate(value);
    if (Number.isNaN(moment.getTime())) {
        return String(value);
    }
    if (date?.dateI18n && date?.getSettings) {
        const { formats = {} } = date.getSettings();
        const thisYear = date.dateI18n('Y', new Date()) === date.dateI18n('Y', moment);
        return date.dateI18n(`${thisYear ? 'M j' : 'M j, Y'}, ${formats.time || 'g:i a'}`, moment);
    }
    const thisYear = moment.getFullYear() === new Date().getFullYear();
    return moment.toLocaleString(undefined, thisYear
        ? { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }
        : { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
};

/** Date and time, in the site's formats ("October 15, 2026 9:06 am"). */
export const formatDateTime = (value) => format(value, 'datetime');

/** Date only, in the site's date format ("October 15, 2026"). */
export const formatDate = (value) => format(value, 'date');

const SEPARATORS = {
    dot_comma:   { decimal: '.', thousands: ',' },
    comma_dot:   { decimal: ',', thousands: '.' },
    comma_space: { decimal: ',', thousands: ' ' },
    dot_space:   { decimal: '.', thousands: ' ' },
};

/** A number in the CraftForms number format, two decimals ("1.234,56"). */
export const formatNumber = (amount, decimals = 2) => {
    const n = Number(amount);
    if (!Number.isFinite(n)) {
        return EMPTY;
    }
    const { decimal, thousands } = SEPARATORS[formatSettings().numberFormat] || SEPARATORS.dot_comma;
    const [whole, fraction] = Math.abs(n).toFixed(decimals).split('.');
    const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, thousands);
    return `${n < 0 ? '-' : ''}${grouped}${fraction ? decimal + fraction : ''}`;
};

const symbolFor = (currency) => {
    try {
        const part = new Intl.NumberFormat('en', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' })
            .formatToParts(0)
            .find((p) => p.type === 'currency');
        return part?.value || currency;
    } catch (e) {
        return currency;
    }
};

/**
 * Money in the CraftForms number format with the currency symbol in front:
 * "€1.234,56", "$105.00", "CHF 12.00". `currency` defaults to the site's
 * CraftForms currency; amounts are in major units (105.5, not 10550).
 * Pass `decimals = 0` for zero-decimal currencies (JPY).
 */
export const formatMoney = (amount, currency, decimals = 2) => {
    const code = String(currency || formatSettings().currency || 'USD').toUpperCase();
    const number = formatNumber(amount, decimals);
    if (number === EMPTY) {
        return EMPTY;
    }
    const symbol = symbolFor(code);
    // Letter symbols ("CHF", "kr") read as a word, so they get a space.
    const sep = /^[A-Za-z]/.test(symbol) ? ' ' : '';
    return number.startsWith('-') ? `-${symbol}${sep}${number.slice(1)}` : `${symbol}${sep}${number}`;
};
