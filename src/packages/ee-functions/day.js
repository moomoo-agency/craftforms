import parseDate from './parse-date.js';

// day("2026-07-15") -> 15 (day of month). Returns 0 on empty/invalid.
export default function(context, dateStr) {
    const d = parseDate(dateStr);
    return d ? d.getDate() : 0;
}
