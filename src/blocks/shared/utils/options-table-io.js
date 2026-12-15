/**
 * Bulk helpers for the options table ("Edit as table"): CSV export/import and
 * renaming one Filter & Search value across every option.
 *
 * Pure functions over the plain `options` array, so they can be tested without
 * the editor. An option's facet values live in `option.facets[key]` as one
 * comma-separated string — the same shape the sidebar writes and
 * getOptionFacetValues() reads.
 */
import Papa from 'papaparse';

/** One option's values for a facet, trimmed, empty entries dropped. */
export const splitFacetValues = (raw) => String(raw ?? '').split(',').map((v) => v.trim()).filter(Boolean);

const joinFacetValues = (values) => [...new Set(values)].join(', ');

/**
 * Every distinct value of one facet, with how many options carry it, in the
 * order they first appear.
 *
 * @return {Array<{value: string, count: number}>}
 */
export const facetValueCounts = (options, key) => {
    const counts = new Map();
    options.forEach((o) => {
        new Set(splitFacetValues(o.facets?.[key])).forEach((v) => counts.set(v, (counts.get(v) || 0) + 1));
    });
    return [...counts].map(([value, count]) => ({ value, count }));
};

/**
 * Rename one facet value on every option that carries it. Other values of the
 * same option, and every other key, are left as they are. Renaming onto a
 * value the option already has merges the two.
 *
 * @return {Array} A new options array (unchanged rows keep their identity).
 */
export const renameFacetValue = (options, key, from, to) => {
    const target = String(to ?? '').trim();
    if (!target || from === target) {
        return options;
    }
    return options.map((o) => {
        const values = splitFacetValues(o.facets?.[key]);
        if (!values.includes(from)) {
            return o;
        }
        return { ...o, facets: { ...(o.facets || {}), [key]: joinFacetValues(values.map((v) => (v === from ? target : v))) } };
    });
};

/**
 * The CSV columns for the current table: Value is the row key; Image URL is
 * exported for reference only and never read back.
 *
 * @return {Array<{header: string, kind: string, facetKey?: string, readOnly?: boolean}>}
 */
export const csvColumns = ({ facets = [], showImage = false, showDescription = false, showGroup = false } = {}) => [
    { header: 'Value', kind: 'value' },
    { header: 'Label', kind: 'label' },
    { header: 'Price', kind: 'price' },
    ...(showImage ? [{ header: 'Image URL', kind: 'image', readOnly: true }] : []),
    ...(showDescription ? [{ header: 'Description', kind: 'description' }] : []),
    ...(showGroup ? [{ header: 'Group', kind: 'group' }] : []),
    ...facets.map((f) => ({ header: f.label || f.key, kind: 'facet', facetKey: f.key })),
];

const cellFor = (option, column) => {
    switch (column.kind) {
        case 'value': return option.value || '';
        case 'label': return option.label || '';
        case 'price': return option.price ?? '';
        case 'image': return option.image?.url || '';
        case 'description': return option.description || '';
        case 'group': return option.group || '';
        case 'facet': return joinFacetValues(splitFacetValues(option.facets?.[column.facetKey]));
        default: return '';
    }
};

/** The options as CSV text (comma-separated, header row first). */
export const optionsToCsv = (options, config) => {
    const columns = csvColumns(config);
    return Papa.unparse([columns.map((c) => c.header), ...options.map((o) => columns.map((c) => cellFor(o, c)))]);
};

const parsePrice = (raw) => {
    const text = String(raw ?? '').trim().replace(/\s/g, '').replace(',', '.');
    if (text === '') return undefined;
    const n = parseFloat(text);
    return Number.isNaN(n) ? null : n;
};

/**
 * Read a CSV back against the current options. Rows are matched by their Value
 * (the nth row with a value matches the nth option with it, so duplicates still
 * line up); only columns present in the file are changed. A row whose Value no
 * option has is added at the end as a new option (its Label defaults to the
 * Value); a Value that is already used, or repeated in the file, is skipped.
 * Nothing is removed. Image URL is ignored, so images are never touched.
 *
 * Pass `withChecked: true` in config to give new options `checked: false`.
 *
 * @return {{error?: string, options: Array, changes: Array<{index: number, row: string, column: string, from: string, to: string}>,
 *           added: Array, duplicates: string[], ignoredColumns: string[], invalidPrices: string[]}}
 */
export const applyCsvToOptions = (text, options, config) => {
    const empty = { options, changes: [], added: [], duplicates: [], ignoredColumns: [], invalidPrices: [] };
    const parsed = Papa.parse(String(text || '').replace(/^\uFEFF/, ''), { header: true, skipEmptyLines: 'greedy' });
    const headers = (parsed.meta?.fields || []).map((h) => String(h || '').trim());
    const norm = (s) => String(s || '').trim().toLowerCase();

    const known = csvColumns(config);
    const columnFor = (header) => known.find((c) => norm(c.header) === norm(header))
        || known.find((c) => c.kind === 'facet' && norm(c.facetKey) === norm(header));

    const used = [];
    const ignoredColumns = [];
    headers.forEach((header, i) => {
        const column = columnFor(header);
        if (!column || column.readOnly) {
            if (header && !(column && column.readOnly)) ignoredColumns.push(header);
            return;
        }
        used.push({ column, field: parsed.meta.fields[i] });
    });

    const valueColumn = used.find((u) => u.column.kind === 'value');
    if (!valueColumn) {
        return { ...empty, error: 'missing_value_column' };
    }

    // value -> queue of option indexes, consumed in order.
    const queues = new Map();
    options.forEach((o, index) => {
        const key = String(o.value ?? '').trim();
        if (!key) return;
        if (!queues.has(key)) queues.set(key, []);
        queues.get(key).push(index);
    });

    const next = options.map((o) => o);
    const changes = [];
    const added = [];
    const addedValues = new Set();
    const duplicates = [];
    const invalidPrices = [];

    // Apply one CSV record's columns to a row; onChange gets each changed cell.
    const applyRecord = (record, row, onChange) => {
        const rowName = row.label || row.value;
        used.forEach(({ column, field }) => {
            const raw = record[field];
            if (raw === undefined || column.kind === 'value') return;
            const before = cellFor(row, column);
            let patch = null;
            let after = '';

            if (column.kind === 'price') {
                const price = parsePrice(raw);
                if (price === null) {
                    invalidPrices.push(`${rowName}: ${raw}`);
                    return;
                }
                after = price ?? '';
                if (String(after) !== String(before)) patch = { price };
            } else if (column.kind === 'facet') {
                after = joinFacetValues(splitFacetValues(raw));
                if (after !== before) patch = { facets: { ...(row.facets || {}), [column.facetKey]: after } };
            } else {
                after = String(raw).trim();
                if (after !== String(before)) patch = { [column.kind]: after };
            }

            if (patch) {
                row = { ...row, ...patch };
                onChange?.({ row: rowName, column: column.header, from: String(before), to: String(after) });
            }
        });
        return row;
    };

    (parsed.data || []).forEach((record) => {
        const key = String(record[valueColumn.field] ?? '').trim();
        if (!key) return;
        const index = queues.get(key)?.shift();
        if (index !== undefined) {
            next[index] = applyRecord(record, next[index], (c) => changes.push({ index, ...c }));
            return;
        }
        // Already an option (all its matches used up) or already added: skip.
        if (queues.has(key) || addedValues.has(key)) {
            duplicates.push(key);
            return;
        }
        addedValues.add(key);
        const option = applyRecord(record, { label: '', value: key });
        if (!option.label) option.label = key;
        added.push(config?.withChecked ? { ...option, checked: false } : option);
    });

    const changed = changes.length || added.length;
    return { options: changed ? [...next, ...added] : options, changes, added, duplicates, ignoredColumns, invalidPrices };
};
