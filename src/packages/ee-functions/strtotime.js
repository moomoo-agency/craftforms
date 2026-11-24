import { strtotime } from 'locutus/php/datetime';

export default function(context, str) {
    if (str === undefined || str === null) {
        return false;
    }
    return strtotime(str);
}