import parseDate from './parse-date.js';

// week_day("2026-07-15") -> 3 (Wed). 0=Sun … 6=Sat, matching JS getDay() and the
// booking schedule `day` index. Returns 0 on empty/invalid (collides with Sunday).
export default function(context, dateStr) {
    const d = parseDate(dateStr);
    return d ? d.getDay() : 0;
}
