import { round } from 'math-precision';

export default function(context, number, precision = 0) {
    let num = context[number];
    num = isNaN(num) ? parseFloat(number) : num;

    return round(num, precision);
}