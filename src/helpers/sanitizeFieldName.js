/**
 * Sanitize a string for use as a form field name.
 * Lowercase, strip diacritics, spaces become underscores,
 * all other non-alphanumeric characters are removed.
 *
 * @param {string}  value
 * @param {Object}  [options]
 * @param {boolean} [options.typing] Keep a trailing underscore: the field name box
 *                                   sanitizes on every keystroke, so trimming it there
 *                                   makes "my_name" impossible to type.
 * @returns {string}
 */
export default function sanitizeFieldName(value, { typing = false } = {}) {
    if (!value || typeof value !== 'string') return '';
    return value
        .toLowerCase()
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/\s+/g, '_')
        .replace(/[^a-z0-9_]/g, '')
        .replace(/_+/g, '_')
        .replace(typing ? /^_+/ : /^_+|_+$/g, '');
}
