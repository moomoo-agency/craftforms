import { strtotime } from 'locutus/php/datetime';

// Parse a date string to a Date. Handles DD/MM/YYYY explicitly because strtotime
// treats slashes as American m/d/Y. Mirrors the $parse_dmy closure in
// includes/class-expression-language-provider.php — keep both in sync so the live
// (JS) price preview and the server re-evaluation agree.
export default function parseDate(str) {
    if (!str) return null;
    const dmy = String(str).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (dmy) {
        const d = new Date(+dmy[3], +dmy[2] - 1, +dmy[1]);
        return isNaN(d.getTime()) ? null : d;
    }
    const ts = strtotime(str);
    return ts ? new Date(ts * 1000) : null;
}
