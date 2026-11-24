import { useState, useEffect } from '@wordpress/element';
import { wpApiFetch } from './api';

const { __ } = wp.i18n;

const adminData = window.craftformsAdmin || {};
const excluded = (adminData.excludePageIds || []).map(Number);

/**
 * Search-as-you-type page chooser for "At the end of an existing page". Lists pages the
 * user can edit (drafts included), minus WooCommerce's cart/checkout/account pages.
 */
export default function PagePicker({ value, onChange }) {
    const [search, setSearch] = useState('');
    const [pages, setPages] = useState([]);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        const timer = setTimeout(() => {
            const query = new URLSearchParams({
                per_page: '20',
                context: 'edit',
                status: 'publish,draft,private,pending,future',
                orderby: search ? 'relevance' : 'modified',
                _fields: 'id,title,status',
            });
            if (search) query.set('search', search);
            wpApiFetch(`/wp/v2/pages?${query.toString()}`, { method: 'GET' })
                .then((list) => {
                    if (!cancelled) setPages((Array.isArray(list) ? list : []).filter((p) => !excluded.includes(p.id)));
                })
                .catch(() => !cancelled && setPages([]))
                .finally(() => !cancelled && setLoading(false));
        }, 250);
        return () => { cancelled = true; clearTimeout(timer); };
    }, [search]);

    const titleOf = (p) => (p.title?.raw || p.title?.rendered || __('(no title)', 'craftforms'));

    return (
        <span className="cf-page-picker">
            <input
                type="search"
                className="cf-wizard-placement__input"
                placeholder={__('Search pages…', 'craftforms')}
                aria-label={__('Search pages', 'craftforms')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
            />
            <span className="cf-page-picker__list" role="listbox" aria-label={__('Pages', 'craftforms')}>
                {loading && !pages.length && <span className="cf-page-picker__empty">{__('Loading pages…', 'craftforms')}</span>}
                {!loading && !pages.length && <span className="cf-page-picker__empty">{__('No pages found.', 'craftforms')}</span>}
                {pages.map((p) => (
                    <button
                        key={p.id}
                        type="button"
                        role="option"
                        aria-selected={value?.id === p.id}
                        className={`cf-page-picker__option${value?.id === p.id ? ' is-selected' : ''}`}
                        onClick={() => onChange({ id: p.id, title: titleOf(p), status: p.status })}
                    >
                        <span>{titleOf(p)}</span>
                        {p.status !== 'publish' && <span className="cf-page-picker__status">{p.status}</span>}
                    </button>
                ))}
            </span>
        </span>
    );
}
