import { useState, useEffect, useCallback } from '@wordpress/element';
import { Icon, check } from '@wordpress/icons';
import { cfApiFetch } from './api';
import { Choices, saveUses, PAID } from './UsesStep';

const { __, sprintf } = wp.i18n;

/**
 * A host who ticks several uses on Getting Started gets one form: the first. These
 * show the rest, page by page, until each has its form (persona videos, 2026-11-05).
 * Each page's own Setup tab adds its form in one click; this only points there.
 */

/** What each page asks the host to add, as whole sentences: the page name can be renamed. */
const PAGE_COPY = {
    enquiries: {
        /* translators: %s: the page's name, e.g. Enquiries */
        title: (label) => sprintf(__('%s: add a contact form', 'craftforms'), label),
        text: () => __('Messages from it land in one inbox, with notes on each person.', 'craftforms'),
    },
    bookings: {
        /* translators: %s: the page's name, e.g. Bookings */
        title: (label) => sprintf(__('%s: add your booking form', 'craftforms'), label),
        text: () => __('Guests pick the dates and you see every stay on the calendar.', 'craftforms'),
    },
    rentals: {
        /* translators: %s: the page's name, e.g. Rentals */
        title: (label) => sprintf(__('%s: add your rental form', 'craftforms'), label),
        text: () => __('Customers pick what and when, and you see what is out and when it comes back.', 'craftforms'),
    },
    schedule: {
        /* translators: %s: the page's name, e.g. Appointments */
        title: (label) => sprintf(__('%s: add your booking form', 'craftforms'), label),
        text: () => __('Customers pick a time, and the places left are counted for you.', 'craftforms'),
    },
    products: {
        /* translators: %s: the page's name, e.g. Products */
        title: (label) => sprintf(__('%s: add your order form', 'craftforms'), label),
        text: () => __('Customers order your products, and the orders land in Orders.', 'craftforms'),
    },
    orders: {
        /* translators: %s: the page's name, e.g. Orders */
        title: (label) => sprintf(__('%s: add your order form', 'craftforms'), label),
        text: () => __('Customers order your products, and the orders land in Orders.', 'craftforms'),
    },
};

const copyFor = (id) => PAGE_COPY[id] || PAGE_COPY.enquiries;

/** The pages' progress, fetched again when the host comes back to this tab. */
function useProgress(initial) {
    const [state, setState] = useState(initial || null);
    const load = useCallback(() => {
        cfApiFetch('/work/pages/progress').then(setState).catch(() => {});
    }, []);
    useEffect(() => {
        if (!initial) load();
        const again = () => document.visibilityState === 'visible' && load();
        document.addEventListener('visibilitychange', again);
        return () => document.removeEventListener('visibilitychange', again);
    }, [load]); // eslint-disable-line react-hooks/exhaustive-deps
    return state;
}

/**
 * Getting Started's done screen: one step per other page the host ticked. The page
 * the wizard just set up (its form is formId) isn't repeated.
 */
export function OtherPagesSteps({ ticked = [], formId = 0 }) {
    const state = useProgress(null);
    const ids = ticked.map((p) => p.id).filter(Boolean);
    const pages = (state?.pages || []).filter((p) => (ids.includes(p.id) || (p.id === 'products' && ids.includes('orders')))
        && !(p.forms || []).includes(Number(formId)));
    if (!pages.length) return null;
    return (
        <>
            <h3 className="cf-wizard-package__title">{__('Your other pages', 'craftforms')}</h3>
            <ol className="cf-wizard-next">
                {pages.map((p) => (
                    <li key={p.id} className={`cf-wizard-next__item${p.ready ? ' is-done' : ''}`}>
                        <div className="cf-wizard-next__text">
                            <strong>
                                <span className="cf-wizard-next__tick" aria-hidden="true">
                                    {p.ready ? <Icon icon={check} size={14} /> : null}
                                </span>
                                {copyFor(p.id).title(p.label)}
                                {p.ready && <span className="screen-reader-text">{__('(done)', 'craftforms')}</span>}
                            </strong>
                            <span>{copyFor(p.id).text()}</span>
                            <a
                                href={p.ready ? p.url : p.setupUrl}
                                className={`craftforms-admin-btn craftforms-admin-btn--${p.ready ? 'outlined' : 'primary'} craftforms-admin-btn--sm`}
                            >
                                {/* translators: %s: the page's name */}
                                {p.ready ? sprintf(__('Open %s', 'craftforms'), p.label) : __('Set it up', 'craftforms')}
                            </a>
                        </div>
                    </li>
                ))}
            </ol>
        </>
    );
}

/** Overview: each page on, "Set up" until it has its form, and adding a page in place. */
export function YourPages({ pages: initialPages = [], add = null }) {
    const state = useProgress({ pages: initialPages, add });
    const [adding, setAdding] = useState(false);
    const [picked, setPicked] = useState([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const pages = state?.pages || [];
    // A PRO page on a free build can't open: only what this build can show.
    const options = (state?.add?.options || []).filter((o) => !o.locked);
    if (!pages.length && !options.length) return null;

    const save = () => {
        setBusy(true);
        setError('');
        const uses = [...new Set([...(state.add.checked || []), ...picked])];
        saveUses(uses, picked.some((k) => PAID.includes(k)) ? (state.add.currency || 'EUR') : undefined)
            .then(() => window.location.reload())
            .catch((e) => {
                setError(e.message);
                setBusy(false);
            });
    };

    return (
        <section className="cf-overview-block cf-overview-pages" aria-labelledby="cf-overview-pages">
            <div className="cf-overview-block__head">
                <h2 id="cf-overview-pages" className="cf-overview-block__title">{__('Your pages', 'craftforms')}</h2>
                {options.length > 0 && !adding && (
                    <button type="button" className="cf-overview-link cf-overview-pages__add" onClick={() => setAdding(true)}>
                        {__('Add a page', 'craftforms')}
                    </button>
                )}
            </div>
            {!pages.length && !adding && (
                <p className="cf-overview-empty">{__('No pages yet. Add one for what you manage here: messages, stays, rentals, appointments or orders.', 'craftforms')}</p>
            )}
            {pages.length > 0 && (
                <ul className="cf-overview-list">
                    {pages.map((p) => (
                        <li key={p.id} className="cf-overview-row">
                            <span className="cf-overview-row__main">
                                <a className="cf-overview-row__title" href={p.url}>{p.label}</a>
                                <span className="cf-overview-row__sub">
                                    {p.ready ? __('Its form is set up.', 'craftforms') : __('No form yet.', 'craftforms')}
                                </span>
                            </span>
                            {p.ready
                                ? <span className="cf-overview-pages__ready"><Icon icon={check} size={16} />{__('Ready', 'craftforms')}</span>
                                : <a className="craftforms-admin-btn craftforms-admin-btn--primary craftforms-admin-btn--sm" href={p.setupUrl}>{__('Set up', 'craftforms')}</a>}
                        </li>
                    ))}
                </ul>
            )}
            {adding && (
                <div className="cf-overview-pages__picker">
                    <p className="cf-overview-pages__lead">{__('Tick what else you manage here. Each one adds a page to your menu.', 'craftforms')}</p>
                    <Choices options={options} checked={picked} onChange={setPicked} />
                    {error && <p role="alert">{error}</p>}
                    <div className="cf-overview-pages__actions">
                        <button type="button" className="craftforms-admin-btn craftforms-admin-btn--primary" disabled={busy || !picked.length} onClick={save}>
                            {__('Add to my menu', 'craftforms')}
                        </button>
                        <button type="button" className="craftforms-admin-btn craftforms-admin-btn--secondary" disabled={busy} onClick={() => { setAdding(false); setPicked([]); }}>
                            {__('Cancel', 'craftforms')}
                        </button>
                    </div>
                </div>
            )}
        </section>
    );
}
