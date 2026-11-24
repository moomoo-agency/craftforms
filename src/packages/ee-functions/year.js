import parseDate from './parse-date.js';

// year("2026-07-15") -> 2026. Returns 0 on empty/invalid.
export default function(context, dateStr) {
    const d = parseDate(dateStr);
    return d ? d.getFullYear() : 0;
}
