const adminData = window.craftformsAdmin || {};

/**
 * Join a REST base and a route. Handles both pretty permalinks (`/wp-json/…/`) and the
 * `?rest_route=` form, where a query string on the route must continue with `&`.
 */
export function buildRestUrl(base, path) {
    const cleanBase = (base || '').replace(/\/$/, '');
    if (cleanBase.includes('rest_route=')) {
        const [routePart, queryPart] = path.split('?');
        return cleanBase + routePart + (queryPart ? '&' + queryPart : '');
    }
    return cleanBase + path;
}

function request(base, path, options = {}) {
    const url = buildRestUrl(base, path);
    const headers = { 'Content-Type': 'application/json', 'X-WP-Nonce': adminData.nonce, ...(options.headers || {}) };
    return fetch(url, { ...options, headers }).then(async (r) => {
        const json = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(json.message || `HTTP ${r.status}`);
        return json && json.data !== undefined && !Array.isArray(json) ? json.data : json;
    });
}

/** CraftForms routes (`craftforms/v1/…`). */
export function cfApiFetch(path, options) {
    return request(adminData.apiUrl, path, options);
}

/** Core WordPress routes (`wp/v2/…`). */
export function wpApiFetch(path, options) {
    return request(adminData.restRoot, path, options);
}
