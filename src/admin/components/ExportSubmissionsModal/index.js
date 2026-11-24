import { useState } from '@wordpress/element';
import Modal from '../Modal';
import { submissionsAPI } from '../../services/api';

// lang
const { __, sprintf } = wp.i18n;

// Literal labels (not derived) so the strings are extractable for translation.
const STATUS_OPTIONS = [
    { key: 'unread', label: __('Unread', 'craftforms') },
    { key: 'read', label: __('Read', 'craftforms') },
    { key: 'abandoned', label: __('Abandoned', 'craftforms') },
];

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

            const { blob, filename } = await submissionsAPI.exportSubmissions(params);

            // Trigger a browser download from the returned blob.
            const url = window.URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            window.URL.revokeObjectURL(url);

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
