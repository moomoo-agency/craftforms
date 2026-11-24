import { flatten } from 'ramda';

export default function(context, ...args) {
    return Math.max(...flatten([...args]).map(v => parseFloat(v)));
}