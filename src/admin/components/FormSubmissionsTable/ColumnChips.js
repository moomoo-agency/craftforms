import { useState } from '@wordpress/element';

const { __, _n, sprintf } = wp.i18n;

// Chips shown before "+N more": enough for a typical contact form in full.
const COLLAPSED_COUNT = 12;
// From this many fields on, the expanded list gets a filter box.
const FILTER_FROM = 20;

/**
 * Toggle chips for the per-form columns: one per form field (form order),
 * then the meta columns. A pressed chip is a visible column. `needsField`:
 * no field is shown, so rows only say when they came in.
 */
export default function ColumnChips({ fields, metaColumns, visible, onToggle, needsField = false }) {
    const [expanded, setExpanded] = useState(false);
    const [query, setQuery] = useState('');

    const chips = [
        ...fields.map((f) => ({ key: f.name, label: f.label, title: f.label !== f.name ? f.name : undefined })),
        ...Object.keys(metaColumns).map((key) => ({ key, label: metaColumns[key].label, meta: true })),
    ];

    if (chips.length === 0) {
        return null;
    }

    const q = query.trim().toLowerCase();
    let shown = chips;
    if (expanded && q) {
        shown = chips.filter((c) => c.label.toLowerCase().includes(q) || c.key.toLowerCase().includes(q));
    } else if (!expanded && chips.length > COLLAPSED_COUNT) {
        // Collapsed: the first chips, plus any pressed ones further down so a
        // visible column can always be switched off.
        shown = chips.filter((c, i) => i < COLLAPSED_COUNT || visible.includes(c.key));
    }
    const hiddenCount = chips.length - shown.length;

    return (
        <div className="craftforms-submissions-columns" role="group" aria-label={__('Columns', 'craftforms')}>
            <span className="craftforms-submissions-columns__label">{__('Columns', 'craftforms')}</span>
            {expanded && chips.length >= FILTER_FROM && (
                <input
                    type="search"
                    className="craftforms-admin-input craftforms-submissions-columns__filter"
                    placeholder={__('Find a field…', 'craftforms')}
                    aria-label={__('Find a field', 'craftforms')}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                />
            )}
            {shown.map((chip) => (
                <button
                    key={chip.key}
                    type="button"
                    className={`craftforms-column-chip${chip.meta ? ' craftforms-column-chip--meta' : ''}`}
                    aria-pressed={visible.includes(chip.key)}
                    title={chip.title}
                    onClick={() => onToggle(chip.key)}
                >
                    {chip.label}
                </button>
            ))}
            {!expanded && hiddenCount > 0 && (
                <button
                    type="button"
                    className="craftforms-admin-table__link craftforms-submissions-columns__more"
                    onClick={() => setExpanded(true)}
                    aria-label={sprintf(_n('Show %d more field', 'Show %d more fields', hiddenCount, 'craftforms'), hiddenCount)}
                >
                    {sprintf(_n('+%d more', '+%d more', hiddenCount, 'craftforms'), hiddenCount)}
                </button>
            )}
            {needsField && (
                <span className="craftforms-submissions-columns__hint">
                    {__('Pick a field to see who sent each submission.', 'craftforms')}
                </span>
            )}
            {expanded && chips.length > COLLAPSED_COUNT && (
                <button
                    type="button"
                    className="craftforms-admin-table__link craftforms-submissions-columns__more"
                    onClick={() => { setExpanded(false); setQuery(''); }}
                >
                    {__('Show fewer', 'craftforms')}
                </button>
            )}
        </div>
    );
}
