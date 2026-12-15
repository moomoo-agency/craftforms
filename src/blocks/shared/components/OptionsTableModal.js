import { useState, useMemo, useRef } from '@wordpress/element';
import { Modal, Button, TextareaControl, SelectControl, TextControl, Notice } from '@wordpress/components';
import { MediaUpload } from '@wordpress/block-editor';
import { chevronUp, chevronDown, trash } from '@wordpress/icons';
import { __, _n, sprintf } from '@wordpress/i18n';
import slugify from '../../../helpers/slugify';
import CfModalFooter, { useDiscardGuard, differs } from '../../../shared/modal-footer';
import { facetValueCounts, renameFacetValue, optionsToCsv, applyCsvToOptions } from '../utils/options-table-io';
import { trimOptionValue } from '../utils/option-value';

// How many changed cells the import preview lists before summarising the rest.
const PREVIEW_LIMIT = 50;

/**
 * Turn pasted lines into options. Each line is a label, optionally followed
 * by a price after a tab (spreadsheet paste) or a "|": "Large | 60".
 */
function parsePastedLines(text, usedValues) {
    const used = new Set(usedValues);
    const uniqueValue = (base) => {
        let value = base, n = 2;
        while (used.has(value)) value = `${base}-${n++}`;
        used.add(value);
        return value;
    };
    return text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
            const [rawLabel, rawPrice] = line.split(/\t|\s*\|\s*/);
            const label = (rawLabel || '').trim();
            const option = { label, value: uniqueValue(slugify(label) || 'option') };
            const price = rawPrice !== undefined ? parseFloat(String(rawPrice).replace(',', '.')) : NaN;
            if (!Number.isNaN(price)) option.price = price;
            return option;
        });
}

/**
 * OptionsTableModal — the whole options list as an editable table, for bulk
 * work (many options, pasting from a spreadsheet). Edits stay in a draft until
 * Save; columns that don't apply to the current option style are left out.
 * Each Filter & Search facet gets a column of its own. Every other key an
 * option carries (colour, annotation, checked…) passes through untouched.
 *
 * Bulk tools on top: rename one filter value everywhere, and a CSV round trip
 * (export, edit in a spreadsheet, import) that matches rows by Value, changes
 * only the columns the file has, adds rows with a new Value as new options,
 * previews before applying, and never removes options or touches images.
 */
const OptionsTableModal = ({ options, withChecked, optionStyle, facets = [], onClose, onSave, withGroups = false }) => {
    const [draft, setDraft] = useState(() => options.map((o) => ({ ...o })));
    const [pasteOpen, setPasteOpen] = useState(false);
    const [pasteText, setPasteText] = useState('');
    // 'rename' | 'import' | null — the bulk tool panel open above the table.
    const [tool, setTool] = useState(null);
    const [renameFacet, setRenameFacet] = useState(facets[0]?.key || '');
    const [renameFrom, setRenameFrom] = useState('');
    const [renameTo, setRenameTo] = useState('');
    const [csvImport, setCsvImport] = useState(null); // { name, text }
    const fileInputRef = useRef(null);

    const isDirty = useMemo(() => differs(draft, options), [draft, options]);
    const guard = useDiscardGuard({ isDirty, onClose });

    const showImage = optionStyle === 'image' || optionStyle === 'card';
    const showDescription = optionStyle === 'card';
    const csvConfig = { facets, showImage, showDescription, showGroup: withGroups, withChecked };

    const renameValues = useMemo(() => (renameFacet ? facetValueCounts(draft, renameFacet) : []), [draft, renameFacet]);
    const renameCount = renameValues.find((v) => v.value === renameFrom)?.count || 0;
    const canRename = renameCount > 0 && renameTo.trim() !== '' && renameTo.trim() !== renameFrom;
    const openRename = () => {
        setTool('rename');
        setRenameFrom('');
        setRenameTo('');
    };
    const applyRename = () => {
        if (!canRename) return;
        setDraft((rows) => renameFacetValue(rows, renameFacet, renameFrom, renameTo));
        setRenameFrom(renameTo.trim());
        setRenameTo('');
    };

    const exportCsv = () => {
        // The BOM makes Excel read the file as UTF-8 (å, ä, ö intact).
        const blob = new Blob(['\uFEFF' + optionsToCsv(draft, csvConfig)], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'options.csv';
        a.click();
        URL.revokeObjectURL(url);
    };
    const readCsv = (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            setCsvImport({ name: file.name, text: String(reader.result || '') });
            setTool('import');
        };
        reader.readAsText(file);
    };
    const csvPreview = useMemo(
        () => (csvImport ? applyCsvToOptions(csvImport.text, draft, csvConfig) : null),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [csvImport, draft, facets, showImage, showDescription, withGroups]
    );
    const closeTool = () => {
        setTool(null);
        setCsvImport(null);
    };
    const applyCsv = () => {
        if (csvPreview?.changes.length || csvPreview?.added.length) setDraft(csvPreview.options);
        closeTool();
    };

    const update = (index, patch) => setDraft((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
    const move = (index, dir) => setDraft((rows) => {
        const target = index + dir;
        if (target < 0 || target >= rows.length) return rows;
        const next = [...rows];
        [next[index], next[target]] = [next[target], next[index]];
        return next;
    });
    const remove = (index) => setDraft((rows) => rows.filter((_, i) => i !== index));
    const addRow = () => setDraft((rows) => [...rows, withChecked ? { label: '', value: '', checked: false } : { label: '', value: '' }]);

    const pasted = pasteText.trim() ? parsePastedLines(pasteText, draft.map((o) => o.value)) : [];
    const addPasted = () => {
        if (!pasted.length) return;
        setDraft((rows) => [...rows, ...(withChecked ? pasted.map((o) => ({ ...o, checked: false })) : pasted)]);
        setPasteText('');
        setPasteOpen(false);
    };

    const save = () => {
        if (!isDirty) {
            onClose();
            return;
        }
        // Fill any value left empty from its label, the same rule the sidebar applies.
        onSave(draft.map((o) => (o.label && !o.value ? { ...o, value: slugify(o.label) } : { ...o, value: trimOptionValue(o.value) })));
    };

    return (
        <Modal
            title={__('Edit options', 'craftforms')}
            onRequestClose={guard.requestClose}
            size="large"
            className="cf-opt-table-modal"
        >
            <p className="cf-opt-table-modal__intro">
                {__('Edit every option at once. Changes apply when you save.', 'craftforms')}
            </p>

            <div className="cf-opt-table__tools">
                {facets.length > 0 && (
                    <Button variant="secondary" size="small" onClick={openRename} isPressed={tool === 'rename'}>
                        {__('Rename a filter value…', 'craftforms')}
                    </Button>
                )}
                <Button variant="tertiary" size="small" onClick={exportCsv} disabled={!draft.length}>
                    {__('Export CSV', 'craftforms')}
                </Button>
                <Button variant="tertiary" size="small" onClick={() => fileInputRef.current?.click()} disabled={!draft.length}>
                    {__('Import CSV', 'craftforms')}
                </Button>
                <input ref={fileInputRef} type="file" accept=".csv,text/csv" hidden onChange={readCsv} />
            </div>

            {tool === 'rename' && (
                <div className="cf-opt-table__panel">
                    {facets.length > 1 && (
                        <SelectControl
                            label={__('Filter', 'craftforms')}
                            value={renameFacet}
                            options={facets.map((f) => ({ value: f.key, label: f.label || f.key }))}
                            onChange={(key) => { setRenameFacet(key); setRenameFrom(''); }}
                            __nextHasNoMarginBottom
                        />
                    )}
                    {renameValues.length === 0 ? (
                        <p className="cf-opt-table__panel-note">{__('No option has a value for this filter yet.', 'craftforms')}</p>
                    ) : (
                        <>
                            <SelectControl
                                label={__('Value to rename', 'craftforms')}
                                value={renameFrom}
                                options={[
                                    { value: '', label: __('Choose a value…', 'craftforms') },
                                    ...renameValues.map(({ value, count }) => ({
                                        value,
                                        /* translators: 1: filter value, 2: number of options that have it. */
                                        label: sprintf(_n('%1$s (%2$d option)', '%1$s (%2$d options)', count, 'craftforms'), value, count),
                                    })),
                                ]}
                                onChange={setRenameFrom}
                                __nextHasNoMarginBottom
                            />
                            <TextControl
                                label={__('New name', 'craftforms')}
                                value={renameTo}
                                onChange={setRenameTo}
                                help={__('Every option with this value gets the new name. Images, prices and other values stay as they are.', 'craftforms')}
                                __nextHasNoMarginBottom
                            />
                        </>
                    )}
                    <div className="cf-opt-table__paste-actions">
                        <Button variant="secondary" onClick={applyRename} disabled={!canRename}>
                            {canRename
                                /* translators: %d: number of options that will be renamed. */
                                ? sprintf(_n('Rename in %d option', 'Rename in %d options', renameCount, 'craftforms'), renameCount)
                                : __('Rename', 'craftforms')}
                        </Button>
                        <Button variant="tertiary" onClick={closeTool}>{__('Done', 'craftforms')}</Button>
                    </div>
                </div>
            )}

            {tool === 'import' && csvPreview && (
                <div className="cf-opt-table__panel">
                    {/* translators: %s: CSV file name. */}
                    <strong>{sprintf(__('Import from %s', 'craftforms'), csvImport.name)}</strong>
                    {csvPreview.error === 'missing_value_column' ? (
                        <Notice status="error" isDismissible={false}>
                            {__('The file needs a “Value” column: it is how each row is matched to an option. Export the table first and edit that file.', 'craftforms')}
                        </Notice>
                    ) : (
                        <>
                            <p className="cf-opt-table__panel-note">
                                {csvPreview.added.length > 0 && (
                                    <>
                                        <strong>
                                            {sprintf(
                                                /* translators: %d: number of options the import adds. */
                                                _n('%d new option will be added.', '%d new options will be added.', csvPreview.added.length, 'craftforms'),
                                                csvPreview.added.length
                                            )}
                                        </strong>
                                        {' '}
                                    </>
                                )}
                                {csvPreview.changes.length > 0 && (
                                    <>
                                        {sprintf(
                                            /* translators: 1: number of changed cells, 2: number of options affected. */
                                            _n('%1$d change in %2$d option.', '%1$d changes in %2$d options.', csvPreview.changes.length, 'craftforms'),
                                            csvPreview.changes.length,
                                            new Set(csvPreview.changes.map((c) => c.index)).size
                                        )}
                                        {' '}
                                    </>
                                )}
                                {!csvPreview.changes.length && !csvPreview.added.length && (
                                    <>{__('Nothing in the file differs from the table.', 'craftforms')}{' '}</>
                                )}
                                {__('Rows are matched by Value. A row with a new Value is added at the end. Only the columns in the file change; options are never removed, and images are not touched.', 'craftforms')}
                            </p>
                            {csvPreview.added.length > 0 && (
                                <p className="cf-opt-table__panel-note">
                                    {sprintf(
                                        /* translators: %s: list of option labels. */
                                        __('New: %s', 'craftforms'),
                                        csvPreview.added.slice(0, 10).map((o) => o.label).join(', ') + (csvPreview.added.length > 10 ? '…' : '')
                                    )}
                                </p>
                            )}
                            {csvPreview.changes.length > 0 && (
                                <div className="cf-opt-table__scroll cf-opt-table__preview">
                                    <table className="cf-opt-table">
                                        <thead>
                                            <tr>
                                                <th scope="col">{__('Option', 'craftforms')}</th>
                                                <th scope="col">{__('Column', 'craftforms')}</th>
                                                <th scope="col">{__('Before', 'craftforms')}</th>
                                                <th scope="col">{__('After', 'craftforms')}</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {csvPreview.changes.slice(0, PREVIEW_LIMIT).map((c, i) => (
                                                <tr key={i}>
                                                    <td>{c.row}</td>
                                                    <td>{c.column}</td>
                                                    <td className="cf-opt-table__before">{c.from || '—'}</td>
                                                    <td>{c.to || '—'}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                    {csvPreview.changes.length > PREVIEW_LIMIT && (
                                        <p className="cf-opt-table__panel-note">
                                            {/* translators: %d: number of further changes not listed. */}
                                            {sprintf(__('…and %d more.', 'craftforms'), csvPreview.changes.length - PREVIEW_LIMIT)}
                                        </p>
                                    )}
                                </div>
                            )}
                            {csvPreview.duplicates.length > 0 && (
                                <Notice status="warning" isDismissible={false}>
                                    {sprintf(
                                        /* translators: 1: number of rows, 2: list of values. */
                                        _n('%1$d row repeats a Value that is already used and will be skipped: %2$s', '%1$d rows repeat a Value that is already used and will be skipped: %2$s', csvPreview.duplicates.length, 'craftforms'),
                                        csvPreview.duplicates.length,
                                        csvPreview.duplicates.slice(0, 10).join(', ') + (csvPreview.duplicates.length > 10 ? '…' : '')
                                    )}
                                </Notice>
                            )}
                            {csvPreview.invalidPrices.length > 0 && (
                                <Notice status="warning" isDismissible={false}>
                                    {/* translators: %s: list of "option: price" pairs. */}
                                    {sprintf(__('These prices are not numbers and were left as they are: %s', 'craftforms'), csvPreview.invalidPrices.slice(0, 10).join('; '))}
                                </Notice>
                            )}
                            {csvPreview.ignoredColumns.length > 0 && (
                                <p className="cf-opt-table__panel-note">
                                    {/* translators: %s: list of column names. */}
                                    {sprintf(__('Columns not used: %s', 'craftforms'), csvPreview.ignoredColumns.join(', '))}
                                </p>
                            )}
                        </>
                    )}
                    <div className="cf-opt-table__paste-actions">
                        <Button variant="secondary" onClick={applyCsv} disabled={!csvPreview.changes.length && !csvPreview.added.length}>
                            {__('Apply changes', 'craftforms')}
                        </Button>
                        <Button variant="tertiary" onClick={closeTool}>{__('Cancel', 'craftforms')}</Button>
                    </div>
                </div>
            )}

            {draft.length === 0 ? (
                <p className="cf-opt-editor__empty">{__('No options yet. Add the first one below.', 'craftforms')}</p>
            ) : (
                <div className="cf-opt-table__scroll">
                    <table className="cf-opt-table">
                        <thead>
                            <tr>
                                <th scope="col" className="cf-opt-table__num"><span className="screen-reader-text">{__('Position', 'craftforms')}</span></th>
                                <th scope="col">{__('Label', 'craftforms')}</th>
                                <th scope="col">{__('Value', 'craftforms')}</th>
                                <th scope="col" className="cf-opt-table__price">{__('Price', 'craftforms')}</th>
                                {showImage && <th scope="col">{__('Image', 'craftforms')}</th>}
                                {showDescription && <th scope="col">{__('Description', 'craftforms')}</th>}
                                {withGroups && <th scope="col">{__('Group', 'craftforms')}</th>}
                                {facets.map((facet) => <th scope="col" key={facet.key}>{facet.label || facet.key}</th>)}
                                <th scope="col" className="cf-opt-table__row-actions"><span className="screen-reader-text">{__('Actions', 'craftforms')}</span></th>
                            </tr>
                        </thead>
                        <tbody>
                            {draft.map((row, index) => {
                                /* translators: %d: row number in the options table. */
                                const rowName = row.label || sprintf(__('row %d', 'craftforms'), index + 1);
                                return (
                                    <tr key={index}>
                                        <td className="cf-opt-table__num">{index + 1}</td>
                                        <td>
                                            <input
                                                type="text"
                                                className="cf-opt-table__input"
                                                value={row.label || ''}
                                                onChange={(e) => update(index, { label: e.target.value })}
                                                onBlur={() => { if (row.label && !row.value) update(index, { value: slugify(row.label) }); }}
                                                /* translators: %d: row number. */
                                                aria-label={sprintf(__('Label, row %d', 'craftforms'), index + 1)}
                                            />
                                        </td>
                                        <td>
                                            <input
                                                type="text"
                                                className="cf-opt-table__input"
                                                value={row.value || ''}
                                                onChange={(e) => update(index, { value: e.target.value })}
                                                /* translators: %d: row number. */
                                                aria-label={sprintf(__('Value, row %d', 'craftforms'), index + 1)}
                                            />
                                        </td>
                                        <td className="cf-opt-table__price">
                                            <input
                                                type="number"
                                                min="0"
                                                step="0.01"
                                                className="cf-opt-table__input"
                                                value={row.price ?? ''}
                                                onChange={(e) => update(index, { price: e.target.value !== '' ? parseFloat(e.target.value) : undefined })}
                                                /* translators: %d: row number. */
                                                aria-label={sprintf(__('Price, row %d', 'craftforms'), index + 1)}
                                            />
                                        </td>
                                        {showImage && (
                                            <td>
                                                <div className="cf-opt-table__image">
                                                    {row.image?.url && <img src={row.image.url} alt="" className="cf-opt-row__thumb" />}
                                                    <MediaUpload
                                                        onSelect={(media) => update(index, { image: { id: media.id, url: media.url, alt: media.alt || '' } })}
                                                        allowedTypes={['image']}
                                                        value={row.image?.id}
                                                        render={({ open }) => (
                                                            <Button variant="secondary" size="small" onClick={open}>
                                                                {row.image?.url ? __('Replace Image', 'craftforms') : __('Select Image', 'craftforms')}
                                                            </Button>
                                                        )}
                                                    />
                                                    {row.image?.url && (
                                                        <Button
                                                            size="small"
                                                            icon={trash}
                                                            isDestructive
                                                            /* translators: %s: option label or row number. */
                                                            label={sprintf(__('Remove image from %s', 'craftforms'), rowName)}
                                                            onClick={() => update(index, { image: {} })}
                                                        />
                                                    )}
                                                </div>
                                            </td>
                                        )}
                                        {showDescription && (
                                            <td>
                                                <input
                                                    type="text"
                                                    className="cf-opt-table__input"
                                                    value={row.description || ''}
                                                    onChange={(e) => update(index, { description: e.target.value })}
                                                    /* translators: %d: row number. */
                                                    aria-label={sprintf(__('Description, row %d', 'craftforms'), index + 1)}
                                                />
                                            </td>
                                        )}
                                        {withGroups && (
                                            <td>
                                                <input
                                                    type="text"
                                                    className="cf-opt-table__input"
                                                    value={row.group || ''}
                                                    onChange={(e) => update(index, { group: e.target.value })}
                                                    /* translators: %d: row number. */
                                                    aria-label={sprintf(__('Group, row %d', 'craftforms'), index + 1)}
                                                />
                                            </td>
                                        )}
                                        {facets.map((facet) => (
                                            <td key={facet.key}>
                                                <input
                                                    type="text"
                                                    className="cf-opt-table__input"
                                                    value={row.facets?.[facet.key] || ''}
                                                    onChange={(e) => update(index, { facets: { ...(row.facets || {}), [facet.key]: e.target.value } })}
                                                    title={__('Separate several values with commas.', 'craftforms')}
                                                    /* translators: 1: filter name, 2: row number. */
                                                    aria-label={sprintf(__('%1$s, row %2$d', 'craftforms'), facet.label || facet.key, index + 1)}
                                                />
                                            </td>
                                        ))}
                                        <td className="cf-opt-table__row-actions">
                                            <Button
                                                size="small"
                                                icon={chevronUp}
                                                disabled={index === 0}
                                                /* translators: %s: option label or row number. */
                                                label={sprintf(__('Move %s up', 'craftforms'), rowName)}
                                                onClick={() => move(index, -1)}
                                            />
                                            <Button
                                                size="small"
                                                icon={chevronDown}
                                                disabled={index === draft.length - 1}
                                                /* translators: %s: option label or row number. */
                                                label={sprintf(__('Move %s down', 'craftforms'), rowName)}
                                                onClick={() => move(index, 1)}
                                            />
                                            <Button
                                                size="small"
                                                icon={trash}
                                                isDestructive
                                                /* translators: %s: option label or row number. */
                                                label={sprintf(__('Delete %s', 'craftforms'), rowName)}
                                                onClick={() => remove(index)}
                                            />
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}

            {pasteOpen && (
                <div className="cf-opt-table__paste">
                    <TextareaControl
                        label={__('Add several options', 'craftforms')}
                        help={__('One option per line. Add a price after a tab or a “|”, e.g. “Large | 60”. Pasting columns from a spreadsheet works too.', 'craftforms')}
                        value={pasteText}
                        onChange={setPasteText}
                        rows={5}
                        __nextHasNoMarginBottom
                    />
                    <div className="cf-opt-table__paste-actions">
                        <Button variant="secondary" onClick={addPasted} disabled={!pasted.length}>
                            {pasted.length
                                /* translators: %d: number of options that will be added. */
                                ? sprintf(_n('Add %d option', 'Add %d options', pasted.length, 'craftforms'), pasted.length)
                                : __('Add options', 'craftforms')}
                        </Button>
                        <Button variant="tertiary" onClick={() => { setPasteOpen(false); setPasteText(''); }}>
                            {__('Cancel', 'craftforms')}
                        </Button>
                    </div>
                </div>
            )}

            <CfModalFooter
                guard={guard}
                onCancel={guard.requestClose}
                onConfirm={save}
                confirmLabel={__('Save options', 'craftforms')}
                start={(
                    <>
                        <Button variant="secondary" onClick={addRow}>{__('+ Add option', 'craftforms')}</Button>
                        {!pasteOpen && (
                            <Button variant="tertiary" onClick={() => setPasteOpen(true)}>{__('Add several…', 'craftforms')}</Button>
                        )}
                    </>
                )}
            />
        </Modal>
    );
};

export default OptionsTableModal;
