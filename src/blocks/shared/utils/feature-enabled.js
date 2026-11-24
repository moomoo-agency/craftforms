/**
 * Whether a PRO capability is available to the editor right now.
 *
 * `craftformsBlocksData.features` is a single boolean — "this is the PRO
 * build". That is the whole answer on a self-hosted install, where the licence
 * is the only thing that can withhold a field. It is NOT the answer on a
 * managed host: there the PRO build runs for every tenant, and individual
 * capabilities are withheld per plan through the `craftforms_feature_enabled`
 * PHP filter. A block that reads `features` alone draws its full UI for a
 * tenant whose plan does not include the field — and the server, which does
 * honour the filter, then registers the free placeholder whose render() emits
 * nothing. The author builds the field, publishes, and the field is simply
 * absent from the live form.
 *
 * `featureFlags` carries the per-feature answers the server already computed,
 * so the editor and the registry agree. It is missing on any build older than
 * this one, hence the fall back to `features`: identical behaviour to before
 * for every install that has not been updated.
 *
 * @param {string} feature Feature key, matching the PHP side ('file_upload', 'payments', …).
 * @return {boolean} True when the block may draw its real UI.
 */
export default function featureEnabled(feature) {
    const data = window.craftformsBlocksData || {};
    const flags = data.featureFlags;

    if (flags && Object.prototype.hasOwnProperty.call(flags, feature)) {
        return !!flags[feature];
    }

    return !!data.features;
}
