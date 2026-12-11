/**
 * Which edition a webpack run builds, and where it writes.
 *
 *   CRAFTFORMS_EDITION=free   only the free entries: what the free packages
 *                             (WordPress.org, free downloads) ship. Their source
 *                             is the published one (bin/export-free-source.sh).
 *   (default)                 every entry: the free ones plus the PRO ones.
 *
 * A free entry is free in every build: its output is the same file in the PRO
 * packages, and it contains no PRO code. PRO behaviour lives in separate
 * entries: pure PRO components and screens (listed below) and the full
 * versions of shared ones, whose source is under src/pro/ and whose output is
 * under build/pro/. The deploy script checks that the free edition's output is
 * byte for byte the same as those files of the full build.
 *
 *   CRAFTFORMS_BUILD_DIR=dir  write there instead of build/ (the deploy script
 *                             builds the free edition into its own folder).
 *   CRAFTFORMS_SOURCE_LIST=f  append every project file a compilation read to f
 *                             (the free source export uses it).
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const isFree = process.env.CRAFTFORMS_EDITION === 'free';
const buildDir = path.resolve(ROOT, process.env.CRAFTFORMS_BUILD_DIR || 'build');

/**
 * Entries that exist only in the PRO packages, by config. Index.php's
 * `@fs_premium_only` header must cover each of their outputs (the deploy
 * script checks it), so Freemius strips them from its free download too.
 */
const PRO_ENTRIES = {
    gutenberg: [
        'admin/flows',
        'post-catalog-item',
    ],
    admin: [
        'admin/catalog',
        'admin/orders',
        'admin/files',
        'admin/embed',
        'admin/analytics',
        'admin/wc-product',
        'admin/search-embed-editor',
        'admin/work-bookings',
        'admin/work-orders',
        'admin/work-products',
        'admin/work-quotes',
        'admin/work-members',
        'admin/work-rentals',
        'admin/media-library-filter',
        // Only PRO screens load these (views__premium_only, client-access__premium_only).
        'admin/views',
        'admin/client-portal',
    ],
    webcomponents: [
        'craftforms-booking-datepicker',
        'css/craftforms-booking-datepicker',
        'craftforms-stripe-elements',
        'craftforms-paypal-buttons',
        'craftforms-square-card',
        'craftforms-file-upload',
        'css/craftforms-file-upload',
        'craftforms-repeater',
        'craftforms-colorpicker',
        'craftforms-range-slider',
        'css/craftforms-range-slider',
        'craftforms-catalog-listing',
        'css/craftforms-catalog-listing',
        'craftforms-search',
        'css/craftforms-search',
        'craftforms-order-summary',
        'css/craftforms-order-summary',
        'craftforms-account',
        'css/craftforms-account',
        'craftforms-coupon',
        'css/craftforms-coupon',
        'craftforms-image-cropper',
        'css/craftforms-image-cropper',
        'craftforms-chart',
        'css/craftforms-chart',
        'craftforms-layered-image',
        'css/craftforms-layered-image',
        'craftforms-picture-frame',
        'css/craftforms-picture-frame',
        'craftforms-ambient-scene',
        'css/craftforms-ambient-scene',
        'css/craftforms-value-presets',
        'embed',
    ],
};

/**
 * One config's entries split into its free and its PRO compilation.
 *
 * Free and PRO entries never share a compilation: webpack numbers modules and
 * chunks per compilation, so a PRO entry next to a free one would change the
 * free one's output, and a chunk split out of both could carry PRO code into a
 * free file. Kept apart, the free compilation is the same in both editions.
 *
 * @param {string} config  Key of PRO_ENTRIES.
 * @param {Object} entries Entry name => source.
 * @return {{free: Object, pro: Object}} pro is empty in the free edition.
 */
function splitEntries(config, entries) {
    const proNames = new Set(PRO_ENTRIES[config] || []);
    const free = {};
    const pro = {};
    for (const [name, source] of Object.entries(entries)) {
        (proNames.has(name) ? pro : free)[name] = source;
    }
    return { free, pro: isFree ? {} : pro };
}

/**
 * Records the project files a compilation read (CRAFTFORMS_SOURCE_LIST).
 */
class SourceListPlugin {
    apply(compiler) {
        const out = process.env.CRAFTFORMS_SOURCE_LIST;
        if (!out) {
            return;
        }
        compiler.hooks.afterEmit.tap('CraftFormsSourceList', (compilation) => {
            const files = [...compilation.fileDependencies]
                .filter((f) => f.startsWith(ROOT + path.sep) && !f.includes(`${path.sep}node_modules${path.sep}`))
                .map((f) => path.relative(ROOT, f));
            fs.appendFileSync(out, files.join('\n') + '\n');
        });
    }
}

module.exports = { isFree, buildDir, PRO_ENTRIES, splitEntries, SourceListPlugin };
