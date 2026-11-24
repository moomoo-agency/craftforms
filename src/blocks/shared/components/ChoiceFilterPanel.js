import { PanelBody, TextControl, ToggleControl, Button, __experimentalNumberControl as NumberControl } from '@wordpress/components';
import { __, sprintf } from '@wordpress/i18n';
import slugify from '../../../helpers/slugify';
import { getChoiceFilterMaxHeight, CHOICE_FILTER_DEFAULT_MAX_HEIGHT } from '../utils/choice-filter-config';

/**
 * ChoiceFilterPanel — "Filter & Search" for radio / checkbox fields with many
 * options. Stored in the field's `choiceFilter` attribute:
 *   { enabled, search, placeholder, facets: [{key, label, allLabel}], maxHeight, emptyText }
 * Each option then carries a value per facet (options[].facets[key]); the
 * frontend dropdowns list whatever values the options actually use.
 */
const ChoiceFilterPanel = ({ attributes, setAttributes }) => {
    const cfg = attributes.choiceFilter || {};
    const facets = Array.isArray(cfg.facets) ? cfg.facets : [];
    const update = (patch) => setAttributes({ choiceFilter: { ...cfg, ...patch } });

    const setFacet = (index, patch) => {
        const next = facets.map((f, i) => (i === index ? { ...f, ...patch } : f));
        update({ facets: next });
    };

    // The key is derived from the first label typed and then frozen: options store
    // their values under it, so renaming the visible label must not orphan them.
    const onFacetLabelBlur = (index) => {
        const facet = facets[index];
        if (facet && !facet.key && facet.label) {
            const used = new Set(facets.map(f => f.key).filter(Boolean));
            const base = slugify(facet.label).replace(/-/g, '_') || 'facet';
            let key = base, n = 2;
            while (used.has(key)) key = `${base}_${n++}`;
            setFacet(index, { key });
        }
    };

    return (
        <PanelBody title={__('Filter & Search', 'craftforms')} initialOpen={false}>
            <p style={{ fontSize: '12px', color: 'var(--cf-text-subtle, #646970)', marginTop: 0 }}>
                {__('For fields with many options: adds dropdown filters and a search box above the choices. Works with every option style.', 'craftforms')}
            </p>
            <ToggleControl
                label={__('Enable filter & search', 'craftforms')}
                checked={!!cfg.enabled}
                onChange={(enabled) => update({ enabled })}
            />
            {cfg.enabled && (
                <>
                    <ToggleControl
                        label={__('Search box', 'craftforms')}
                        checked={cfg.search !== false}
                        onChange={(search) => update({ search })}
                        help={__('Matches option label, value and filter values.', 'craftforms')}
                    />
                    {cfg.search !== false && (
                        <TextControl
                            label={__('Search placeholder', 'craftforms')}
                            value={cfg.placeholder || ''}
                            placeholder={__('Search…', 'craftforms')}
                            onChange={(placeholder) => update({ placeholder })}
                        />
                    )}

                    <p style={{ fontSize: '12px', fontWeight: 500, textTransform: 'uppercase', margin: '16px 0 4px' }}>
                        {__('Filters', 'craftforms')}
                    </p>
                    <p style={{ fontSize: '12px', color: 'var(--cf-text-subtle, #646970)', marginTop: 0 }}>
                        {__('Each filter becomes a dropdown (e.g. Color, Pattern). Set each option\'s values under Options.', 'craftforms')}
                    </p>
                    {facets.map((facet, index) => (
                        <div key={facet.key || `new-${index}`} style={{ padding: '8px', marginBottom: '8px', border: '1px solid var(--cf-border, #dcdcde)', borderRadius: '4px', background: 'var(--cf-surface-subtle, #f6f7f7)' }}>
                            <TextControl
                                label={__('Filter label', 'craftforms')}
                                value={facet.label || ''}
                                onChange={(label) => setFacet(index, { label })}
                                onBlur={() => onFacetLabelBlur(index)}
                                help={facet.key ? `${__('Key', 'craftforms')}: ${facet.key}` : undefined}
                            />
                            <TextControl
                                label={__('"All" option text', 'craftforms')}
                                value={facet.allLabel || ''}
                                placeholder={facet.label || ''}
                                onChange={(allLabel) => setFacet(index, { allLabel })}
                                help={__('First dropdown entry, shows every option. Defaults to the filter label.', 'craftforms')}
                            />
                            <Button
                                isDestructive
                                size="small"
                                onClick={() => update({ facets: facets.filter((_, i) => i !== index) })}
                            >
                                {__('Remove filter', 'craftforms')}
                            </Button>
                        </div>
                    ))}
                    <Button
                        variant="secondary"
                        onClick={() => update({ facets: [...facets, { key: '', label: '', allLabel: '' }] })}
                    >
                        {__('Add filter', 'craftforms')}
                    </Button>

                    <div style={{ marginTop: '16px' }}>
                        <NumberControl
                            label={__('Max list height (px)', 'craftforms')}
                            value={getChoiceFilterMaxHeight(cfg)}
                            min={0}
                            onChange={(v) => update({ maxHeight: parseInt(v, 10) || 0 })}
                            help={sprintf(
                                /* translators: %d: default list height in pixels */
                                __('Scroll the options inside a box of this height (default %d). 0 = no limit.', 'craftforms'),
                                CHOICE_FILTER_DEFAULT_MAX_HEIGHT
                            )}
                        />
                    </div>
                    <TextControl
                        label={__('No matches text', 'craftforms')}
                        value={cfg.emptyText || ''}
                        placeholder={__('No matching options.', 'craftforms')}
                        onChange={(emptyText) => update({ emptyText })}
                    />
                </>
            )}
        </PanelBody>
    );
};

export default ChoiceFilterPanel;
