/**
 * Filter & Search config for a radio / checkbox field — the editor mirror of
 * Base_Block::get_choice_filter_config() in PHP. Keep the two in step.
 */

// A filterable list is usually long, so it scrolls inside a box unless the author
// saved a height. 0 is an explicit "no limit".
export const CHOICE_FILTER_DEFAULT_MAX_HEIGHT = 315;

export const getChoiceFilterMaxHeight = (cfg) => {
    if (!cfg || cfg.maxHeight === undefined || cfg.maxHeight === null) {
        return CHOICE_FILTER_DEFAULT_MAX_HEIGHT;
    }
    return Math.max(0, parseInt(cfg.maxHeight, 10) || 0);
};

/**
 * @param {Object} attributes Field block attributes.
 * @return {null|{search: boolean, placeholder: string, facets: Array, maxHeight: number, emptyText: string}}
 */
export const getChoiceFilterConfig = (attributes) => {
    const cfg = attributes?.choiceFilter;
    if (!cfg || typeof cfg !== 'object' || !cfg.enabled) {
        return null;
    }
    const facets = (Array.isArray(cfg.facets) ? cfg.facets : [])
        .filter((f) => f && f.key)
        .map((f) => ({ key: f.key, label: f.label || f.key, allLabel: f.allLabel || '' }));
    const search = cfg.search !== false;
    if (!search && !facets.length) {
        return null;
    }
    return {
        search,
        placeholder: cfg.placeholder || '',
        facets,
        maxHeight: getChoiceFilterMaxHeight(cfg),
        emptyText: cfg.emptyText || '',
    };
};

/** An option's facet values: {key: [value, ...]} from the comma-separated strings. */
export const getOptionFacetValues = (facets, filter) => {
    const out = {};
    filter.facets.forEach(({ key }) => {
        const vals = String(facets?.[key] ?? '').split(',').map((v) => v.trim()).filter(Boolean);
        if (vals.length) out[key] = vals;
    });
    return out;
};

// Case- and accent-insensitive, same as the frontend runtime.
export const normalizeChoiceText = (s) => String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

/** Wrapper classes + CSS var the field needs, matching the PHP renderer. */
export const getChoiceFilterWrapperProps = (attributes) => {
    const filter = getChoiceFilterConfig(attributes);
    if (!filter) {
        return { className: '', style: {} };
    }
    return {
        className: ['cf-has-choice-filter', filter.maxHeight > 0 ? 'cf-has-choice-scroll' : ''].filter(Boolean).join(' '),
        style: filter.maxHeight > 0 ? { '--cf-choice-max-height': `${filter.maxHeight}px` } : {},
    };
};
