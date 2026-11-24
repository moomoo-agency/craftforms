import { useState, useEffect, useCallback, useRef } from '@wordpress/element';
import TopBar from '../TopBar';
import PageHeading from '../PageHeading';
import PageIntro from '../PageIntro';
import Tabs from '../Tabs';
import ProIcon from '../../../icons/ProIcon';
import { showLockedFeatures } from '../../../shared/locked-features';
import { formatDateTime, formatMoney, formatNumber } from '../../helpers/format';
import { cfApiFetch } from './api';
import { UsesCard } from './UsesStep';
import { YourPages } from './PagesProgress';
import { AdminExtensionSlot, getAdminExtensions } from '../../extensions';

const { __, _n, sprintf } = wp.i18n;

const adminData = window.craftformsAdmin || {};
const links = adminData.overview || {};
const upgradeUrl = adminData.upgradeUrl || 'https://craftformswp.com/#pricing';

const siteLocale = () => (window.wp?.date?.getSettings?.().l10n?.locale || document.documentElement.lang || 'en').replace('_', '-');

/** "5 minutes ago" for today's entries, the site's date + time for older ones. */
function relativeTime(iso) {
    const then = new Date(iso);
    const seconds = Math.round((then.getTime() - Date.now()) / 1000);
    if (Number.isNaN(seconds) || seconds < -86400) {
        return formatDateTime(iso);
    }
    try {
        const rtf = new Intl.RelativeTimeFormat(siteLocale(), { numeric: 'auto' });
        if (seconds > -60) return rtf.format(0, 'second');
        if (seconds > -3600) return rtf.format(Math.round(seconds / 60), 'minute');
        return rtf.format(Math.round(seconds / 3600), 'hour');
    } catch (e) {
        return formatDateTime(iso);
    }
}

function todayLabel() {
    const date = window.wp?.date;
    return date?.dateI18n ? date.dateI18n('l, F j', new Date()) : new Date().toLocaleDateString();
}

function SkeletonRows({ rows = 3 }) {
    return (
        <ul className="cf-overview-list" aria-hidden="true">
            {Array.from({ length: rows }, (_, i) => (
                <li key={i} className="cf-overview-row cf-overview-row--skeleton">
                    <span className="cf-overview-skeleton cf-overview-skeleton--wide" />
                    <span className="cf-overview-skeleton" />
                </li>
            ))}
        </ul>
    );
}

function Block({ title, id, action, children, className = '' }) {
    return (
        <section className={`cf-overview-block ${className}`} aria-labelledby={id}>
            <div className="cf-overview-block__head">
                <h2 id={id} className="cf-overview-block__title">{title}</h2>
                {action}
            </div>
            {children}
        </section>
    );
}

function LockedBlock({ title, id, text }) {
    // Where locked features are hidden (WordPress.org), the block isn't shown at all.
    if (!showLockedFeatures()) {
        return null;
    }
    return (
        <Block title={title} id={id} className="cf-overview-block--locked">
            <p className="cf-overview-locked">
                <ProIcon width={16} height={16} />
                <span>{text}</span>
            </p>
            <a className="cf-overview-link" href={upgradeUrl} target="_blank" rel="noopener noreferrer">
                {__('See what PRO includes', 'craftforms')}
                <span className="screen-reader-text">{__('(opens in a new tab)', 'craftforms')}</span>
            </a>
        </Block>
    );
}

function Change({ current, previous, format }) {
    if (!previous) {
        return <span className="cf-overview-figure__change">{__('Nothing the week before', 'craftforms')}</span>;
    }
    const pct = Math.round(((current - previous) / previous) * 100);
    const direction = pct > 0 ? 'up' : pct < 0 ? 'down' : 'same';
    const text = direction === 'same'
        /* translators: %s: last week's value */
        ? sprintf(__('Same as the week before (%s)', 'craftforms'), format(previous))
        : direction === 'up'
            /* translators: 1: percent change, 2: last week's value */
            ? sprintf(__('Up %1$d%% from %2$s the week before', 'craftforms'), pct, format(previous))
            /* translators: 1: percent change, 2: last week's value */
            : sprintf(__('Down %1$d%% from %2$s the week before', 'craftforms'), Math.abs(pct), format(previous));
    return <span className={`cf-overview-figure__change cf-overview-figure__change--${direction}`}>{text}</span>;
}

function KeyNumbers({ numbers, isPremium }) {
    const count = (n) => formatNumber(n, 0);
    const figures = [
        { key: 'submissions', label: __('Submissions', 'craftforms'), format: count, href: links.submissionsUrl },
    ];
    if (numbers.revenue) {
        // In the orders' own currency, as Analytics summed them: never the settings default by guess.
        figures.push({ key: 'revenue', label: __('Revenue', 'craftforms'), format: (n) => formatMoney(n, numbers.revenue.currency || undefined), href: links.analyticsUrl });
    }
    if (numbers.bookings) {
        figures.push({ key: 'bookings', label: __('Bookings', 'craftforms'), format: count, href: links.analyticsUrl });
    }

    return (
        <Block title={__('Last 7 days', 'craftforms')} id="cf-overview-numbers">
            <dl className="cf-overview-figures">
                {figures.map(({ key, label, format, href }) => (
                    <div key={key} className="cf-overview-figure">
                        <dt className="cf-overview-figure__label">
                            {href ? <a href={href}>{label}</a> : label}
                        </dt>
                        <dd className="cf-overview-figure__value">{format(numbers[key].current)}</dd>
                        <dd><Change current={numbers[key].current} previous={numbers[key].previous} format={format} /></dd>
                    </div>
                ))}
            </dl>
            {!isPremium && showLockedFeatures() && (
                <p className="cf-overview-locked cf-overview-locked--inline">
                    <ProIcon width={14} height={14} />
                    <span>
                        {__('Revenue and bookings are counted here with PRO.', 'craftforms')}{' '}
                        <a href={upgradeUrl} target="_blank" rel="noopener noreferrer">
                            {__('See what PRO includes', 'craftforms')}
                            <span className="screen-reader-text">{__('(opens in a new tab)', 'craftforms')}</span>
                        </a>
                    </span>
                </p>
            )}
        </Block>
    );
}

function attentionText(item) {
    switch (item.type) {
        case 'failed_emails':
            /* translators: %d: number of emails */
            return sprintf(_n('%d email failed to send in the last 7 days', '%d emails failed to send in the last 7 days', item.count, 'craftforms'), item.count);
        case 'to_answer':
            /* translators: %s: number of enquiries */
            return sprintf(_n('%s enquiry is waiting for your answer', '%s enquiries are waiting for your answer', item.count, 'craftforms'), formatNumber(item.count, 0));
        case 'waiting_enquiries':
            /* translators: %s: number of enquiries */
            return sprintf(_n('%s enquiry has waited more than 2 days for an answer', '%s enquiries have waited more than 2 days for an answer', item.count, 'craftforms'), formatNumber(item.count, 0));
        case 'stale_messages':
            /* translators: %s: number of messages */
            return sprintf(_n('%s message has been unread for more than 2 days', '%s messages have been unread for more than 2 days', item.count, 'craftforms'), formatNumber(item.count, 0));
        default: {
            const extra = attentionTypes()[item.type];
            return extra ? extra.text(item) : '';
        }
    }
}

/**
 * Attention rows other parts of CraftForms report (slot 'overview.attention'):
 * { type, text( item ), action(), dueSoon }.
 */
const attentionTypes = () => Object.fromEntries(getAdminExtensions('overview.attention').map((t) => [t.type, t]));

const ATTENTION_ACTIONS = {
    failed_emails: () => __('Open Email Logs', 'craftforms'),
    to_answer: () => __('Open Enquiries', 'craftforms'),
    waiting_enquiries: () => __('Answer them', 'craftforms'),
    stale_messages: () => __('Read them', 'craftforms'),
};

/** Not wrong yet, but coming: shown under their own heading, after what needs doing now. */
const DUE_SOON = ['waiting_enquiries', 'stale_messages'];
const isDueSoon = (type) => DUE_SOON.includes(type) || !!attentionTypes()[type]?.dueSoon;

function AttentionRows({ items }) {
    return (
        <ul className="cf-overview-list">
            {items.map((item) => (
                <li key={item.type} className="cf-overview-row">
                    <span className="cf-overview-row__main">{attentionText(item)}</span>
                    <a className="cf-overview-link" href={item.url}>{(ATTENTION_ACTIONS[item.type] || attentionTypes()[item.type]?.action)?.()}</a>
                </li>
            ))}
        </ul>
    );
}

/** What needs doing now, then what is due soon. Nothing at all when the site is in order. */
function NeedsAttention({ items }) {
    const now = (items || []).filter((i) => !isDueSoon(i.type));
    const soon = (items || []).filter((i) => isDueSoon(i.type));
    if (!now.length && !soon.length) {
        return (
            <Block title={__('Needs attention', 'craftforms')} id="cf-overview-attention">
                <p className="cf-overview-empty">{__('Nothing needs you right now.', 'craftforms')}</p>
            </Block>
        );
    }
    return (
        <Block title={__('Needs attention', 'craftforms')} id="cf-overview-attention" className={now.length ? 'cf-overview-block--attention' : ''}>
            {now.length > 0 && <AttentionRows items={now} />}
            {soon.length > 0 && (
                <>
                    <h3 className="cf-overview-group__title">{__('Due soon', 'craftforms')}</h3>
                    <AttentionRows items={soon} />
                </>
            )}
        </Block>
    );
}

const SETUP_LABELS = {
    /* translators: %d: number of forms */
    forms: (n) => sprintf(_n('%d form', '%d forms', n, 'craftforms'), n),
    /* translators: %d: number of email templates */
    emails: (n) => sprintf(_n('%d email template', '%d email templates', n, 'craftforms'), n),
    /* translators: %d: number of PDF templates */
    pdfs: (n) => sprintf(_n('%d PDF template', '%d PDF templates', n, 'craftforms'), n),
    /* translators: %d: number of flows */
    flows: (n) => sprintf(_n('%d flow', '%d flows', n, 'craftforms'), n),
    /* translators: %d: number of catalog items */
    items: (n) => sprintf(_n('%d catalog item', '%d catalog items', n, 'craftforms'), n),
    /* translators: %d: number of connected services */
    integrations: (n) => sprintf(_n('%d connected service', '%d connected services', n, 'craftforms'), n),
};

/** A zero is a next step, not a score: what to do instead of "0 flows". */
const SETUP_START = {
    forms: () => __('Create your first form', 'craftforms'),
    emails: () => __('Add an email template', 'craftforms'),
    pdfs: () => __('Add a PDF template', 'craftforms'),
    flows: () => __('Set up a flow', 'craftforms'),
    items: () => __('Add a catalog item', 'craftforms'),
    integrations: () => __('Connect a service', 'craftforms'),
};

/** What the site is built from, each a way to where it lives. */
function SetupGlance({ rows }) {
    if (!rows?.length) return null;
    return (
        <Block title={__('Your setup', 'craftforms')} id="cf-overview-setup">
            <ul className="cf-overview-setup">
                {rows.map((r) => (
                    <li key={r.key} className={r.count ? '' : 'is-empty'}>
                        <a href={r.url}>{r.count ? (SETUP_LABELS[r.key] || ((n) => `${r.key}: ${n}`))(r.count) : (SETUP_START[r.key] || SETUP_LABELS[r.key])(0)}</a>
                    </li>
                ))}
            </ul>
        </Block>
    );
}

/**
 * Analytics: the PRO bundle draws its charts here (window.craftformsAnalytics). On the
 * free build the bundle never loads, and the tab says what it would show.
 */
function AnalyticsTab() {
    const ref = useRef(null);
    useEffect(() => {
        if (!ref.current || !window.craftformsAnalytics) return undefined;
        return window.craftformsAnalytics.mount(ref.current);
    }, []);
    if (!links.analytics || !window.craftformsAnalytics) {
        return (
            <LockedBlock
                title={__('Analytics', 'craftforms')}
                id="cf-overview-analytics"
                text={__('Sales, orders, products sold and bookings over any period, with the top sellers, once you take orders or bookings with PRO.', 'craftforms')}
            />
        );
    }
    return <div ref={ref} className="cf-overview-analytics" />;
}

const OVERVIEW_TABS = [
    { id: 'summary', label: __('Summary', 'craftforms') },
    { id: 'analytics', label: __('Analytics', 'craftforms') },
];

const tabFromUrl = () => (new URLSearchParams(window.location.search).get('tab') === 'analytics' ? 'analytics' : 'summary');

function NewSubmissions({ submissions }) {
    const action = (
        <a
            className="cf-overview-link"
            href={submissions.unread > submissions.items.length ? (submissions.unreadUrl || submissions.url) : submissions.url}
        >
            {submissions.unread > submissions.items.length
                /* translators: %d: number of unread submissions */
                ? sprintf(_n('All %d unread', 'All %d unread', submissions.unread, 'craftforms'), submissions.unread)
                : __('All submissions', 'craftforms')}
        </a>
    );

    return (
        <Block title={__('New submissions', 'craftforms')} id="cf-overview-submissions" action={action}>
            {!submissions.items.length ? (
                <p className="cf-overview-empty">{__('Nothing new since you last looked. New entries appear here until you open them.', 'craftforms')}</p>
            ) : (
                <ul className="cf-overview-list">
                    {submissions.items.map((s) => {
                        const who = s.name || s.email;
                        return (
                            <li key={s.id} className="cf-overview-row">
                                <span className="cf-overview-row__main">
                                    <a className="cf-overview-row__title" href={s.url} title={who && s.email && s.name ? s.email : undefined}>
                                        {who || s.form}
                                    </a>
                                    {who && <span className="cf-overview-row__sub" title={s.form}>{s.form}</span>}
                                </span>
                                <time className="cf-overview-row__time" dateTime={s.date}>{relativeTime(s.date)}</time>
                            </li>
                        );
                    })}
                </ul>
            )}
        </Block>
    );
}

export default function Overview() {
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [tab, setTab] = useState(tabFromUrl);
    // The tab is in the address, so the old Analytics page's links and a reload land on it.
    const pickTab = (next) => {
        setTab(next);
        const url = new URL(window.location.href);
        if (next === 'summary') url.searchParams.delete('tab'); else url.searchParams.set('tab', next);
        window.history.replaceState(null, '', url);
    };

    const load = useCallback(() => {
        setError('');
        setData(null);
        cfApiFetch('/overview')
            .then(setData)
            .catch((e) => setError(e.message || __('Something went wrong.', 'craftforms')));
    }, []);

    useEffect(load, [load]);

    const actions = (
        <>
            {/* The menu lists every work page already: a row of buttons only helps a site with one or two. */}
            {(links.workPages || []).length <= 2 && (links.workPages || []).map((page) => (
                <a key={page.id} className="craftforms-admin-btn craftforms-admin-btn--secondary" href={page.url}>
                    {/* translators: %s: a work page's name */}
                    {sprintf(__('Open %s', 'craftforms'), page.label)}
                </a>
            ))}
            <a className="craftforms-admin-btn craftforms-admin-btn--secondary" href={links.submissionsUrl}>
                {__('View all submissions', 'craftforms')}
            </a>
            <a className="craftforms-admin-btn craftforms-admin-btn--primary" href={links.setupUrl}>
                {__('Create a form', 'craftforms')}
            </a>
        </>
    );

    const analyticsHidden = !showLockedFeatures() && (!links.analytics || !window.craftformsAnalytics);

    return (
        <>
            <TopBar />
            <div className="craftforms-admin-wrapper__page cf-overview">
                <div className="craftforms-admin-wrapper__page-header">
                    <PageHeading title={__('Overview', 'craftforms')} actions={actions} />
                    <PageIntro>{todayLabel()}</PageIntro>
                </div>
                <div className="craftforms-admin-wrapper__page-content">
                {links.workCard && <UsesCard card={links.workCard} />}

                {/* Analytics is PRO: where locked features are hidden and it is locked, no tabs. */}
                {!analyticsHidden && (
                <div className="craftforms-admin-table-wrapper">
                    <Tabs tabs={OVERVIEW_TABS} activeTab={tab} onTabChange={pickTab} />
                </div>
                )}

                {tab === 'analytics' && !analyticsHidden ? <AnalyticsTab /> : error ? (
                    <div className="cf-overview-error" role="alert">
                        <p>
                            {/* translators: %s: error message */}
                            {sprintf(__('The overview couldn’t load: %s', 'craftforms'), error)}
                        </p>
                        <button type="button" className="craftforms-admin-btn craftforms-admin-btn--secondary" onClick={load}>
                            {__('Try again', 'craftforms')}
                        </button>
                    </div>
                ) : !data ? (
                    <div className="cf-overview-grid" aria-busy="true">
                        <span className="screen-reader-text" role="status">{__('Loading the overview…', 'craftforms')}</span>
                        <Block title={__('Last 7 days', 'craftforms')} id="cf-overview-numbers"><SkeletonRows rows={1} /></Block>
                        <div className="cf-overview-columns">
                            {showLockedFeatures() && <Block title={__('Upcoming bookings', 'craftforms')} id="cf-overview-bookings"><SkeletonRows /></Block>}
                            <Block title={__('New submissions', 'craftforms')} id="cf-overview-submissions"><SkeletonRows /></Block>
                        </div>
                    </div>
                ) : (
                    <div className="cf-overview-grid">
                        <NeedsAttention items={data.attention} />
                        <YourPages pages={links.workProgress || []} add={links.workAdd || null} />
                        <KeyNumbers numbers={data.numbers} isPremium={data.isPremium} />
                        <div className="cf-overview-columns">
                            {data.isPremium
                                ? (data.bookings ? <AdminExtensionSlot slot="overview.bookings" bookings={data.bookings} Block={Block} /> : null)
                                : (
                                    <LockedBlock
                                        title={__('Upcoming bookings', 'craftforms')}
                                        id="cf-overview-bookings"
                                        text={__('See who is booked for the next 7 days, with times and customer names, once you take bookings with PRO.', 'craftforms')}
                                    />
                                )}
                            <NewSubmissions submissions={data.submissions} />
                        </div>
                        <SetupGlance rows={data.setup} />
                    </div>
                )}
                </div>
            </div>
        </>
    );
}
