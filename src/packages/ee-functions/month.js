import parseDate from './parse-date.js';

// month("2026-07-15") -> 7. Returns 0 on empty/invalid.
export default function(context, dateStr) {
    const d = parseDate(dateStr);
    return d ? d.getMonth() + 1 : 0;
}
