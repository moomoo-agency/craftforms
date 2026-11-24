import { strtotime, date } from 'locutus/php/datetime';
import { is_int } from 'locutus/php/var';

export default function(context, format, timestamp) {
    if (timestamp === undefined || timestamp === null || timestamp === '') {
        // If no timestamp provided, use current time (like PHP's date function)
        return date(format);
    } else if (is_int(timestamp)) {
        return date(format, timestamp);
    } else {
        return date(format, strtotime(timestamp));
    }
}