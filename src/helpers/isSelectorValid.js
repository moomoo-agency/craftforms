/**
 * Check query
 *
 * @param {string} s
 *
 * @returns {boolean}
 */
const queryCheck = s => document.createDocumentFragment().querySelector(s);

/**
 * Check if selector is valid
 *
 * @param {string} selector
 *
 * @returns {boolean}
 */
const isSelectorValid = (selector) => {
    // TODO possible issue: too many elements when ',' is used in selector?
    try { queryCheck(selector); } catch { return false; }
    return true;
};

export default isSelectorValid;