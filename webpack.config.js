const defaultConfig = require('@wordpress/scripts/config/webpack.config');
const path = require('path');
const IgnoreEmitPlugin = require('ignore-emit-webpack-plugin');
const { isFree, buildDir, splitEntries, SourceListPlugin } = require('./bin/build-edition');

const outputConfig = {
    ...defaultConfig.output,
    path: buildDir,
    filename: '[name].js'
};

// PRO parts of the editor screens, loaded after the free bundles they extend
// (only in PRO packages; their source is under src/pro/, not published).
const PRO_EDITOR_ENTRIES = {
    'pro/editor': './src/pro/editor/index.js',
    'pro/form-editor': './src/pro/editor/form-editor.js',
    'pro/template-editor': './src/pro/template-editor/index.js',
};

// A PRO compilation's own name for its chunk loader, so its lazily loaded chunks
// never collide with a free compilation's chunks of the same number on one page.
// Lazy chunks of PRO compilations go under build/pro/ too, so `@fs_premium_only` strips them
// (2.5's owner calendar is the first: a lazy chunk of the Rentals page plus a split vendor chunk).
const proOutput = (name) => ({ ...outputConfig, clean: false, uniqueName: name, chunkLoadingGlobal: 'webpackChunk' + name, chunkFilename: 'pro/chunks/[name].js' });

// Images and fonts a PRO compilation imports go under pro/ too (wp-scripts names them
// images/… and fonts/… per rule), so `@fs_premium_only` strips them with the code.
const proAssetRules = (rules) => rules.map((rule) => (rule.generator && typeof rule.generator.filename === 'string'
    ? { ...rule, generator: { ...rule.generator, filename: 'pro/' + rule.generator.filename } }
    : rule));

// Gutenberg blocks: use WordPress externals (react, @wordpress/* all externalized)
const GUTENBERG = splitEntries('gutenberg', {
            'index': './src/index.js',
            'form-block-restriction': './src/cpt-form/form-block-restriction.js',
            'patterns-inserter-filter': './src/cpt-form/patterns-inserter-filter.js',
            'block-visibility-filter': './src/cpt-form/block-visibility-filter.js',
            'email-template-editor': './src/email-template-editor/email-template-editor.js',
            'email-block-restriction': './src/email-template-editor/email-block-restriction.js',
            'pdf-template-editor': './src/pdf-template-editor/pdf-template-editor.js',
            'pdf-block-restriction': './src/pdf-template-editor/pdf-block-restriction.js',
            'form-editor': './src/form-editor/form-editor.js',
            'instance-settings': './src/instance-settings/instance-settings.js',
            'post-catalog-item': './src/post-catalog-item/index.js',
            // Flows admin page (PRO) lives here, not in adminConfig: it reuses the form
            // editor's action/condition modals, which need WordPress's own
            // @wordpress/components (not installed as a package — externalized).
            'admin/flows': './src/admin/flows.js',
            // CSS files
            'css/form-starter-modal': './src/form-editor/form-starter-modal.css',
            'css/email-template': './src/email-template-editor/email-template.css',
            'css/submit-button-style': './src/blocks/submit-button/submit-button-style.css',
            'css/submit-button-editor': './src/blocks/submit-button/submit-button-editor.css',
            'css/block-editor': './src/blocks/editor.css',
            'css/step-map': './src/blocks/steps/step-map.css',
});

const gutenbergConfig = (env, argv) => {
    const isDevelopment = argv.mode === 'development';
    return {
        ...defaultConfig,
        name: 'gutenberg',
        entry: GUTENBERG.free,
        // This config shares the build/ dir with the admin and webcomponents configs
        // (both clean:false). Its inherited clean:true treats their output as "stale" and
        // deletes it when this compiler emits last (MultiCompiler runs in parallel), which
        // intermittently wipes build/admin/* — breaking admin pages with a 404→HTML on the
        // bundle. Preserve those sibling dirs so build order no longer matters.
        output: {
            ...outputConfig,
            clean: {
                // …and the PRO compilations' output (admin/flows, post-catalog-item, pro/).
                keep: (asset) => asset.startsWith('admin/') || asset.startsWith('webcomponents/') || asset.startsWith('divi5/')
                    || asset.startsWith('pro/') || /^(style-)?post-catalog-item/.test(asset) || /^(fonts|images)\//.test(asset),
            },
        },
        plugins: [
            ...defaultConfig.plugins,
            new SourceListPlugin(),
            ...(isDevelopment ? [] : [
                new IgnoreEmitPlugin([
                    'css/form-starter-modal.js',
                    'css/email-template.js',
                    'css/submit-button-style.js',
                    'css/submit-button-editor.js',
                    'css/block-editor.js',
                    'css/step-map.js'
                ])
            ])
        ]
    };
};

// The PRO compilation of the editor bundles: pure PRO screens and the PRO parts
// of the free editor bundles (PRO packages only).
const gutenbergProConfig = () => (Object.keys(GUTENBERG.pro).length ? {
    ...defaultConfig,
    name: 'gutenberg-pro',
    entry: { ...GUTENBERG.pro, ...PRO_EDITOR_ENTRIES },
    output: proOutput('craftformsPro'),
    module: { ...defaultConfig.module, rules: proAssetRules(defaultConfig.module.rules) },
    plugins: [
        ...defaultConfig.plugins.filter((p) => p.constructor.name !== 'CopyWebpackPlugin'),
        new SourceListPlugin(),
    ],
} : null);

// Admin bundles: text sizes on headings/paragraphs are restated with more weight
// (bin/postcss-admin-scope.js), so admin skins that style `.wp-admin h2` lose.
const adminScope = require('./bin/postcss-admin-scope');
const withAdminScope = (rules) => rules.map((rule) => {
    if (!Array.isArray(rule.use)) return rule;
    return {
        ...rule,
        use: rule.use.map((u) => {
            if (!u || typeof u !== 'object' || !String(u.loader || '').includes('postcss-loader')) return u;
            const opts = u.options || {};
            const po = opts.postcssOptions || {};
            return {
                ...u,
                options: {
                    ...opts,
                    postcssOptions: { ...po, plugins: [...(po.plugins || require('@wordpress/postcss-plugins-preset')), adminScope()] },
                },
            };
        }),
    };
});

// Admin pages: bundle React privately to avoid conflicts with other plugins
// (e.g. Builderius overrides window.React, breaking @tanstack/react-table hooks)
const ADMIN = splitEntries('admin', {
        'admin/dashboard': './src/admin/dashboard.js',
        'admin/work-enquiries': './src/admin/work/enquiries/index.js',
        'admin/work-bookings': './src/admin/work/bookings/index.js',
        'admin/work-rentals': './src/admin/work/rentals/index.js',
        'admin/work-orders': './src/admin/work/orders/index.js',
        'admin/work-quotes': './src/admin/work/quotes/index.js',
        'admin/work-members': './src/admin/work/members/index.js',
        'admin/work-products': './src/admin/work/products/index.js',
        'admin/views': './src/admin/views/index.js',
        'admin/submissions': './src/admin/submissions.js',
        'admin/forms': './src/admin/forms.js',
        'admin/email-templates': './src/admin/email-templates.js',
        'admin/pdf-templates': './src/admin/pdf-templates.js',
        'admin/email-logs': './src/admin/email-logs.js',
        'admin/smtp-servers': './src/admin/smtp-servers.js',
        'admin/orders': './src/admin/orders.js',
        'admin/files': './src/admin/files.js',
        'admin/embed': './src/admin/embed.js',
        'admin/search-embed-editor': './src/admin/search-embed-editor.js',
        'admin/analytics': './src/admin/analytics.js',
        'admin/catalog': './src/admin/catalog.js',
        'admin/wc-product': './src/admin/wc-product.js',
        'admin/settings': './src/admin/settings.js',
        'admin/client-portal': './src/admin/client-portal.js',
        'admin/upgrade': './src/admin/upgrade.js',
        'admin/media-library-filter': './src/admin/media-library-filter.js',
});

const adminConfig = (env, argv, part = 'free') => (Object.keys(ADMIN[part]).length ? {
    ...defaultConfig,
    name: part === 'pro' ? 'admin-pro-pages' : 'admin',
    entry: ADMIN[part],
    output: part === 'pro' ? proOutput('craftformsProAdmin') : { ...outputConfig, clean: false },
    module: { ...defaultConfig.module, rules: (part === 'pro' ? proAssetRules : (r) => r)(withAdminScope(defaultConfig.module.rules)) },
    // Remove DependencyExtractionWebpackPlugin so react/react-dom/@wordpress/element
    // are bundled instead of externalized to window.React / window.wp.element
    plugins: [
        ...defaultConfig.plugins.filter(
            p => p.constructor.name !== 'DependencyExtractionWebpackPlugin'
        ),
        new SourceListPlugin(),
    ],
    externals: {}
} : null);

// PRO parts of admin screens: src/pro/admin/<page>.js -> build/pro/admin/<page>.js, loaded
// after build/admin/<page>.js in PRO packages only (includes/pro-hooks/admin-pro-scripts).
// They render into the free page's React tree, so they use that page's React, which
// the free bundle puts on window.craftformsAdminRuntime, instead of a copy of their own.
const adminProConfig = () => {
    const files = isFree ? [] : require('glob').sync('./src/pro/admin/*.js');
    if (!files.length) {
        return null;
    }
    return {
        ...defaultConfig,
        name: 'admin-pro',
        // Only top-level files are entries: helpers live in subfolders.
        entry: Object.fromEntries(files.map((f) => ['pro/admin/' + path.basename(f, '.js'), './' + path.relative(__dirname, path.resolve(__dirname, f))])),
        output: proOutput('craftformsProAdminParts'),
        module: { ...defaultConfig.module, rules: proAssetRules(withAdminScope(defaultConfig.module.rules)) },
        plugins: [
            ...defaultConfig.plugins.filter(
                p => !['DependencyExtractionWebpackPlugin', 'CopyWebpackPlugin'].includes(p.constructor.name)
            ),
            new SourceListPlugin(),
        ],
        externals: {
            react: ['craftformsAdminRuntime', 'React'],
            'react-dom': ['craftformsAdminRuntime', 'ReactDOM'],
            'react-dom/client': ['craftformsAdminRuntime', 'ReactDOMClient'],
            'react/jsx-runtime': ['craftformsAdminRuntime', 'jsxRuntime'],
            '@wordpress/element': ['craftformsAdminRuntime', 'element'],
        },
    };
};

// Divi 5 Visual Builder module (includes/divi5): runs inside Divi's canvas, which
// provides React, WordPress packages and Divi's own packages as globals (window.vendor,
// window.divi). Mapped the way Divi's example extension does; nothing of theirs bundled.
const divi5Config = () => ({
    ...defaultConfig,
    name: 'divi5',
    entry: { 'divi5/form': './src/divi5/index.js' },
    output: { ...outputConfig, clean: false },
    plugins: [
        ...defaultConfig.plugins.filter(
            p => !['DependencyExtractionWebpackPlugin', 'RtlCssPlugin', 'CopyWebpackPlugin'].includes(p.constructor.name)
        ),
        new SourceListPlugin(),
    ],
    externals: {
        jquery: 'jQuery',
        lodash: 'lodash',
        react: ['vendor', 'React'],
        'react-dom': ['vendor', 'ReactDOM'],
        '@wordpress/i18n': ['vendor', 'wp', 'i18n'],
        '@wordpress/hooks': ['vendor', 'wp', 'hooks'],
        '@divi/rest': ['divi', 'rest'],
        '@divi/data': ['divi', 'data'],
        '@divi/module': ['divi', 'module'],
        '@divi/module-utils': ['divi', 'moduleUtils'],
        '@divi/module-library': ['divi', 'moduleLibrary'],
        '@divi/field-library': ['divi', 'fieldLibrary'],
        '@divi/icon-library': ['divi', 'iconLibrary'],
        '@divi/style-library': ['divi', 'styleLibrary'],
    },
});

module.exports = (env, argv) => [
    gutenbergConfig(env, argv),
    adminConfig(env, argv),
    divi5Config(env, argv),
    ...(isFree ? [] : [
        gutenbergProConfig(env, argv),
        adminConfig(env, argv, 'pro'),
        adminProConfig(env, argv),
    ]),
].filter(Boolean);
