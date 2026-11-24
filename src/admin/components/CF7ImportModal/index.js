import { useState, useEffect } from '@wordpress/element';
import Modal from '../Modal';

const { __ } = wp.i18n;

export default function CF7ImportModal({ onClose }) {
    const [forms, setForms] = useState([]);
    const [selectedId, setSelectedId] = useState('');
    const [loading, setLoading] = useState(true);
    const [importing, setImporting] = useState(false);
    const [error, setError] = useState('');

    const apiUrl = window.craftformsAdmin?.apiUrl || '';
    const nonce  = window.craftformsAdmin?.nonce  || '';

    useEffect(() => {
        fetch(apiUrl + 'cf7/forms', {
            headers: { 'X-WP-Nonce': nonce },
        })
            .then(res => res.json())
            .then(json => {
                if (json.success && Array.isArray(json.data)) {
                    setForms(json.data);
                    if (json.data.length > 0) {
                        setSelectedId(String(json.data[0].id));
                    }
                } else {
                    setError(__('Failed to load CF7 forms.', 'craftforms'));
                }
            })
            .catch(() => setError(__('Failed to load CF7 forms.', 'craftforms')))
            .finally(() => setLoading(false));
    }, []);

    const handleImport = () => {
        if (!selectedId) return;

        setImporting(true);
        setError('');

        fetch(apiUrl + 'cf7/import', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-WP-Nonce': nonce,
            },
            body: JSON.stringify({ cf7_id: parseInt(selectedId, 10) }),
        })
            .then(res => res.json())
            .then(json => {
                if (json.success && json.data?.edit_url) {
                    window.location.href = json.data.edit_url;
                } else {
                    setError(json.error?.message || __('Import failed.', 'craftforms'));
                    setImporting(false);
                }
            })
            .catch(() => {
                setError(__('Import failed.', 'craftforms'));
                setImporting(false);
            });
    };

    return (
        <Modal
            isOpen={true}
            onClose={onClose}
            title={__('Import from Contact Form 7', 'craftforms')}
        >
            {loading ? (
                <p>{__('Loading…', 'craftforms')}</p>
            ) : (
                <>
                    {forms.length === 0 ? (
                        <p>{__('No CF7 forms found.', 'craftforms')}</p>
                    ) : (
                        <div className="craftforms-adminmodal-field">
                            <label className="craftforms-admin-label">
                                {__('Select a CF7 form to import', 'craftforms')}
                            </label>
                            <select aria-label={__('Contact Form 7 form', 'craftforms')}
                                className="craftforms-admin-select"
                                value={selectedId}
                                onChange={e => setSelectedId(e.target.value)}
                                disabled={importing}
                            >
                                {forms.map(form => (
                                    <option key={form.id} value={String(form.id)}>
                                        {form.title}
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}

                    {error && (
                        <p className="craftforms-admin-error">{error}</p>
                    )}

                    <div className="craftforms-admin-modal__footer">
                        <button
                            className="craftforms-admin-btn craftforms-admin-btn--secondary"
                            onClick={onClose}
                            disabled={importing}
                        >
                            {__('Cancel', 'craftforms')}
                        </button>
                        <button
                            className="craftforms-admin-btn craftforms-admin-btn--primary"
                            onClick={handleImport}
                            disabled={!selectedId || importing || forms.length === 0}
                        >
                            {importing ? __('Importing…', 'craftforms') : __('Import', 'craftforms')}
                        </button>
                    </div>
                </>
            )}
        </Modal>
    );
}
