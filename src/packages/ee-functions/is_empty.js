import { isEmpty } from 'ramda';

export default function(context, value) {
    return isEmpty(value);
}