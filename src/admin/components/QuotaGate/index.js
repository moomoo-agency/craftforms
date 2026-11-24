/**
 * Plan/quota state for the admin list screens.
 *
 * The plugin ships the hooks; a host (the SaaS) ships the numbers. On a
 * standalone install nothing hooks them, so `limits` is `{used: n, limit: 0,
 * canCreate: true}` and every export here renders nothing at all — the screen
 * must look exactly as it did before quotas existed.
 *
 * The disabled button is a courtesy, not the gate: `canCreate` is computed
 * server-side per page load, so a second tab that created the last item leaves
 * this one stale. The REST 403 is the real gate, and callers must still render
 * whatever the server says.
 */

const { __, sprintf } = wp.i18n;

const DEFAULT_BTN_CLASS = 'craftforms-admin-btn craftforms-admin-btn--primary';

/**
 * @param {string} resource One of the keys in License_Manager::QUOTA_RESOURCES.
 * @returns {{used: number, limit: number, canCreate: boolean}}
 */
export function getQuota(resource) {
    const state = window.craftformsAdmin?.limits?.[resource];

    if (!state) {
        // No host, or an older localize array — unlimited, same as standalone.
        return { used: 0, limit: 0, canCreate: true };
    }

    return {
        used: Number(state.used) || 0,
        limit: Number(state.limit) || 0,
        // Anything but an explicit false means allowed, so a malformed value
        // never locks someone out of their own site.
        canCreate: state.canCreate !== false,
    };
}

/** Whether we arrived here from a server-side "quota reached" redirect. */
function wasRedirected() {
    try {
        return new URLSearchParams(window.location.search).get('craftforms_quota_reached') === '1';
    } catch (e) {
        return false;
    }
}

/**
 * `used / limit`, shown at all times when there is a ceiling so it is
 * discoverable before it is hit — not only at it.
 */
export function QuotaCounter({ resource }) {
    const { used, limit } = getQuota(resource);

    if (limit <= 0) {
        return null;
    }

    return (
        <span className="craftforms-quota-counter">
            {sprintf(
                /* translators: 1: number used, 2: plan limit */
                __('%1$d / %2$d used', 'craftforms'),
                used,
                limit
            )}
        </span>
    );
}

/**
 * The "Add New" control. Renders the plain link/button it always did, and a
 * real `<button disabled>` when the plan says no — a disabled anchor is not a
 * thing, and `pointer-events: none` leaves it focusable and still followable.
 */
export function AddControl({
    resource,
    href,
    onClick,
    className = DEFAULT_BTN_CLASS,
    children,
}) {
    const { canCreate } = getQuota(resource);

    if (!canCreate) {
        return (
            <button
                type="button"
                className={className}
                disabled
                aria-describedby={`craftforms-quota-reason-${resource}`}
            >
                {children}
            </button>
        );
    }

    if (href) {
        return (
            <a href={href} className={className}>
                {children}
            </a>
        );
    }

    return (
        <button type="button" className={className} onClick={onClick}>
            {children}
        </button>
    );
}

/**
 * The visible reason the Add control is dead — an inline line, not a `title`
 * tooltip (invisible on touch, unreliable for screen readers).
 *
 * Also the consumer of `craftforms_quota_reached`, the parameter the
 * server-side post-new.php guards redirect back with. With a disabled button
 * that redirect is unreachable in normal use, but it is still the backstop for
 * a hand-typed URL.
 *
 * @param {string} resource
 * @param {string} message Sentence naming what ran out, e.g. "form limit".
 */
export function QuotaNotice({ resource, message }) {
    const { canCreate, used, limit } = getQuota(resource);
    const redirected = wasRedirected();

    if (canCreate && !redirected) {
        return null;
    }

    const detail = limit > 0
        ? sprintf(
            /* translators: 1: number used, 2: plan limit */
            __(' (%1$d of %2$d used)', 'craftforms'),
            used,
            limit
        )
        : '';

    return (
        <p
            id={`craftforms-quota-reason-${resource}`}
            className="craftforms-quota-notice"
            role="status"
        >
            {message}
            {detail}
        </p>
    );
}
