/**
 * A CraftForms REST URL with query args, safe for both permalink styles:
 * the base is `/wp-json/craftforms/v1/` or, with plain permalinks,
 * `/index.php?rest_route=/craftforms/v1/`. Appending "?a=b" to the second
 * makes it part of rest_route and the request 404s, so args go through URL.
 *
 * @param {string} base   window.craftformsAdmin.apiUrl
 * @param {string} path   e.g. 'settings/validation-translations'
 * @param {Object} params query args; undefined/null are skipped
 * @return {string}
 */
export function restUrl(base, path, params = {}) {
    const url = new URL(base + path, window.location.href);
    Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
            url.searchParams.set(key, value);
        }
    });
    return url.toString();
}
