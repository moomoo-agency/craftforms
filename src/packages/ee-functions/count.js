import { isNil } from 'ramda';

export default function(context, arg) {
    return !isNil(arg.length) ? arg.length : 0;
}