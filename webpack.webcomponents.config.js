const path = require('path');
const MiniCssExtractPlugin = require('mini-css-extract-plugin');
const IgnoreEmitPlugin = require('ignore-emit-webpack-plugin');
const { isFree, buildDir, splitEntries, SourceListPlugin } = require('./bin/build-edition');

// Full versions of shared components: the free component plus its PRO parts.
// Source under src/pro/ (not published), output under build/pro/webcomponents/,
// shipped only in PRO packages. PHP picks them when the licence is active.
const PRO_FULL_ENTRIES = {
    'craftforms-form': './src/pro/webcomponents/craftforms-form.js',
};

// What the other compilation writes into build/webcomponents/.
const ALL_ENTRY_NAMES = () => require('./bin/build-edition').PRO_ENTRIES.webcomponents;
const keepOther = (variant) => (asset) => {
    const isPureOutput = asset.startsWith('pro-chunks/') || asset.startsWith('pro-assets/')
        || ALL_ENTRY_NAMES().some((n) => asset === n + '.js' || asset === n + '.css' || asset === n + '.js.LICENSE.txt');
    return variant === 'free' ? isPureOutput : !isPureOutput;
};

/**
 * One compilation of the web components.
 *
 *   'free'  the free components (build/webcomponents/): free code only, source published.
 *   'pure'  the PRO-only components (payments, booking date picker, …): same folder and
 *           names as always; their chunks and images go to pro-chunks/ and pro-assets/,
 *           which `@fs_premium_only` strips with them.
 *   'pro'   the full versions of shared components (build/pro/webcomponents/).
 */
const webcomponentsConfig = (env, argv, variant = 'free') => {
    const isDevelopment = argv.mode === 'development';
    // Production CSS is minified with cssnano (as wp-scripts does for the block CSS);
    // without it the extracted files shipped with every comment and newline.
    const minifyCss = isDevelopment ? [] : [{
        loader: 'postcss-loader',
        options: { postcssOptions: { plugins: [require('cssnano')({ preset: 'default' })] } },
    }];
    
    return {
        mode: isDevelopment ? 'development' : 'production',
        name: { free: 'webcomponents', pure: 'webcomponents-pro-only', pro: 'webcomponents-pro' }[variant],
        entry: variant === 'pro' ? PRO_FULL_ENTRIES : splitEntries('webcomponents', {
            // Web components - bundle all dependencies
            'craftforms-form': './src/webcomponents/craftforms-form.js',
            'custom-elements': './src/webcomponents/custom-elements.js',
            'craftforms-frontend': './src/webcomponents/craftforms-frontend.js',
            'craftforms-notification': './src/webcomponents/craftforms-notification.js',
            'craftforms-booking-datepicker': './src/webcomponents/craftforms-booking-datepicker.js',
            'craftforms-stripe-elements': './src/webcomponents/craftforms-stripe-elements.js',
            'craftforms-paypal-buttons': './src/webcomponents/craftforms-paypal-buttons.js',
            'craftforms-square-card': './src/webcomponents/craftforms-square-card.js',
            'craftforms-file-upload': './src/webcomponents/craftforms-file-upload.js',
            'craftforms-repeater': './src/webcomponents/craftforms-repeater.js',
            'craftforms-debug': './src/webcomponents/craftforms-debug.js',
            'craftforms-colorpicker': './src/webcomponents/craftforms-colorpicker.js',
            'craftforms-range-slider': './src/webcomponents/craftforms-range-slider.js',
            'craftforms-signature': './src/webcomponents/craftforms-signature.js',
            'craftforms-phone': './src/webcomponents/craftforms-phone.js',
            'craftforms-select-search': './src/webcomponents/craftforms-select-search.js',
            'craftforms-rich-text': './src/webcomponents/craftforms-rich-text.js',
            'craftforms-catalog-listing': './src/webcomponents/craftforms-catalog-listing.js',
            'embed': './src/webcomponents/embed.js',
            'craftforms-search': './src/webcomponents/craftforms-search.js',
            'craftforms-order-summary': './src/webcomponents/craftforms-order-summary.js',
            'craftforms-account': './src/webcomponents/craftforms-account.js',
            'css/craftforms-account': './src/webcomponents/css/craftforms-account.css',
            'craftforms-coupon': './src/webcomponents/craftforms-coupon.js',
            'css/craftforms-coupon': './src/webcomponents/css/craftforms-coupon.css',
            'css/craftforms-order-summary': './src/webcomponents/css/craftforms-order-summary.css',
            'css/craftforms-search': './src/webcomponents/css/craftforms-search.css',
            'css/craftforms-form-skin-builderius': './src/webcomponents/css/craftforms-form-skin-builderius.css',
            'css/craftforms-form-skin-inherit': './src/webcomponents/css/craftforms-form-skin-inherit.css',
            'css/craftforms-notification': './src/webcomponents/css/craftforms-notification.scss',
            'css/craftforms-booking-datepicker': './src/webcomponents/css/craftforms-booking-datepicker.scss',
            'css/craftforms-form': './src/webcomponents/css/craftforms-form.css',
            'css/craftforms-file-upload': './src/webcomponents/css/craftforms-file-upload.css',
            'css/craftforms-signature': './src/webcomponents/css/craftforms-signature.css',
            'css/craftforms-phone': './src/webcomponents/css/craftforms-phone.css',
            'css/craftforms-select-search': './src/webcomponents/css/craftforms-select-search.css',
            'css/craftforms-rich-text': './src/webcomponents/css/craftforms-rich-text.css',
            'css/craftforms-catalog-listing': './src/webcomponents/css/craftforms-catalog-listing.css',
            'css/craftforms-form-skin-default': './src/webcomponents/css/craftforms-form-skin-default.css',
            'css/craftforms-form-skin-modern': './src/webcomponents/css/craftforms-form-skin-modern.css',
            'css/craftforms-debug': './src/webcomponents/css/craftforms-debug.css',
            'css/craftforms-range-slider': './src/webcomponents/css/craftforms-range-slider.css',
            'craftforms-product-image': './src/webcomponents/craftforms-product-image.js',
            'css/craftforms-product-image': './src/webcomponents/css/craftforms-product-image.css',
            'craftforms-image-cropper': './src/webcomponents/craftforms-image-cropper.js',
            'css/craftforms-image-cropper': './src/webcomponents/css/craftforms-image-cropper.css',
            'craftforms-chart': './src/webcomponents/craftforms-chart.js',
            'css/craftforms-chart': './src/webcomponents/css/craftforms-chart.css',
            'craftforms-layered-image': './src/webcomponents/craftforms-layered-image.js',
            'css/craftforms-layered-image': './src/webcomponents/css/craftforms-layered-image.css',
            'craftforms-picture-frame': './src/webcomponents/craftforms-picture-frame.js',
            'css/craftforms-picture-frame': './src/webcomponents/css/craftforms-picture-frame.css',
            'craftforms-ambient-scene': './src/webcomponents/craftforms-ambient-scene.js',
            'css/craftforms-ambient-scene': './src/webcomponents/css/craftforms-ambient-scene.css',
            // Value Presets has no custom element (it reuses craftforms-form.js's own
            // click handler) — only its block style needs compiling here, since
            // block.json's style/editorStyle point at build/webcomponents/css/.
            'css/craftforms-value-presets': './src/webcomponents/css/craftforms-value-presets.css',
        })[variant === 'pure' ? 'pro' : 'free'],
        externals: {
            // Only externalize custom-elements polyfill if available globally
            '@ungap/custom-elements': {
                commonjs: '@ungap/custom-elements',
                commonjs2: '@ungap/custom-elements', 
                amd: '@ungap/custom-elements',
                root: ['window', '__ungapCustomElements']
            }
        },
        output: {
            path: path.join(buildDir, variant === 'pro' ? 'pro/webcomponents' : 'webcomponents'),
            filename: '[name].js',
            // Lazily loaded parts (the multi-step runtime) are fetched without a
            // ?ver= query, so their names carry a content hash instead: after an
            // update a browser can't pair a cached old chunk with the new entry.
            chunkFilename: (variant === 'pure' ? 'pro-chunks/' : '') + '[name].[contenthash:8].js',
            ...(variant === 'pure' ? { assetModuleFilename: 'pro-assets/[hash][ext][query]' } : {}),
            // Not the default webpackChunk<package name>: the blocks build shares the package name.
            // The full versions get their own, so a page that loads one of each never mixes their chunks.
            chunkLoadingGlobal: { free: 'craftformsWebcomponentsChunks', pure: 'craftformsProOnlyWebcomponentsChunks', pro: 'craftformsProWebcomponentsChunks' }[variant],
            // The free and PRO-only compilations share the folder: each keeps the other's files.
            clean: variant === 'pro' ? true : { keep: keepOther(variant) },
            devtoolModuleFilenameTemplate: isDevelopment 
                ? 'webpack:///[resource-path]' 
                : undefined
        },
        devtool: isDevelopment ? 'source-map' : undefined,
        module: {
            rules: [
                {
                    test: /\.js$/,
                    // The catalog search component gets a modern target of its own: every
                    // browser with custom elements has native classes, so the ES5 class
                    // helpers (Babel's Reflect.construct wrappers) are dead weight there —
                    // about a third of the file. (The ES5 output does work as a custom
                    // element; this is size, not correctness.)
                    exclude: [/node_modules/, /craftforms-search\.js$/, /craftforms-order-summary\.js$/, /shared[\\/]search-logic\.js$/],
                    use: {
                        loader: 'babel-loader',
                        options: {
                            presets: [
                                ['@babel/preset-env', {
                                    targets: {
                                        browsers: ['> 1%', 'last 2 versions']
                                    }
                                }],
                                '@babel/preset-react'
                            ]
                        }
                    }
                },
                {
                    test: /(craftforms-search|craftforms-order-summary|shared[\\/]search-logic)\.js$/,
                    exclude: /node_modules/,
                    use: {
                        loader: 'babel-loader',
                        options: {
                            presets: [
                                ['@babel/preset-env', { targets: { esmodules: true } }],
                            ]
                        }
                    }
                },
                {
                    test: /\.css$/,
                    use: [
                        isDevelopment ? 'style-loader' : MiniCssExtractPlugin.loader,
                        'css-loader',
                        ...minifyCss
                    ]
                },
                {
                    test: /\.scss$/,
                    use: [
                        isDevelopment ? 'style-loader' : MiniCssExtractPlugin.loader,
                        'css-loader',
                        ...minifyCss,
                        'sass-loader'
                    ]
                }
            ]
        },
        plugins: [
            new SourceListPlugin(),
            // Which folder this build's on-demand parts sit in (shared/public-path.js):
            // the full PRO versions in build/pro/webcomponents/, the rest in build/webcomponents/.
            new (require('webpack').DefinePlugin)({ __CRAFTFORMS_FULL_PRO__: JSON.stringify(variant === 'pro') }),
            ...(isDevelopment ? [] : [
                new MiniCssExtractPlugin({
                    filename: '[name].css'
                }),
                // Every css/* entry is CSS only: drop the empty .js stub webpack emits for it.
                new IgnoreEmitPlugin(/^css\/.*\.js$/)
            ])
        ],
        optimization: {
            minimize: !isDevelopment
        },
        resolve: {
            extensions: ['.js', '.json'],
            alias: {
                '@helpers': path.resolve(__dirname, 'src/helpers'),
                '@packages': path.resolve(__dirname, 'src/packages'),
                'hotel-datepicker$': path.resolve(__dirname, 'src/packages/hotelbooking-datepicker/js/hotel-datepicker.js')
            }
        }
    };
};

module.exports = (env, argv) => (isFree
    ? [webcomponentsConfig(env, argv)]
    : [webcomponentsConfig(env, argv), webcomponentsConfig(env, argv, 'pure'), webcomponentsConfig(env, argv, 'pro')]);
