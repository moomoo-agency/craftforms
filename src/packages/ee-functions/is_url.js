import isURL from 'validator/lib/isURL';

export default function(context, value, opts) {
    return isURL(value+'', opts);
}