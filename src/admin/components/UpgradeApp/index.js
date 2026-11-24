import TopBar from '../TopBar';
import PageHeading from '../PageHeading';
import ProIcon from '../../../icons/ProIcon';

const { __, sprintf } = wp.i18n;

// Localized by Upgrade_Page::render_page(). wp_localize_script() casts PHP
// booleans to "1"/"" and ints to strings — read everything with truthiness.
const data = window.craftformsUpgrade || {};
const buyUrl = data.buyUrl || 'https://craftformswp.com/#pricing';
const featuresUrl = data.featuresUrl || 'https://craftformswp.com/#features';
const docsUrl = data.docsUrl || 'https://kb.craftformswp.com';
const pluginsUrl = data.pluginsUrl || '';
const plans = Array.isArray(data.plans) ? data.plans : [];

/** What each goal from Getting Started needs most: those cards lead, marked "For you". */
const FOR_GOAL = {
    leads: ['starters', 'flows', 'uploads', 'logic'],
    bookings: ['pages', 'booking', 'payments', 'flows'],
    events: ['booking', 'payments', 'flows', 'pages'],
    calculator: ['pricing', 'configurator', 'pages', 'payments'],
    collect: ['logic', 'uploads', 'fields', 'flows'],
};

const CheckIcon = ({ width = 16, height = 16 }) => (
    <svg width={width} height={height} viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
        <path d="M20 6.5 9.5 17 4 11.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
);

const DashIcon = ({ width = 16, height = 16 }) => (
    <svg width={width} height={height} viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false">
        <path d="M6 12h12" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
);

// Wording follows the feature cards on craftformswp.com/#features so the page
// and the site tell the same story.
const PRO_FEATURES = [
    {
        key: 'pages',
        title: __('Bookings, Orders and Products pages', 'craftforms'),
        description: __('Daily pages for your team: who arrives today, what to make, who bought what. One person per email across all of them.', 'craftforms'),
    },
    {
        key: 'flows',
        title: __('Flows with reminders', 'craftforms'),
        description: __('Remind a guest the day before, follow up a quote after three days, send to Mailchimp: steps that run in order, and wait.', 'craftforms'),
    },
    {
        key: 'starters',
        title: __('Ready-made PRO starters', 'craftforms'),
        description: __('Booking, order, quote and configurator forms with their emails and catalog items, updated from our library.', 'craftforms'),
    },
    {
        key: 'pricing',
        title: __('Smart Variables & live pricing', 'craftforms'),
        description: __('Formulas, 2D price matrices and 50+ functions calculate the exact price on the server.', 'craftforms'),
    },
    {
        key: 'logic',
        title: __('Conditional logic', 'craftforms'),
        description: __('Show, hide or disable any field or element by CSS selector — instantly, in the browser.', 'craftforms'),
    },
    {
        key: 'configurator',
        title: __('Layered-image configurator', 'craftforms'),
        description: __('Stack and recolor PNG layers that react live to every choice the customer makes.', 'craftforms'),
    },
    {
        key: 'cropper',
        title: __('Image cropper & filters', 'craftforms'),
        description: __('Aspect-locked cropping and filters that trim artwork to the exact proportions you produce.', 'craftforms'),
    },
    {
        key: 'booking',
        title: __('Booking datepicker & inventory', 'craftforms'),
        description: __('Date ranges, time slots and per-date availability that prevents double-booking automatically.', 'craftforms'),
    },
    {
        key: 'payments',
        title: __('Stripe, PayPal, Mollie & Square checkout', 'craftforms'),
        description: __('Hosted checkout or inline card elements, with server-side price validation on every charge.', 'craftforms'),
    },
    {
        key: 'woo',
        title: __('WooCommerce integration', 'craftforms'),
        description: __('Attach configurators and calculated prices to any product; options travel through checkout.', 'craftforms'),
    },
    {
        key: 'orders',
        title: __('Catalog, orders & analytics', 'craftforms'),
        description: __('Sell products and bookings without WooCommerce — orders, refunds and revenue reports live in wp-admin.', 'craftforms'),
    },
    {
        key: 'api',
        title: __('REST API & headless', 'craftforms'),
        description: __('Readable endpoints, external-domain submissions and self-sizing embeds for any front end.', 'craftforms'),
    },
    {
        key: 'uploads',
        title: __('File uploads', 'craftforms'),
        description: __('Let customers attach artwork, documents and photos — stored outside the public media library.', 'craftforms'),
    },
    {
        key: 'fields',
        title: __('Advanced field types', 'craftforms'),
        description: __('Range sliders, color pickers, repeaters, value presets, live charts and framed-artwork previews.', 'craftforms'),
    },
    {
        key: 'register',
        title: __('Register user & create post', 'craftforms'),
        description: __('Turn a submission into a WordPress user or a post, with any field mapped to any meta key.', 'craftforms'),
    },
];

// free: true | false | string (string = "included, with a caveat/extra")
const COMPARISON = [
    { label: __('Visual Gutenberg form builder', 'craftforms'), free: true, pro: true },
    { label: __('Unlimited forms & submissions', 'craftforms'), free: true, pro: true },
    { label: __('Submission database, CSV & JSON export', 'craftforms'), free: true, pro: true },
    { label: __('Invisible spam protection', 'craftforms'), free: true, pro: true },
    { label: __('Branded email designer', 'craftforms'), free: true, pro: true },
    { label: __('SMTP manager & email log', 'craftforms'), free: true, pro: true },
    { label: __('PDF builder & generation', 'craftforms'), free: true, pro: __('＋ order documents', 'craftforms') },
    { label: __('Contact Form 7 & Uni CPO import', 'craftforms'), free: true, pro: true },
    {
        label: __('Submit actions', 'craftforms'),
        free: __('Save, email, PDF, webhook', 'craftforms'),
        pro: __('＋ file uploads, register user, create post, orders, add to cart', 'craftforms'),
    },
    { label: __('Smart Variables & live pricing', 'craftforms'), free: false, pro: true },
    { label: __('Conditional logic', 'craftforms'), free: false, pro: true },
    { label: __('Layered image, cropper, charts & sliders', 'craftforms'), free: false, pro: true },
    { label: __('Booking datepicker & availability', 'craftforms'), free: false, pro: true },
    { label: __('Stripe, PayPal, Mollie & Square payments', 'craftforms'), free: false, pro: true },
    { label: __('WooCommerce integration', 'craftforms'), free: false, pro: true },
    { label: __('Catalog, orders & analytics', 'craftforms'), free: false, pro: true },
    { label: __('REST API, embeds & headless', 'craftforms'), free: false, pro: true },
];

const STEPS = [
    {
        title: __('1. Pick a plan and check out', 'craftforms'),
        description: __('Choose a plan on craftformswp.com. An email lets you set your password: your account holds your licence and the PRO download.', 'craftforms'),
    },
    {
        title: __('2. Download the PRO plugin', 'craftforms'),
        description: __('From your account, Downloads. PRO ships as its own package and replaces the free version.', 'craftforms'),
    },
    {
        title: __('3. Upload and activate it', 'craftforms'),
        description: __('Plugins → Add New → Upload Plugin. Your forms, submissions, templates and settings all stay exactly where they are.', 'craftforms'),
    },
    {
        title: __('4. Connect your account', 'craftforms'),
        description: __('CraftForms → Settings → Activate PRO → Connect your account: one click, no code to copy. Setting up a client’s site? You can paste that site’s own activation code instead.', 'craftforms'),
    },
];

function ComparisonCell({ value, variant }) {
    // Label on the wrapper rather than a visually-hidden text node — the cell is
    // an icon and nothing else, and this keeps the page from leaning on WP's
    // global .screen-reader-text rules.
    if (value === true) {
        return (
            <span
                role="img"
                aria-label={__('Included', 'craftforms')}
                className={`craftforms-upgrade-table__yes craftforms-upgrade-table__yes--${variant}`}
            >
                <CheckIcon />
            </span>
        );
    }
    if (value === false) {
        return (
            <span role="img" aria-label={__('Not included', 'craftforms')} className="craftforms-upgrade-table__no">
                <DashIcon />
            </span>
        );
    }
    return <span className="craftforms-upgrade-table__note">{value}</span>;
}

function PlanCard({ plan }) {
    return (
        <div className={`craftforms-upgrade-plan${plan.highlight ? ' craftforms-upgrade-plan--featured' : ''}`}>
            {plan.badge && <span className="craftforms-upgrade-plan__badge">{plan.badge}</span>}
            <h3 className="craftforms-upgrade-plan__name">{plan.name}</h3>
            <div className="craftforms-upgrade-plan__price">
                <strong>{plan.price}</strong>
                {plan.price_alt && (
                    <span className="craftforms-upgrade-plan__price-alt">{plan.price_alt}</span>
                )}
                {plan.period && (
                    <span className="craftforms-upgrade-plan__price-period">{plan.period}</span>
                )}
            </div>
            {plan.tagline && <p className="craftforms-upgrade-plan__tagline">{plan.tagline}</p>}
            <ul className="craftforms-upgrade-plan__features">
                {(plan.features || []).map((feature) => (
                    <li key={feature}>
                        <CheckIcon width={14} height={14} />
                        <span>{feature}</span>
                    </li>
                ))}
            </ul>
            <a
                href={buyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={`craftforms-admin-btn craftforms-upgrade-btn${plan.highlight ? ' craftforms-upgrade-btn--gold' : ' craftforms-upgrade-btn--outlined-gold'}`}
            >
                {__('Get PRO', 'craftforms')}
            </a>
        </div>
    );
}

export default function UpgradeApp() {
    const forYou = FOR_GOAL[data.goal] || [];
    const orderedFeatures = [
        ...forYou.map((k) => PRO_FEATURES.find((f) => f.key === k)).filter(Boolean),
        ...PRO_FEATURES.filter((f) => !forYou.includes(f.key)),
    ];
    return (
        <>
            <TopBar />
            <div className="craftforms-admin-wrapper__page">
                <div className="craftforms-admin-wrapper__page-header">
                    <PageHeading
                        title={__('Upgrade to PRO', 'craftforms')}
                        badge={__('Free version active', 'craftforms')}
                    />
                </div>
                <div className="craftforms-admin-wrapper__page-content">

                    <section className="craftforms-upgrade-hero">
                        <div className="craftforms-upgrade-hero__content">
                            <span className="craftforms-upgrade-hero__eyebrow">
                                <ProIcon width={16} height={16} />
                                {__('CraftForms PRO', 'craftforms')}
                            </span>
                            <h2 className="craftforms-upgrade-hero__title">
                                {__('Your forms already work. PRO makes them sell.', 'craftforms')}
                            </h2>
                            <p className="craftforms-upgrade-hero__text">
                                {__('Live pricing, conditional logic, visual configurators, bookings, payments and a full REST API — built into the same block editor you are using now. One package, no add-ons to buy later.', 'craftforms')}
                            </p>
                            <div className="craftforms-upgrade-hero__actions">
                                <a
                                    href={buyUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="craftforms-admin-btn craftforms-upgrade-btn craftforms-upgrade-btn--gold craftforms-upgrade-btn--lg"
                                >
                                    {__('Get CraftForms PRO', 'craftforms')}
                                </a>
                                <a
                                    href={featuresUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="craftforms-admin-btn craftforms-admin-btn--outlined craftforms-upgrade-btn--lg"
                                >
                                    {__('See all features', 'craftforms')}
                                </a>
                            </div>
                            <p className="craftforms-upgrade-hero__meta">
                                {__('Activate on up to 5 sites, or unlimited sites for life. Keep every form you have already built.', 'craftforms')}
                            </p>
                        </div>
                    </section>

                    <section className="craftforms-upgrade-section">
                        <h2 className="craftforms-upgrade-section__title">{__('What PRO adds', 'craftforms')}</h2>
                        <p className="craftforms-upgrade-section__intro">
                            {data.goalLabel
                                ? sprintf(
                                    /* translators: %s: what the site is for, e.g. "Take bookings" */
                                    __('You told CraftForms your forms are to: %s. What helps with that comes first. Everything is in the PRO package; nothing is sold separately.', 'craftforms'),
                                    data.goalLabel
                                )
                                : __('Everything below is part of the PRO package — nothing here is sold separately.', 'craftforms')}
                        </p>
                        <div className="craftforms-upgrade-features">
                            {orderedFeatures.map((feature) => (
                                <div key={feature.title} className={`craftforms-upgrade-feature${forYou.includes(feature.key) ? ' is-for-you' : ''}`}>
                                    <h3 className="craftforms-upgrade-feature__title">
                                        <ProIcon width={15} height={15} />
                                        {feature.title}
                                        {forYou.includes(feature.key) && <span className="craftforms-upgrade-feature__for-you">{__('For you', 'craftforms')}</span>}
                                    </h3>
                                    <p className="craftforms-upgrade-feature__desc">{feature.description}</p>
                                </div>
                            ))}
                        </div>
                        <p className="craftforms-upgrade-section__footnote">
                            <a href={featuresUrl} target="_blank" rel="noopener noreferrer">
                                {__('See every feature on craftformswp.com →', 'craftforms')}
                            </a>
                        </p>
                    </section>

                    <section className="craftforms-upgrade-section">
                        <h2 className="craftforms-upgrade-section__title">{__('Free vs PRO', 'craftforms')}</h2>
                        <div className="craftforms-upgrade-table__scroll">
                            <table className="craftforms-upgrade-table">
                                <thead>
                                    <tr>
                                        <th scope="col">{__('Feature', 'craftforms')}</th>
                                        <th scope="col">{__('Free', 'craftforms')}</th>
                                        <th scope="col" className="craftforms-upgrade-table__pro-col">
                                            <ProIcon width={14} height={14} />
                                            {__('PRO', 'craftforms')}
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {COMPARISON.map((row) => (
                                        <tr key={row.label}>
                                            <th scope="row">{row.label}</th>
                                            <td><ComparisonCell value={row.free} variant="free" /></td>
                                            <td className="craftforms-upgrade-table__pro-col">
                                                <ComparisonCell value={row.pro} variant="pro" />
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </section>

                    {plans.length > 0 && (
                        <section className="craftforms-upgrade-section">
                            <h2 className="craftforms-upgrade-section__title">{__('Choose your plan', 'craftforms')}</h2>
                            <p className="craftforms-upgrade-section__intro">
                                {__('Every paid plan includes the complete PRO package. Check the site for current prices and offers.', 'craftforms')}
                            </p>
                            <div className="craftforms-upgrade-plans">
                                {plans.map((plan) => (
                                    <PlanCard key={plan.key || plan.name} plan={plan} />
                                ))}
                            </div>
                        </section>
                    )}

                    <section className="craftforms-upgrade-section">
                        <h2 className="craftforms-upgrade-section__title">{__('How activation works', 'craftforms')}</h2>
                        <ol className="craftforms-upgrade-steps">
                            {STEPS.map((step) => (
                                <li key={step.title} className="craftforms-upgrade-step">
                                    <strong>{step.title}</strong>
                                    <span>{step.description}</span>
                                </li>
                            ))}
                        </ol>
                        <div className="craftforms-upgrade-steps__actions">
                            <a
                                href={buyUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="craftforms-admin-btn craftforms-upgrade-btn craftforms-upgrade-btn--gold"
                            >
                                {__('Start at step 1', 'craftforms')}
                            </a>
                            {pluginsUrl && (
                                <a href={pluginsUrl} className="craftforms-admin-btn craftforms-admin-btn--outlined">
                                    {__('Already bought it? Upload the PRO zip', 'craftforms')}
                                </a>
                            )}
                            <a
                                href={docsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="craftforms-admin-btn craftforms-admin-btn--outlined"
                            >
                                {__('Read the docs', 'craftforms')}
                            </a>
                        </div>
                    </section>

                </div>
            </div>
        </>
    );
}
