import { isNil } from 'ramda';

export default function(context, value) {
    return isNil(value);
}