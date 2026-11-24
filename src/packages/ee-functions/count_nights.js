import { strtotime } from 'locutus/php/datetime';

function parseDate(str) {
    if (!str) return null;
    // d/m/Y format (e.g. "24/04/2026") — strtotime treats slashes as m/d/Y (American), so handle explicitly
    const dmy = String(str).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (dmy) {
        const d = new Date(+dmy[3], +dmy[2] - 1, +dmy[1]);
        return isNaN(d.getTime()) ? null : d;
    }
    // ISO / other formats — fall back to strtotime
    const ts = strtotime(str);
    return ts ? new Date(ts * 1000) : null;
}

export default function(context, checkin, checkout) {
    const from = parseDate(checkin);
    const to   = parseDate(checkout);
    if (!from || !to) return 0;
    const nights = Math.round((to - from) / 86400000);
    return nights > 0 ? nights : 0;
}
