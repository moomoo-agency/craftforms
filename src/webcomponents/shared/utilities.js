import { is } from 'ramda';
import { htmlUnescape } from 'escape-goat';

/**
 * Validates if a string is a valid URL
 * Shared utility used by collection-behavior.js and frontend.js
 */
export function isValidURL(str) {
    const pattern = new RegExp('^(https?:\\/\\/)?' + // protocol
        '((([a-z\\d]([a-z\\d-]*[a-z\\d])*)\\.)+[a-z]{2,}|' + // domain name
        '((\\d{1,3}\\.){3}\\d{1,3}))' + // OR ip (v4) address
        '(\\:\\d+)?(\\/[-a-z\\d%_.~+]*)*' + // port and path
        '(\\?[;&a-z\\d%_.~+=-]*)?' + // query string
        '(\\#[-a-z\\d_]*)?$', 'i'); // fragment locator
    return !!pattern.test(str);
}

/**
 * Parses a JSON string with HTML entity decoding
 * Returns original value if not a valid JSON string
 */
export function fromJson(str) {
    let data = str;
    if (is(String, str)) {
        try {
            data = JSON.parse(htmlUnescape(str));
        } catch (e) {
            return str;
        }
    }
    return data;
}

/**
 * Recursively parses JSON data structures
 * Handles nested objects, arrays, and JSON strings
 */
export function parseJson(data) {
    let json = {};

    if (is(Array, data)) {
        json = data.map(o => fromJson(o));
    } else if (is(Object, data)) {
        for (let k in data) {
            json[k] = parseJson(data[k]);
        }
    } else if (is(String, data)) {
        data = fromJson(data);
        json = is(Object, data) ? parseJson(data) : data;
    } else {
        json = data;
    }

    return json;
}

const voidTags = [
    'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param',
    'source', 'track', 'wbr', 'textarea'
];

/**
 * Is provided HTML tag belongs to 'void' tags?
 *
 * @param {string} tagName
 * @returns {boolean}
 */
export const isVoidHtmlTag = (tagName) => {
    return voidTags.includes(tagName);
}
