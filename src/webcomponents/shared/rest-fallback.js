/**
 * When a security plugin blocks the REST API for visitors (Shield Security, Disable
 * REST API, Perfmatters…), CraftForms' public calls still work through the plugin's
 * own route: /index.php?craftforms_api=/craftforms/v1/… (includes/class-rest-fallback.php).
 *
 * The server switches its URLs to that route once its self-test sees the block. Until
 * then (or when a loopback can't run), a blocked call is retried here once on the own
 * route, and every later call on this page goes there straight away.
 */

let useFallback = false;

/**
 * The own-route URL for a craftforms/v1 REST URL, or '' when it isn't one.
 * Works with pretty permalinks (/wp-json/craftforms/v1/x, any REST prefix),
 * plain ones (?rest_route=/craftforms/v1/x) and sites in a subfolder.
 */
export function restFallbackUrl(url) {
    let u;
    try {
        u = new URL(url, window.location.href);
    } catch (e) {
        return '';
    }
    if (u.searchParams.has('craftforms_api')) return '';
    let route = u.searchParams.get('rest_route') || '';
    let base = u.pathname.replace(/index\.php$/, '');
    if (route) {
        u.searchParams.delete('rest_route');
    } else {
        const at = u.pathname.indexOf('/craftforms/v1/');
        if (at < 0) return '';
        route = u.pathname.slice(at);
        // Drop the REST prefix (wp-json, or whatever the site renamed it to).
        base = u.pathname.slice(0, at).replace(/\/[^/]*$/, '') + '/';
    }
    if (route.indexOf('/craftforms/v1/') !== 0) return '';
    if (base.slice(-1) !== '/') base += '/';
    const rest = u.searchParams.toString();
    return u.origin + base + 'index.php?craftforms_api=' + route + '&_cf_fb=1' + (rest ? '&' + rest : '');
}

/** A REST block (not one of our own answers): 401/403/404 with WordPress' error shape, or not JSON at all. */
function looksBlocked(response, body) {
    if (![401, 403, 404].includes(response.status)) return false;
    if (body === undefined) return true;
    if (!body || typeof body !== 'object') return true;
    if ('success' in body) return false; // CraftForms' own refusal
    return typeof body.code === 'string';
}

/**
 * fetch() for a craftforms/v1 URL that survives a REST block. Resolves with the
 * Response like fetch; the JSON is read from a clone, so callers read it as usual.
 */
export function fetchWithRestFallback(url, options = {}) {
    const fallback = restFallbackUrl(url);
    if (!fallback) return fetch(url, options);
    if (useFallback) return fetch(fallback, options);
    return fetch(url, options).then((response) => {
        if (response.ok || ![401, 403, 404].includes(response.status)) return response;
        return response.clone().json().catch(() => undefined).then((body) => {
            if (!looksBlocked(response, body)) return response;
            return fetch(fallback, options).then((retry) => {
                if (retry.ok) useFallback = true;
                return retry;
            }).catch(() => response);
        });
    });
}
