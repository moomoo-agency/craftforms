import { useState, useEffect } from '@wordpress/element';
import Modal from '../Modal';
import { integrationsAPI } from '../../services/api';

const { __, sprintf } = wp.i18n;

function SecretInput({ id, value, onChange, placeholder, disabled }) {
    const [visible, setVisible] = useState(false);
    return (
        <div className="password-field-wrapper">
            <input
                id={id}
                type={visible ? 'text' : 'password'}
                value={value}
                onChange={e => onChange(e.target.value)}
                placeholder={placeholder}
                autoComplete="off"
                disabled={disabled}
            />
            <button
                type="button"
                className="password-toggle"
                onClick={() => setVisible(v => !v)}
                title={visible ? __('Hide', 'craftforms') : __('Show', 'craftforms')}
                aria-label={visible ? __('Hide', 'craftforms') : __('Show', 'craftforms')}
                aria-pressed={visible}
                disabled={disabled}
            >
                <span className={`dashicons ${visible ? 'dashicons-hidden' : 'dashicons-visibility'}`} aria-hidden="true" />
            </button>
        </div>
    );
}

/**
 * Add/edit an integration connection. Credential fields come from the provider's
 * own schema (GET /integrations/providers), so a new provider needs no change here.
 * Saving also tests the credentials; the result is shown before the modal closes.
 */
function IntegrationConnectionModal({ isOpen, onClose, connection, provider, onSaved }) {
    const [name, setName] = useState('');
    const [values, setValues] = useState({});
    const [errors, setErrors] = useState({});
    const [saving, setSaving] = useState(false);
    const [testResult, setTestResult] = useState(null);
    // Set once a new connection is created, so a retry after a failed test updates it
    // instead of creating a duplicate.
    const [created, setCreated] = useState(null);
    const existing = connection || created;

    const fields = provider?.credentialSchema || [];

    useEffect(() => {
        if (!isOpen) return;
        setName(connection?.name || (provider ? provider.title : ''));
        const next = {};
        fields.forEach(f => {
            // Never pre-fill a masked secret as an editable value.
            next[f.key] = f.secret ? '' : (connection?.credentials?.[f.key] ?? '');
        });
        setValues(next);
        setErrors({});
        setTestResult(null);
        setCreated(null);
    }, [isOpen, connection, provider]); // eslint-disable-line react-hooks/exhaustive-deps

    const validate = () => {
        const next = {};
        if (!name.trim()) next.name = __('Name is required.', 'craftforms');
        fields.forEach(f => {
            if (!f.required || (f.secret && existing)) return;
            if (!String(values[f.key] ?? '').trim()) {
                /* translators: %s: credential field label, e.g. "API key" */
                next[f.key] = sprintf(__('%s is required.', 'craftforms'), f.label);
            }
        });
        setErrors(next);
        return Object.keys(next).length === 0;
    };

    const handleSave = async () => {
        if (!validate()) return;
        setSaving(true);
        setTestResult(null);
        try {
            const payload = { name, provider: provider.slug, credentials: values };
            const saved = existing
                ? await integrationsAPI.updateConnection(existing.id, payload)
                : await integrationsAPI.createConnection(payload);
            if (!existing) setCreated(saved);
            onSaved(saved);
            if (saved.lastTest && !saved.lastTest.ok) {
                // Keep the modal open so the problem is seen; the connection is saved.
                setTestResult(saved.lastTest);
            } else {
                onClose();
            }
        } catch (err) {
            setErrors({ submit: err.message || __('Could not save the connection.', 'craftforms') });
        } finally {
            setSaving(false);
        }
    };

    if (!provider) return null;

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            title={connection
                /* translators: %s: provider name, e.g. Mailchimp */
                ? sprintf(__('Edit %s connection', 'craftforms'), provider.title)
                : sprintf(__('Connect %s', 'craftforms'), provider.title)}
            size="medium"
        >
            <div className="craftforms-payment-connection-modal">
                <div className="craftforms-form-field">
                    <label htmlFor="cf-int-name">
                        {__('Name', 'craftforms')} <span className="required">*</span>
                    </label>
                    <input
                        id="cf-int-name"
                        type="text"
                        value={name}
                        onChange={e => setName(e.target.value)}
                        placeholder={__('e.g. Newsletter account', 'craftforms')}
                        className={errors.name ? 'error' : ''}
                        disabled={saving}
                    />
                    <span className="field-hint">{__('Shown in the form editor when you pick the account a submit action uses.', 'craftforms')}</span>
                    {errors.name && <span className="error-text">{errors.name}</span>}
                </div>

                {fields.map(f => {
                    const id = `cf-int-${f.key}`;
                    const showRequired = f.required && !(f.secret && existing);
                    return (
                        <div className="craftforms-form-field" key={f.key}>
                            <label htmlFor={id}>
                                {f.label} {showRequired && <span className="required">*</span>}
                            </label>
                            {f.secret ? (
                                <SecretInput
                                    id={id}
                                    value={values[f.key] ?? ''}
                                    onChange={v => setValues(prev => ({ ...prev, [f.key]: v }))}
                                    placeholder={existing
                                        ? sprintf(__('Leave blank to keep %s', 'craftforms'), existing.credentials?.[f.key] || __('the current value', 'craftforms'))
                                        : f.placeholder}
                                    disabled={saving}
                                />
                            ) : (
                                <input
                                    id={id}
                                    type="text"
                                    value={values[f.key] ?? ''}
                                    onChange={e => setValues(prev => ({ ...prev, [f.key]: e.target.value }))}
                                    placeholder={f.placeholder}
                                    disabled={saving}
                                />
                            )}
                            {f.help && <span className="field-hint">{f.help}</span>}
                            {errors[f.key] && <span className="error-text">{errors[f.key]}</span>}
                        </div>
                    );
                })}

                <p className="field-hint">
                    {__('Credentials are encrypted in your database and never shown again in full. Form editors can pick this connection but not see its key.', 'craftforms')}
                </p>

                {testResult && !testResult.ok && (
                    <div className="craftforms-alert craftforms-alert--error">
                        {sprintf(__('Saved, but the test failed: %s', 'craftforms'), testResult.message)}
                    </div>
                )}
                {errors.submit && <div className="craftforms-alert craftforms-alert--error">{errors.submit}</div>}

                <div className="craftforms-modal-footer">
                    <button onClick={onClose} className="craftforms-admin-btn craftforms-admin-btn--secondary" disabled={saving}>
                        {testResult ? __('Close', 'craftforms') : __('Cancel', 'craftforms')}
                    </button>
                    <button onClick={handleSave} className="craftforms-admin-btn craftforms-admin-btn--primary" disabled={saving}>
                        {saving ? __('Saving & testing…', 'craftforms') : __('Save & test', 'craftforms')}
                    </button>
                </div>
            </div>
        </Modal>
    );
}

export default IntegrationConnectionModal;
