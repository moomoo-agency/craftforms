import { useState, useMemo } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';
import { getOptionFacetValues, normalizeChoiceText } from '../utils/choice-filter-config';

/**
 * Editor preview of the Filter & Search toolbar (see Base_Block::choice_filter_html()).
 * Same markup and classes as the frontend, so it picks up the same styles, and it
 * really filters: options that don't match are hidden with a scoped style rule,
 * which makes it the quickest way to find one option among hundreds while editing.
 * A checked option always stays visible, as on the frontend.
 *
 * @param {Object|null} filter       Output of getChoiceFilterConfig(); null renders nothing.
 * @param {Array}       optionBlocks The options-group's option blocks.
 * @return {{toolbar: JSX.Element|null, after: JSX.Element|null}} Nodes to place
 *         before and after the options list.
 */
const useChoiceFilterPreview = (filter, optionBlocks) => {
    const [search, setSearch] = useState('');
    const [selected, setSelected] = useState({});

    // Dropdown entries come from the values the options use, naturally sorted.
    const facetValues = useMemo(() => {
        const out = {};
        if (!filter) return out;
        filter.facets.forEach(({ key }) => {
            const seen = new Map();
            optionBlocks.forEach((b) => {
                (getOptionFacetValues(b.attributes.facets, filter)[key] || []).forEach((v) => {
                    if (!seen.has(v.toLowerCase())) seen.set(v.toLowerCase(), v);
                });
            });
            out[key] = [...seen.values()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
        });
        return out;
    }, [filter, optionBlocks]);

    const hiddenIds = useMemo(() => {
        const active = Object.entries(selected).filter(([, v]) => v !== '').map(([k, v]) => [k, normalizeChoiceText(v)]);
        const terms = normalizeChoiceText(search).split(/\s+/).filter(Boolean);
        if (!filter || (!active.length && !terms.length)) return [];
        return optionBlocks.filter((b) => {
            const a = b.attributes;
            const facets = getOptionFacetValues(a.facets, filter);
            const facetText = Object.values(facets).flat().map(normalizeChoiceText);
            const text = normalizeChoiceText(`${(a.label || '').replace(/<[^>]*>/g, '')} ${a.value || ''}`) + ' ' + facetText.join(' ');
            const match = active.every(([key, val]) => (facets[key] || []).some((v) => normalizeChoiceText(v) === val))
                && terms.every((t) => text.includes(t));
            return !match && !a.checked;
        }).map((b) => b.clientId);
    }, [search, selected, optionBlocks, filter]);

    const allHidden = optionBlocks.length > 0 && hiddenIds.length === optionBlocks.length;

    if (!filter) {
        return { toolbar: null, after: null };
    }

    const toolbar = (
        <div className="cf-choice-filter" role="search">
            {filter.facets.map((facet) => (facetValues[facet.key]?.length ? (
                <select
                    key={facet.key}
                    className="cf-choice-filter__facet"
                    aria-label={facet.label}
                    value={selected[facet.key] || ''}
                    onChange={(e) => setSelected({ ...selected, [facet.key]: e.target.value })}
                >
                    <option value="">{facet.allLabel || facet.label}</option>
                    {facetValues[facet.key].map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
            ) : null))}
            {filter.search && (
                <input
                    type="search"
                    className="cf-choice-filter__search"
                    placeholder={filter.placeholder || __('Search…', 'craftforms')}
                    aria-label={filter.placeholder || __('Search…', 'craftforms')}
                    autoComplete="off"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}
                />
            )}
            {hiddenIds.length > 0 && (
                <style>{hiddenIds.map((id) => `#block-${id}`).join(',') + '{display:none !important}'}</style>
            )}
        </div>
    );

    const after = hiddenIds.length > 0 ? (
        <>
            {allHidden && (
                <p className="cf-choice-filter__empty">
                    {filter.emptyText || __('No matching options.', 'craftforms')}
                </p>
            )}
            <span className="cf-choice-filter__status" aria-live="polite">
                {sprintf(
                    /* translators: %d: number of options matching the filter */
                    __('%d options shown', 'craftforms'),
                    optionBlocks.length - hiddenIds.length
                )}
            </span>
        </>
    ) : null;

    return { toolbar, after };
};

export default useChoiceFilterPreview;
