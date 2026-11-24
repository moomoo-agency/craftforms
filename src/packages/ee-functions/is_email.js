import isEmail from 'validator/lib/isEmail';

export default function(context, value, opts) {
    return isEmail(value+'', opts);
}