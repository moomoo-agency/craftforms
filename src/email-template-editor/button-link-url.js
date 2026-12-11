/**
 * Button link addresses in email templates (see button-link-panel.js).
 */

/**
 * The address as it goes into the email. The block editor puts https:// in front of
 * anything that doesn't start with a scheme; a tag must stay as it is, and an
 * address written around a tag keeps its own scheme.
 *
 * @param {string} value Typed value.
 * @return {string}
 */
export const normalizeButtonUrl = (value) => {
    let url = String(value || '').trim();
    // https://{{field.link}} → {{field.link}} (the tag brings its own scheme).
    url = url.replace(/^https?:\/\/(?=\{\{)/i, '');
    // https://https://… → https://…
    url = url.replace(/^https?:\/\/(?=https?:\/\/)/i, '');
    return url;
};

/**
 * Whether a button needs the "no link" warning.
 *
 * @param {string} url Button URL attribute.
 * @return {boolean}
 */
export const isMissingLink = (url) => normalizeButtonUrl(url) === '';
