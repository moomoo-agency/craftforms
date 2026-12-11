/**
 * format_date(value, format): a date in a PHP date format, with month and day names in
 * the page's language, as format_date() on the server (wp_date() in
 * includes/class-expression-language-provider.php). value: 'Y-m-d', 'Y-m-d H:i',
 * 'd/m/Y' or 'd.m.Y' (day first, as date fields store it), a timestamp in seconds, or
 * empty for now. Without a format: 'Y-m-d' (the server uses the site's date format).
 * An unreadable date gives ''.
 */
import { date } from 'locutus/php/datetime';

const toTimestamp = (value) => {
    if (value === null || value === undefined || String(value).trim() === '') {
        return Math.floor(Date.now() / 1000);
    }
    const raw = String(value).trim();
    if (/^-?\d{9,11}$/.test(raw)) {
        return parseInt(raw, 10);
    }
    let m = raw.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/);
    if (m) {
        return Math.floor(new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0)).getTime() / 1000);
    }
    m = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
    if (m) {
        return Math.floor(new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)).getTime() / 1000);
    }
    const t = Date.parse(raw);
    return Number.isNaN(t) ? null : Math.floor(t / 1000);
};

const escape = (text) => text.replace(/./g, (c) => '\\' + c);

export default function (context, value, format) {
    const ts = toTimestamp(value);
    if (ts === null) {
        return '';
    }
    const fmt = format === undefined || format === null || String(format).trim() === '' ? 'Y-m-d' : String(format);
    const d = new Date(ts * 1000);
    const lang = (typeof document !== 'undefined' && document.documentElement.lang) || undefined;
    const name = (opts) => {
        try {
            return new Intl.DateTimeFormat(lang, opts).format(d);
        } catch (e) {
            return new Intl.DateTimeFormat(undefined, opts).format(d);
        }
    };
    // Names in the page's language; every other letter as PHP's date() reads it.
    let out = '';
    for (let i = 0; i < fmt.length; i++) {
        const c = fmt[i];
        if (c === '\\') {
            out += c + (fmt[i + 1] || '');
            i++;
        } else if (c === 'F') {
            out += escape(name({ month: 'long', day: 'numeric' }).replace(/[\d.\s]+/g, '').trim() || name({ month: 'long' }));
        } else if (c === 'M') {
            out += escape(name({ month: 'short' }).replace(/\.$/, ''));
        } else if (c === 'l') {
            out += escape(name({ weekday: 'long' }));
        } else if (c === 'D') {
            out += escape(name({ weekday: 'short' }).replace(/\.$/, ''));
        } else {
            out += c;
        }
    }
    return date(out, ts);
}
