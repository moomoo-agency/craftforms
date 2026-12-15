/**
 * Field Conditions inside a Repeater, row by row.
 *
 * Every row of a Repeater is a copy of the same fields: "arbeit" in the second row is
 * named "reisender.1.arbeit", and the form's data holds the rows as a list
 * (reisender: [{arbeit: 'ja', beruf: '…'}, …]). A rule "Show Beruf when Arbeit is Ja"
 * read "arbeit" from the whole form, where it doesn't exist, and changed every row's
 * Beruf at once. A target inside a row is now checked with that row's own answers
 * (customer eta24.de, 2026-12-01). The server does the same:
 * Submission_Fields_Pro_Hooks::row_exclusions().
 */

/**
 * The Repeater row an element sits in.
 *
 * @param {Element} element
 * @param {Element} root    The form; rows outside it don't count.
 * @return {{group: string, index: number}|null}
 */
export function repeaterRowOf(element, root) {
    const item = element && typeof element.closest === 'function' ? element.closest('.cf-repeater-item') : null;
    if (!item || (root && !root.contains(item))) return null;
    // The <…-repeater data-name="reisender"> element (its tag carries the brand prefix).
    let repeater = item.parentElement;
    while (repeater && !(repeater.localName.endsWith('-repeater') && repeater.dataset.name)) {
        repeater = repeater.parentElement;
    }
    if (!repeater) return null;
    const index = Array.from(item.parentElement.children)
        .filter(el => el.classList.contains('cf-repeater-item'))
        .indexOf(item);
    return index < 0 ? null : { group: repeater.dataset.name, index };
}

/**
 * The values a condition reads for one row: the form's values, with that row's
 * answers on top ("arbeit" is this row's Arbeit), and the row's number as `_row`
 * (1 for the first row).
 *
 * @param {Object} pool
 * @param {{group: string, index: number}|null} row
 * @return {Object}
 */
export function rowScope(pool, row) {
    if (!row || !pool) return pool;
    const rows = pool[row.group];
    const values = rows ? rows[row.index] : null;
    // _row: the row's number, from 1 ("Show Same address when Row number is greater than 1").
    return values && typeof values === 'object' && !Array.isArray(values) ? { ...pool, _row: row.index + 1, ...values } : pool;
}

/**
 * Remove a field's value: a top-level name ("beruf") or a row's field
 * ("reisender.1.beruf", read from the list of rows). Changes `data` in place.
 *
 * @param {Object} data
 * @param {string} name
 */
export function omitField(data, name) {
    if (!data || typeof name !== 'string') return;
    if (Object.prototype.hasOwnProperty.call(data, name)) {
        delete data[name];
        return;
    }
    const m = name.match(/^(.+)\.(\d+)\.([^.]+)$/);
    if (!m) return;
    const rows = data[m[1]];
    const row = rows ? rows[m[2]] : null;
    if (row && typeof row === 'object') delete row[m[3]];
}

/**
 * Sets a field to '' in a data object: a top-level name or a Repeater row's
 * `group.N.name` (as omitField() finds them). Missing names are left alone.
 */
export function blankField(data, name) {
    if (!data || typeof name !== 'string') return;
    if (Object.prototype.hasOwnProperty.call(data, name)) {
        data[name] = '';
        return;
    }
    const m = name.match(/^(.+)\.(\d+)\.([^.]+)$/);
    if (!m) return;
    const rows = data[m[1]];
    const row = rows ? rows[m[2]] : null;
    if (row && typeof row === 'object' && Object.prototype.hasOwnProperty.call(row, m[3])) row[m[3]] = '';
}

/**
 * The selector that finds an element of a Repeater row by the id its author gave it.
 * Every row renames its ids ("div-x" → "div-x-r2", for unique ids) and keeps the
 * author's id in data-cf-id, so "#div-x" becomes '[data-cf-id="div-x"]'. Null when
 * the selector names no id.
 *
 * @param {string} selector
 * @return {string|null}
 */
export function repeaterIdSelector(selector) {
    if (typeof selector !== 'string' || selector.indexOf('#') === -1) return null;
    const out = selector.replace(/#((?:[A-Za-z_-]|\\.)(?:[\w-]|\\.)*)/g, (m, id) => `[data-cf-id="${id.replace(/\\(.)/g, '$1').replace(/["\\]/g, '\\$&')}"]`);
    return out === selector ? null : out;
}
