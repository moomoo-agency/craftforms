/**
 * Where a bundle fetches the parts it loads on demand (multi-step runtime,
 * conditional text). Import this first in an entry that uses import().
 *
 * WordPress passes the folder in craftformsData.webcomponentsUrl: when a script
 * optimiser has combined our files with others, webpack's own guess (the URL of
 * the running script) points at the combined file. Embeds on other websites
 * don't get craftformsData and use that guess, which is right there.
 */
if (typeof window !== 'undefined' && window.craftformsData?.webcomponentsUrl) {
    // eslint-disable-next-line no-undef, camelcase
    __webpack_public_path__ = window.craftformsData.webcomponentsUrl;
}
