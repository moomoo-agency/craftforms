/**
 * Combine generated options with the field's current ones.
 *  replace: generated only
 *  append:  current + generated whose value is new
 *  merge:   update current options that share a value (label, image, price,
 *           facets), keep the rest, then add the new ones. Re-running a merge
 *           later is how the list is refreshed; nothing stays linked.
 */
export const combineOptions = (current, generated, mode, withPrices) => {
    if (mode === 'replace') return generated;
    const byValue = new Map(generated.map(o => [o.value, o]));
    if (mode === 'append') {
        const have = new Set(current.map(o => o.value));
        return [...current, ...generated.filter(o => !have.has(o.value))];
    }
    const merged = current.map(o => {
        const g = byValue.get(o.value);
        if (!g) return o;
        byValue.delete(o.value);
        const next = { ...o, label: g.label, facets: { ...(o.facets || {}), ...(g.facets || {}) } };
        if (g.image) next.image = g.image;
        if (withPrices && g.price !== undefined) next.price = g.price;
        return next;
    });
    return [...merged, ...byValue.values()];
};

/**
 * Attribute patch for a radio / checkbox / select field after "Generate from products or posts…".
 * With `sync`, the field keeps its options in sync with the posts (optionsSource 'posts').
 *
 * - options: the combined list from the generator.
 * - choiceFilter: generated filters are added (existing ones kept, matched by
 *   key) and Filter & Search is switched on when there are any.
 * - optionStyle: switched when the author picked one; image swatches also get
 *   a size, because a 0×0 swatch renders as an invisible sliver.
 * - radio defaultValue / checkbox checked flags pointing at removed values are
 *   dropped by the options themselves (radio: cleared here).
 */
export const applyGeneratedChoices = (attributes, { options, facets = [], optionStyle, sync = null }) => {
    const patch = { options };

    // "Keep in sync": the site rebuilds the options from the posts; these are today's.
    if (sync) {
        patch.optionsSource = 'posts';
        patch.postSource = sync;
    } else if (attributes.optionsSource === 'posts') {
        // A copy on a synced field ends the sync (the copy is what the author wanted).
        patch.optionsSource = '';
    }

    if (facets.length) {
        const cfg = attributes.choiceFilter || {};
        const current = Array.isArray(cfg.facets) ? cfg.facets : [];
        const have = new Set(current.map(f => f.key));
        patch.choiceFilter = {
            ...cfg,
            enabled: true,
            facets: [...current, ...facets.filter(f => !have.has(f.key)).map(f => ({ key: f.key, label: f.label, allLabel: '' }))],
        };
    }

    if (optionStyle) {
        patch.optionStyle = optionStyle;
        if (optionStyle === 'image' && !(attributes.optionSwatchWidth > 0) && !(attributes.optionSwatchHeight > 0)) {
            patch.optionSwatchWidth = 72;
            patch.optionSwatchHeight = 72;
        }
    }

    if (attributes.defaultValue !== undefined && attributes.defaultValue !== '' && !options.some(o => o.value === attributes.defaultValue)) {
        patch.defaultValue = '';
    }

    return patch;
};
