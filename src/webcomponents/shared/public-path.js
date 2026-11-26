/**
 * Where a bundle fetches the parts it loads on demand (multi-step runtime,
 * conditional text). Import this first in an entry that uses import().
 *
 * WordPress passes the folders in craftformsData: when a script optimiser has
 * combined our files with others, webpack's own guess (the URL of the running
 * script) points at the combined file. Embeds on other websites don't get
 * craftformsData and use that guess, which is right there.
 *
 * Each build reads its own folder: the full PRO form script (build/pro/webcomponents/)
 * webcomponentsProUrl, every other script (custom-elements.js: InfoBlocks)
 * webcomponentsUrl. With one shared URL, a PRO site sent the InfoBlock script to
 * the PRO folder for its conditional-text part, got a "not found" page back, and
 * an InfoBlock with {{#if}} or {{tag|fallback}} stayed empty (2.4.5).
 */
/* global __CRAFTFORMS_FULL_PRO__ */
const isFullPro = typeof __CRAFTFORMS_FULL_PRO__ !== 'undefined' && __CRAFTFORMS_FULL_PRO__;
const data = typeof window !== 'undefined' ? window.craftformsData : null;
const url = data && (isFullPro ? data.webcomponentsProUrl : data.webcomponentsUrl);
if (url) {
    // eslint-disable-next-line no-undef, camelcase
    __webpack_public_path__ = url;
}
