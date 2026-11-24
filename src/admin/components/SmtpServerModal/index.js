import { useState, useEffect } from '@wordpress/element';
import Modal from '../Modal';
import { smtpServersAPI } from '../../services/api';

const { __ } = wp.i18n;

function SmtpServerModal({ isOpen, onClose, server, onSaveSuccess }) {
    const [formData, setFormData] = useState({
        name: '',
        description: '',
        host: '',
        port: 587,
        username: '',
        password: '',
    });
    const [showPassword, setShowPassword] = useState(false);
    const [errors, setErrors] = useState({});
    const [saving, setSaving] = useState(false);

    // Reset/populate form when server or modal state changes
    useEffect(() => {
        if (server) {
            // Editing existing server
            setFormData({
                name: server.name || '',
                description: server.description || '',
                host: server.host || '',
                port: server.port || 587,
                username: server.username || '',
                password: '', // Never populate password for security
            });
        } else {
            // Creating new server
            setFormData({
                name: '',
                description: '',
                host: '',
                port: 587,
                username: '',
                password: '',
            });
        }
        // Reset errors and password visibility when modal opens/closes or server changes
        setErrors({});
        setShowPassword(false);
    }, [server, isOpen]);

    const validateForm = () => {
        const newErrors = {};

        if (!formData.name.trim()) {
            newErrors.name = __('Name is required', 'craftforms');
        }

        if (!formData.host.trim()) {
            newErrors.host = __('Host is required', 'craftforms');
        }

        if (!formData.port || formData.port <= 0 || formData.port > 65535) {
            newErrors.port = __('Port must be between 1 and 65535', 'craftforms');
        }

        if (!formData.username.trim()) {
            newErrors.username = __('Username is required', 'craftforms');
        }

        // Password required only when creating (not editing)
        if (!server && !formData.password.trim()) {
            newErrors.password = __('Password is required', 'craftforms');
        }

        setErrors(newErrors);
        return Object.keys(newErrors).length === 0;
    };

    const handleSave = async () => {
        if (!validateForm()) {
            return;
        }

        setSaving(true);
        setErrors({});

        try {
            if (server) {
                // Update existing server
                await smtpServersAPI.updateServer(server.id, formData);
            } else {
                // Create new server
                await smtpServersAPI.createServer(formData);
            }

            // Success - notify parent
            onSaveSuccess();
        } catch (err) {
            console.error('Error saving SMTP server:', err);
            setErrors({ submit: err.message || __('An error occurred while saving the server.', 'craftforms') });
        } finally {
            setSaving(false);
        }
    };

    const handleFieldChange = (field, value) => {
        setFormData(prev => ({ ...prev, [field]: value }));
        // Clear error for this field when user types
        if (errors[field]) {
            setErrors(prev => {
                const newErrors = { ...prev };
                delete newErrors[field];
                return newErrors;
            });
        }
    };

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            title={server ? __('Modify SMTP Server', 'craftforms') : __('Create SMTP Server', 'craftforms')}
            size="medium"
        >
            <div className="craftforms-smtp-modal">
                {/* Name field */}
                <div className="craftforms-form-field">
                    <label htmlFor="smtp-name">
                        {__('Name', 'craftforms')} <span className="required">*</span>
                    </label>
                    <input
                        id="smtp-name"
                        type="text"
                        value={formData.name}
                        onChange={(e) => handleFieldChange('name', e.target.value)}
                        className={errors.name ? 'error' : ''}
                        disabled={saving}
                    />
                    {errors.name && <span className="error-text">{errors.name}</span>}
                </div>

                {/* Description field */}
                <div className="craftforms-form-field">
                    <label htmlFor="smtp-description">{__('Description', 'craftforms')}</label>
                    <textarea
                        id="smtp-description"
                        value={formData.description}
                        onChange={(e) => handleFieldChange('description', e.target.value)}
                        rows={3}
                        disabled={saving}
                    />
                </div>

                {/* Host field */}
                <div className="craftforms-form-field">
                    <label htmlFor="smtp-host">
                        {__('Host', 'craftforms')} <span className="required">*</span>
                    </label>
                    <input
                        id="smtp-host"
                        type="text"
                        value={formData.host}
                        onChange={(e) => handleFieldChange('host', e.target.value)}
                        className={errors.host ? 'error' : ''}
                        placeholder="smtp.example.com"
                        disabled={saving}
                    />
                    {errors.host && <span className="error-text">{errors.host}</span>}
                </div>

                {/* Port field */}
                <div className="craftforms-form-field">
                    <label htmlFor="smtp-port">
                        {__('Port', 'craftforms')} <span className="required">*</span>
                    </label>
                    <input
                        id="smtp-port"
                        type="number"
                        value={formData.port}
                        onChange={(e) => handleFieldChange('port', parseInt(e.target.value) || 0)}
                        className={errors.port ? 'error' : ''}
                        min="1"
                        max="65535"
                        disabled={saving}
                    />
                    {errors.port && <span className="error-text">{errors.port}</span>}
                    <small className="field-hint">{__('Common ports: 25, 465 (SSL), 587 (TLS). If 587 times out, try 2525: some hosts block the usual mail ports.', 'craftforms')}</small>
                </div>

                {/* Username field */}
                <div className="craftforms-form-field">
                    <label htmlFor="smtp-username">
                        {__('Username', 'craftforms')} <span className="required">*</span>
                    </label>
                    <input
                        id="smtp-username"
                        type="text"
                        value={formData.username}
                        onChange={(e) => handleFieldChange('username', e.target.value)}
                        className={errors.username ? 'error' : ''}
                        disabled={saving}
                    />
                    {errors.username && <span className="error-text">{errors.username}</span>}
                </div>

                {/* Password field with visibility toggle */}
                <div className="craftforms-form-field">
                    <label htmlFor="smtp-password">
                        {__('Password', 'craftforms')}
                        {!server && <> <span className="required">*</span></>}
                    </label>
                    <div className="password-field-wrapper">
                        <input
                            id="smtp-password"
                            type={showPassword ? 'text' : 'password'}
                            value={formData.password}
                            onChange={(e) => handleFieldChange('password', e.target.value)}
                            className={errors.password ? 'error' : ''}
                            placeholder={server ? __('Leave blank to keep current', 'craftforms') : ''}
                            disabled={saving}
                        />
                        <button
                            type="button"
                            className="password-toggle"
                            onClick={() => setShowPassword(!showPassword)}
                            title={showPassword ? __('Hide password', 'craftforms') : __('Show password', 'craftforms')}
                            aria-label={showPassword ? __('Hide password', 'craftforms') : __('Show password', 'craftforms')}
                            aria-pressed={showPassword}
                            disabled={saving}
                        >
                            <span className={`dashicons ${showPassword ? 'dashicons-hidden' : 'dashicons-visibility'}`} aria-hidden="true" />
                        </button>
                    </div>
                    {errors.password && <span className="error-text">{errors.password}</span>}
                    {server && (
                        <small className="field-hint">{__('Leave blank to keep the existing password', 'craftforms')}</small>
                    )}
                </div>

                {/* Submit error */}
                {errors.submit && (
                    <div className="craftforms-alert craftforms-alert--error">
                        {errors.submit}
                    </div>
                )}

                {/* Footer buttons */}
                <div className="craftforms-modal-footer">
                    <button
                        onClick={onClose}
                        className="craftforms-admin-btn craftforms-admin-btn--secondary"
                        disabled={saving}
                    >
                        {__('Cancel', 'craftforms')}
                    </button>
                    <button
                        onClick={handleSave}
                        className="craftforms-admin-btn craftforms-admin-btn--primary"
                        disabled={saving}
                    >
                        {saving ? __('Saving...', 'craftforms') : __('Save', 'craftforms')}
                    </button>
                </div>
            </div>
        </Modal>
    );
}

export default SmtpServerModal;
