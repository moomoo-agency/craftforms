import { flatten } from 'ramda';

export default function(context, ...args) {
    return Math.min(...flatten([...args]).map(v => parseFloat(v)));
}