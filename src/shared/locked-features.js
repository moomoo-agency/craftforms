/**
 * Whether PRO features this site can't use are shown as locked upsells (PRO badge,
 * "See what PRO includes") or left off the screen entirely.
 *
 * PHP decides it in craftforms_show_locked_features() and prints
 * `window.craftformsShowLockedFeatures = false` only where locked features are hidden
 * (the WordPress.org package, which doesn't accept them in the plugin's screens).
 * Everywhere else the global is absent and locked upsells show, as they always have.
 *
 * Use it only for UI that is LOCKED (the user can't use it on this site). A feature
 * the site can use renders as normal whatever this says.
 *
 * @return {boolean}
 */
export function showLockedFeatures() {
    return typeof window === 'undefined' || window.craftformsShowLockedFeatures !== false;
}

/**
 * Whether a locked piece of UI should be left out: it is locked AND locked features
 * are hidden on this site.
 *
 * @param {boolean} locked Whether the user can't use it here.
 * @return {boolean}
 */
export function hideLocked(locked) {
    return !!locked && !showLockedFeatures();
}
