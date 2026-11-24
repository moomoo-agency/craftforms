import { useState, useEffect, useMemo, useRef } from '@wordpress/element';

import { formsAPI } from '../../services/api';
import StatusBadge from '../StatusBadge';

const { __, _n, sprintf } = wp.i18n;

// The part of a URL people recognise a page by: "/shop/blinds/" instead of the full address.
const urlPath = (url) => {
    try {
        const { pathname, search } = new URL(url);
        return decodeURIComponent(pathname + search);
    } catch (e) {
        return url;
    }
};

/**
 * The full "Used In" list of one form, shown in a full-width row under it.
 *
 * Loads the list when opened (the forms list only carries the two most recent),
 * then filters it in place: a search box (title or address) and one chip per
 * post type. Entries are grouped by type, most recently edited first.
 *
 * @param {Object}   props
 * @param {number}   props.formId
 * @param {string}   props.formTitle
 * @param {Function} props.onClose
 */
const UsagePanel = ({ formId, formTitle, onClose }) => {
    const [posts, setPosts] = useState(null);
    const [error, setError] = useState(null);
    const [query, setQuery] = useState('');
    const [type, setType] = useState('');
    const searchRef = useRef(null);

    useEffect(() => {
        let cancelled = false;
        formsAPI.getFormUsage(formId)
            .then((res) => { if (!cancelled) setPosts(res.posts || []); })
            .catch((err) => { if (!cancelled) setError(err.message); });
        return () => { cancelled = true; };
    }, [formId]);

    useEffect(() => {
        if (posts && searchRef.current) {
            searchRef.current.focus();
        }
    }, [posts]);

    const types = useMemo(() => {
        const counts = new Map();
        (posts || []).forEach((p) => counts.set(p.type_label, (counts.get(p.type_label) || 0) + 1));
        return [...counts.entries()].sort((a, b) => b[1] - a[1]);
    }, [posts]);

    const groups = useMemo(() => {
        const needle = query.trim().toLowerCase();
        const byType = new Map(types.map(([label]) => [label, []]));
        (posts || []).forEach((p) => {
            if (type && p.type_label !== type) return;
            if (needle && !`${p.title} ${p.view_url ? urlPath(p.view_url) : ''}`.toLowerCase().includes(needle)) return;
            byType.get(p.type_label).push(p);
        });
        return [...byType.entries()].filter(([, items]) => items.length);
    }, [posts, types, query, type]);

    const shown = groups.reduce((n, [, items]) => n + items.length, 0);

    const onKeyDown = (e) => {
        if (e.key === 'Escape') {
            e.stopPropagation();
            onClose();
        }
    };

    return (
        <div
            id={`craftforms-usage-${formId}`}
            className="craftforms-usage-panel"
            role="region"
            aria-label={sprintf(
                /* translators: %s: form name. */
                __('Where "%s" is used', 'craftforms'),
                formTitle
            )}
            onKeyDown={onKeyDown}
        >
            <div className="craftforms-usage-panel__head">
                <input
                    ref={searchRef}
                    type="search"
                    className="craftforms-admin-input craftforms-usage-panel__search"
                    placeholder={__('Search by title or address…', 'craftforms')}
                    aria-label={__('Search pages using this form', 'craftforms')}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    disabled={!posts}
                />
                {types.length > 1 && (
                    <div className="craftforms-usage-panel__types" role="group" aria-label={__('Filter by type', 'craftforms')}>
                        <button
                            type="button"
                            className="craftforms-usage-panel__chip"
                            aria-pressed={!type}
                            onClick={() => setType('')}
                        >
                            {__('All', 'craftforms')} <span>{posts.length}</span>
                        </button>
                        {types.map(([label, count]) => (
                            <button
                                key={label}
                                type="button"
                                className="craftforms-usage-panel__chip"
                                aria-pressed={type === label}
                                onClick={() => setType(type === label ? '' : label)}
                            >
                                {label} <span>{count}</span>
                            </button>
                        ))}
                    </div>
                )}
                <button
                    type="button"
                    className="craftforms-admin-btn craftforms-admin-btn--outlined craftforms-usage-panel__close"
                    onClick={onClose}
                >
                    {__('Close', 'craftforms')}
                </button>
            </div>

            {error && (
                <p className="craftforms-usage-panel__note">{sprintf(__('Error: %s', 'craftforms'), error)}</p>
            )}
            {!error && !posts && (
                <p className="craftforms-usage-panel__note">{__('Loading…', 'craftforms')}</p>
            )}
            {posts && (
                <>
                    <p className="craftforms-usage-panel__note" aria-live="polite">
                        {shown === posts.length
                            ? sprintf(
                                /* translators: %d: number of pages/posts/products. */
                                _n('Used in %d place, most recently edited first.', 'Used in %d places, most recently edited first.', posts.length, 'craftforms'),
                                posts.length
                            )
                            : sprintf(
                                /* translators: 1: number shown, 2: total number. */
                                __('Showing %1$d of %2$d.', 'craftforms'),
                                shown,
                                posts.length
                            )}
                    </p>
                    {shown === 0 && (
                        <p className="craftforms-usage-panel__empty">{__('Nothing matches your search.', 'craftforms')}</p>
                    )}
                    <div className="craftforms-usage-panel__groups">
                        {groups.map(([label, items]) => (
                            <section key={label} className="craftforms-usage-panel__group">
                                {groups.length > 1 && (
                                    <h3 className="craftforms-usage-panel__group-title">
                                        {label} <span>{items.length}</span>
                                    </h3>
                                )}
                                <ul className="craftforms-usage-panel__list">
                                    {items.map((p) => (
                                        <li key={p.id} className="craftforms-usage-panel__item">
                                            <div className="craftforms-usage-panel__main">
                                                <a
                                                    href={p.edit_url}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className="craftforms-usage-panel__title"
                                                    title={p.title}
                                                >
                                                    {p.title}
                                                </a>
                                                {p.status !== 'publish' && (
                                                    <StatusBadge tone="warning">{p.status_label}</StatusBadge>
                                                )}
                                                {p.view_url && (
                                                    <span className="craftforms-usage-panel__path" title={p.view_url}>
                                                        {urlPath(p.view_url)}
                                                    </span>
                                                )}
                                            </div>
                                            <div className="craftforms-usage-panel__actions">
                                                {p.edit_url && (
                                                    <a href={p.edit_url} target="_blank" rel="noreferrer">
                                                        {__('Edit', 'craftforms')}
                                                    </a>
                                                )}
                                                {p.view_url && (
                                                    <a href={p.view_url} target="_blank" rel="noreferrer">
                                                        {__('View', 'craftforms')}
                                                    </a>
                                                )}
                                            </div>
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        ))}
                    </div>
                </>
            )}
        </div>
    );
};

export default UsagePanel;
