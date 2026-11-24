import { sum } from 'ramda';

export default function(context, arr = []) {
    return sum(arr);
}