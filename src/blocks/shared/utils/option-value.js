/**
 * An option value without spaces, tabs or line breaks around it.
 *
 * A value pasted from a spreadsheet can carry a tab the editor doesn't show
 * ("\tej_vald"). The server sanitizes the answer to "ej_vald" and then refused
 * it as an invalid value (2.5.7). Same rule as Form_Fields_Parser::trim_value().
 *
 * @param {*} value
 * @return {*} The trimmed string; anything else as it is.
 */
export const trimOptionValue = (value) =>
    (typeof value === 'string' ? value.replace(/^[\s ]+|[\s ]+$/g, '') : value);
