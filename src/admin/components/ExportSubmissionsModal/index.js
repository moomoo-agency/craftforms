import { useState, useEffect } from '@wordpress/element';
import Modal from '../Modal';
import { submissionsAPI } from '../../services/api';
import { parseEnvelope, unlockedKey, openEnvelope, answersMatch, exportFields, buildCsv } from '../../helpers/submissionCrypto';

// lang
const { __, _n, sprintf } = wp.i18n;

// Literal labels (not derived) so the strings are extractable for translation.
const STATUS_OPTIONS = [
    { key: 'unread', label: __('Unread', 'craftforms') },
    { key: 'read', label: __('Read', 'craftforms') },
    { key: 'abandoned', label: __('Abandoned', 'craftforms') },
];

const EMAIL_COLUMN = 4; // In the export's own columns (export_items()).

const legacyLabels = () => ({
    name: __('Name', 'craftforms'),
    message: __('Message', 'craftforms'),
    subject: __('Subject', 'craftforms'),
});

const consentText = (consent) => `: "${consent.text_plain}" (${sprintf(
    /* translators: 1: short wording version id, 2: language code, e.g. en_GB */
    __('wording version %1$s, %2$s', 'craftforms'),
    consent.version || '',
    consent.locale || ''
)})`;

/**
 * The CSV with the answers of the encrypted inbox: the server sends them encrypted,
 * this browser opens them and writes the file. The server doesn't search them, so with
 * a search they come in a request of their own.
 * @returns {Promise<{blob: Blob, filename: string, failed: number}>}
 */
async function exportWithSealed(params) {
    const main = await submissionsAPI.exportSubmissions({ ...params, format: 'json' });
    // "#123" is a search by ID, which the server does for encrypted ones too.
    const byText = params.search && !/^#\d+$/.test(params.search);
    const extra = byText ? await submissionsAPI.exportSubmissions({ ...params, search: '', sealed: 'only', format: 'json' }) : null;

    let failed = 0;
    const openRows = async (rows, search) => {
        const out = [];
        for (const row of rows) {
            if (!row.sealed) { out.push(row); continue; }
            try {
                const data = await openEnvelope(row.sealed, await unlockedKey(parseEnvelope(row.sealed)?.kid));
                if (search && !answersMatch(data, search)) continue;
                const { fields, email } = exportFields(data, legacyLabels(), consentText);
                const meta = [...row.meta];
                meta[EMAIL_COLUMN] = email;
                out.push({ meta, fields });
            } catch (e) {
                // Another key: the row stays, without answers. A search can't tell, so it's left out.
                failed++;
                if (!search) out.push(row);
            }
        }
        return out;
    };

    const rows = [
        ...(extra ? await openRows(extra.rows, params.search) : []),
        ...await openRows(main.rows, ''),
    ];
    return {
        blob: new Blob([buildCsv(main.headers, rows)], { type: 'text/csv;charset=utf-8' }),
        filename: main.filename,
        failed,
    };
}

/**
 * `filters` is what the Submissions table shows ({ formId, formTitle, status,
 * search }): the export starts from the same form, search and status, so the
 * file holds the rows on screen (every page of them).
 */
export default function ExportSubmissionsModal({ onClose, filters = {} }) {
    const { formId = 0, formTitle = '', status = 'any', search = '', fieldFilters = [], sort = '', order = 'desc' } = filters;
    const [mode, setMode] = useState('all'); // 'all' | 'range'
    const [dateFrom, setDateFrom] = useState('');
    const [dateTo, setDateTo] = useState('');
    // The table's status filter; "All statuses" there includes abandoned drafts.
    const [statuses, setStatuses] = useState(() => (status === 'any' ? ['unread', 'read', 'abandoned'] : [status]));
    const [exporting, setExporting] = useState(false);
    const [error, setError] = useState('');
    // Encrypted submissions among these: { count, unlocked }.
    const [sealed, setSealed] = useState({ count: 0, unlocked: false });

    useEffect(() => {
        // Filters by answer leave encrypted submissions out.
        if (fieldFilters.length) return;
        submissionsAPI.getSubmissions({ per_page: 1, status, formId, view: 'list', sealed: 'only' })
            .then(async ({ data, total }) => {
                const env = parseEnvelope(data?.[0]?.sealed);
                if (env) setSealed({ count: total, unlocked: !!(await unlockedKey(env.kid)) });
            })
            .catch(() => {}); // The export works without the hint.
    }, []);

    const rangeInvalid = mode === 'range' && dateFrom && dateTo && dateFrom > dateTo;

    const toggleStatus = (key) => {
        setStatuses(prev =>
            prev.includes(key) ? prev.filter(s => s !== key) : [...prev, key]
        );
    };

    const handleExport = async () => {
        if (rangeInvalid) {
            setError(__('The "from" date must be before the "to" date.', 'craftforms'));
            return;
        }

        setExporting(true);
        setError('');

        try {
            // The table's field filters and sort come along: the file holds what's on screen.
            const shown = { statuses, formId, search, filters: fieldFilters, sort, order };
            const params = mode === 'range'
                ? { date_from: dateFrom || undefined, date_to: dateTo || undefined, ...shown }
                : shown;

            const { blob, filename, failed = 0 } = sealed.unlocked
                ? await exportWithSealed(params)
                : await submissionsAPI.exportSubmissions(params);

            // Trigger a browser download from the returned blob.
            const url = window.URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            window.URL.revokeObjectURL(url);

            if (failed > 0) {
                setError(sprintf(
                    /* translators: %d: number of submissions */
                    _n('The file is saved, but %d encrypted submission could not be opened: it was encrypted with another inbox key, or the inbox is locked again.', 'The file is saved, but %d encrypted submissions could not be opened: they were encrypted with another inbox key, or the inbox is locked again.', failed, 'craftforms'),
                    failed
                ));
                setExporting(false);
                return;
            }
            onClose();
        } catch (err) {
            console.error('Error exporting submissions:', err);
            setError(err.message || __('Failed to export submissions. Please try again.', 'craftforms'));
            setExporting(false);
        }
    };

    return (
        <Modal
            isOpen={true}
            onClose={onClose}
            title={__('Export submissions', 'craftforms')}
        >
            {(formId > 0 || search) && (
                <p className="craftforms-admin-field-hint craftforms-export__scope">
                    {[
                        formId > 0 ? sprintf(__('Form: %s', 'craftforms'), formTitle || `#${formId}`) : null,
                        search ? sprintf(__('Search: “%s”', 'craftforms'), search) : null,
                    ].filter(Boolean).join(' · ')}
                </p>
            )}
            <div className="craftforms-adminmodal-field">
                <label className="craftforms-admin-radio">
                    <input
                        type="radio"
                        name="craftforms-export-mode"
                        value="all"
                        checked={mode === 'all'}
                        onChange={() => setMode('all')}
                        disabled={exporting}
                    />
                    {/* Filtered by form or search, "all submissions" would overpromise. */}
                    <span>{formId > 0 || search ? __('Any date', 'craftforms') : __('Export all submissions', 'craftforms')}</span>
                </label>
                <label className="craftforms-admin-radio">
                    <input
                        type="radio"
                        name="craftforms-export-mode"
                        value="range"
                        checked={mode === 'range'}
                        onChange={() => setMode('range')}
                        disabled={exporting}
                    />
                    <span>{__('Export a specific date range', 'craftforms')}</span>
                </label>
            </div>

            {mode === 'range' && (
                <div className="craftforms-admin-export__dates">
                    <div className="craftforms-adminmodal-field">
                        <label className="craftforms-admin-label" htmlFor="craftforms-export-from">
                            {__('From date', 'craftforms')}
                        </label>
                        <input
                            id="craftforms-export-from"
                            type="date"
                            className="craftforms-admin-input"
                            value={dateFrom}
                            max={dateTo || undefined}
                            onChange={e => setDateFrom(e.target.value)}
                            disabled={exporting}
                        />
                    </div>
                    <div className="craftforms-adminmodal-field">
                        <label className="craftforms-admin-label" htmlFor="craftforms-export-to">
                            {__('To date', 'craftforms')}
                        </label>
                        <input
                            id="craftforms-export-to"
                            type="date"
                            className="craftforms-admin-input"
                            value={dateTo}
                            min={dateFrom || undefined}
                            onChange={e => setDateTo(e.target.value)}
                            disabled={exporting}
                        />
                    </div>
                </div>
            )}

            <div className="craftforms-adminmodal-field">
                <label className="craftforms-admin-label">
                    {__('Status', 'craftforms')}
                </label>
                <p className="craftforms-admin-field-hint">
                    {__('Ticked to match the list you came from. With none ticked, Unread and Read are exported; tick Abandoned to include partly filled drafts too.', 'craftforms')}
                </p>
                <div className="craftforms-orders-export__statuses">
                    {STATUS_OPTIONS.map(({ key, label }) => (
                        <label key={key} className="craftforms-admin-checkbox">
                            <input
                                type="checkbox"
                                value={key}
                                checked={statuses.includes(key)}
                                onChange={() => toggleStatus(key)}
                                disabled={exporting}
                            />
                            <span>{label}</span>
                        </label>
                    ))}
                </div>
            </div>

            {sealed.count > 0 && (
                <p className="craftforms-admin-field-hint">
                    {'🔒 '}
                    {sealed.unlocked
                        ? __('Encrypted submissions are opened in this browser and included. The file itself is not encrypted: keep it in a safe place.', 'craftforms')
                        : (search
                            ? __('Encrypted submissions are not searched while the inbox is locked. To include them, close this window and unlock the inbox above the list.', 'craftforms')
                            : __('The answers of encrypted submissions will be empty. To include them, close this window and unlock the inbox above the list.', 'craftforms'))}
                </p>
            )}

            {error && (
                <p className="craftforms-admin-error">{error}</p>
            )}

            <div className="craftforms-admin-modal__footer">
                <button
                    className="craftforms-admin-btn craftforms-admin-btn--secondary"
                    onClick={onClose}
                    disabled={exporting}
                >
                    {__('Cancel', 'craftforms')}
                </button>
                <button
                    className="craftforms-admin-btn craftforms-admin-btn--primary"
                    onClick={handleExport}
                    disabled={exporting || rangeInvalid}
                >
                    {exporting ? __('Exporting…', 'craftforms') : __('Export', 'craftforms')}
                </button>
            </div>
        </Modal>
    );
}
