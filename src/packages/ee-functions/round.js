import { roundTo } from '../../webcomponents/shared/round-money';

// round(x, decimals): the server's rule (Formula_Evaluator::round_value()), not
// Math.round(x * 100) / 100, which gave 17.02 for 17.025 where the server gives 17.03.
export default function(context, number, precision = 0) {
    let num = context[number];
    num = isNaN(num) ? parseFloat(number) : num;

    return roundTo(num, precision);
}
