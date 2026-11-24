import { useState, useEffect } from '@wordpress/element';
import Modal from '../Modal';
import { CheckCircleIcon } from '../Icons';

const { __ } = wp.i18n;

const SUBMIT_URL = 'https://dgxhdyxu.forms.craftforms.app/wp-json/craftforms/v1/submit/feature-request';

function FeatureRequestModal({ isOpen, onClose }) {
    const [formData, setFormData] = useState({ name: '', email: '', message: '' });
    const [errors, setErrors] = useState({});
    const [submitting, setSubmitting] = useState(false);
    const [submitted, setSubmitted] = useState(false);

    useEffect(() => {
        if (isOpen) {
            setFormData({ name: '', email: '', message: '' });
            setErrors({});
            setSubmitting(false);
            setSubmitted(false);
        }
    }, [isOpen]);

    const validateForm = () => {
        const newErrors = {};

        if (!formData.name.trim()) {
            newErrors.name = __('Name is required', 'craftforms');
        }

        if (!formData.email.trim()) {
            newErrors.email = __('Email is required', 'craftforms');
        } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim())) {
            newErrors.email = __('Please enter a valid email address', 'craftforms');
        }

        if (!formData.message.trim()) {
            newErrors.message = __('Message is required', 'craftforms');
        }

        setErrors(newErrors);
        return Object.keys(newErrors).length === 0;
    };

    const handleSubmit = async () => {
        if (!validateForm()) {
            return;
        }

        setSubmitting(true);
        setErrors({});

        try {
            const response = await fetch(SUBMIT_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-CF-Origin': 'cf-plugin' },
                body: JSON.stringify({
                    name: formData.name.trim(),
                    email: formData.email.trim(),
                    message: formData.message.trim(),
                }),
            });

            if (!response.ok) {
                throw new Error(__('Submission failed. Please try again.', 'craftforms'));
            }

            setSubmitted(true);
        } catch (err) {
            setErrors({ submit: err.message || __('An error occurred. Please try again.', 'craftforms') });
        } finally {
            setSubmitting(false);
        }
    };

    const handleFieldChange = (field, value) => {
        setFormData(prev => ({ ...prev, [field]: value }));
        if (errors[field]) {
            setErrors(prev => {
                const next = { ...prev };
                delete next[field];
                return next;
            });
        }
    };

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            title={__('Request a Feature', 'craftforms')}
            className="craftforms-admin-modal--small"
        >
            {submitted ? (
                <div className="craftforms-feature-request-success">
                    <CheckCircleIcon className="craftforms-feature-request-success__icon" />
                    <h3 className="craftforms-feature-request-success__title">
                        {__('Thank you!', 'craftforms')}
                    </h3>
                    <p className="craftforms-feature-request-success__text">
                        {__('Your feature request has been submitted. We appreciate your feedback and will take it into consideration.', 'craftforms')}
                    </p>
                    <button
                        className="craftforms-admin-btn craftforms-admin-btn--primary"
                        onClick={onClose}
                    >
                        {__('Close', 'craftforms')}
                    </button>
                </div>
            ) : (
                <div className="craftforms-feature-request-form">
                    <div className="craftforms-form-field">
                        <label htmlFor="feature-request-name">
                            {__('Name', 'craftforms')} <span className="required">*</span>
                        </label>
                        <input
                            id="feature-request-name"
                            type="text"
                            value={formData.name}
                            onChange={(e) => handleFieldChange('name', e.target.value)}
                            className={errors.name ? 'error' : ''}
                            placeholder={__('Your name', 'craftforms')}
                            disabled={submitting}
                        />
                        {errors.name && <span className="error-text">{errors.name}</span>}
                    </div>

                    <div className="craftforms-form-field">
                        <label htmlFor="feature-request-email">
                            {__('Email', 'craftforms')} <span className="required">*</span>
                        </label>
                        <input
                            id="feature-request-email"
                            type="email"
                            value={formData.email}
                            onChange={(e) => handleFieldChange('email', e.target.value)}
                            className={errors.email ? 'error' : ''}
                            placeholder={__('your@email.com', 'craftforms')}
                            disabled={submitting}
                        />
                        {errors.email && <span className="error-text">{errors.email}</span>}
                    </div>

                    <div className="craftforms-form-field">
                        <label htmlFor="feature-request-message">
                            {__('Feature description', 'craftforms')} <span className="required">*</span>
                        </label>
                        <textarea
                            id="feature-request-message"
                            value={formData.message}
                            onChange={(e) => handleFieldChange('message', e.target.value)}
                            className={errors.message ? 'error' : ''}
                            placeholder={__('Describe the feature you would like to see…', 'craftforms')}
                            rows={5}
                            disabled={submitting}
                        />
                        {errors.message && <span className="error-text">{errors.message}</span>}
                    </div>

                    {errors.submit && (
                        <div className="craftforms-alert craftforms-alert--error">
                            {errors.submit}
                        </div>
                    )}

                    <div className="craftforms-modal-footer">
                        <button
                            className="craftforms-admin-btn craftforms-admin-btn--secondary"
                            onClick={onClose}
                            disabled={submitting}
                        >
                            {__('Cancel', 'craftforms')}
                        </button>
                        <button
                            className="craftforms-admin-btn craftforms-admin-btn--primary"
                            onClick={handleSubmit}
                            disabled={submitting}
                        >
                            {submitting ? __('Sending…', 'craftforms') : __('Submit Request', 'craftforms')}
                        </button>
                    </div>
                </div>
            )}
        </Modal>
    );
}

export default FeatureRequestModal;
