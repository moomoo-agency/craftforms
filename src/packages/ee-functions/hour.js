import parseDate from './parse-date.js';

// hour("14:30") -> 14. Accepts a slot time (HH:mm) or a datetime string.
// Returns 0 on empty/invalid.
export default function(context, timeStr) {
    if (!timeStr) return 0;
    const s = String(timeStr).trim();
    const m = s.match(/^(\d{1,2}):(\d{2})/);
    if (m) {
        const h = +m[1];
        return h >= 0 && h <= 23 ? h : 0;
    }
    const d = parseDate(s);
    return d ? d.getHours() : 0;
}
