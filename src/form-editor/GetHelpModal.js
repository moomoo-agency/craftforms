import { Modal, Button } from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import { useState, useEffect, createInterpolateElement } from '@wordpress/element';
import CfModalFooter, { useDiscardGuard } from '../shared/modal-footer';

const SUBMIT_URL = 'https://dgxhdyxu.forms.craftforms.app/wp-json/craftforms/v1/submit/support-request';
const FAIR_USE_URL = 'https://kb.craftformswp.com/documentation/free-initial-setup';

// Turns the <a>…</a> span of a translated string into a link to the free-setup terms.
export const withFairUseLink = (text) => createInterpolateElement(text, {
    a: <a href={FAIR_USE_URL} target="_blank" rel="noopener noreferrer" />,
});

function GetHelpModal({ isOpen, onClose, offer = 'paid' }) {
    const isFree = offer === 'free';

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
            newErrors.message = __('Please describe what you need help with', 'craftforms');
        }
        setErrors(newErrors);
        return Object.keys(newErrors).length === 0;
    };

    const handleSubmit = async () => {
        if (!validateForm()) return;
        setSubmitting(true);
        setErrors({});
        try {
            const response = await fetch(SUBMIT_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-CF-Origin': 'cf-plugin' },
                body: JSON.stringify({
                    name: formData.name.trim(),
                    email: formData.email.trim(),
                    // Tag the request so the support inbox can tell a free PRO setup
                    // from a paid one-off. Untranslated on purpose — it's for us.
                    message: `${formData.message.trim()}\n\n— Plan: ${isFree ? 'PRO (free setup)' : 'Free (paid setup)'} · Site: ${window.location.origin}`,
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
            setErrors(prev => { const next = { ...prev }; delete next[field]; return next; });
        }
    };

    const guard = useDiscardGuard({
        isDirty: !!isOpen && !submitted && Object.values(formData).some(v => v.trim() !== ''),
        onClose,
    });

    if (!isOpen) return null;

    return (
        <Modal
            title={isFree ? __('Request free setup', 'craftforms') : __('Get Expert Help', 'craftforms')}
            onRequestClose={guard.requestClose}
            className="craftforms-get-help-modal"
            size="medium"
        >
            {submitted ? (
                <div className="cf-get-help-success">
                    <div className="cf-get-help-success__icon">✓</div>
                    <h3 className="cf-get-help-success__title">
                        {__('Request received!', 'craftforms')}
                    </h3>
                    <p className="cf-get-help-success__text">
                        {isFree
                            ? withFairUseLink(__('We’ll review your request and reply by email. Setup is free with your PRO license, under <a>fair use</a>.', 'craftforms'))
                            : __("We'll review your request and get back to you shortly with a quote. Most setups start from €35.", 'craftforms')}
                    </p>
                    <Button variant="primary" onClick={onClose}>
                        {__('Close', 'craftforms')}
                    </Button>
                </div>
            ) : (
                <div className="cf-get-help-form">
                    <p className="cf-get-help-form__intro">
                        {isFree
                            ? withFairUseLink(__('Tell us about your form and we’ll set it up for you, including price calculations and conditional logic. Free with your PRO license, under <a>fair use</a>.', 'craftforms'))
                            : __('Tell us about your form — we\'ll set it up for you, including complex price calculations and conditional logic. Starting from €35.', 'craftforms')}
                    </p>
                    {isFree && (
                        <p className="cf-get-help-form__note">
                            {withFairUseLink(__('<a>Fair use</a>: reasonable setup requests for forms on your licensed sites. For large or ongoing projects, we may suggest a paid quote instead.', 'craftforms'))}
                        </p>
                    )}

                    <div className="cf-get-help-field">
                        <label htmlFor="cf-help-name">
                            {__('Your name', 'craftforms')} <span className="cf-get-help-required">*</span>
                        </label>
                        <input
                            id="cf-help-name"
                            type="text"
                            value={formData.name}
                            onChange={(e) => handleFieldChange('name', e.target.value)}
                            className={`cf-get-help-input${errors.name ? ' is-error' : ''}`}
                            placeholder={__('John Smith', 'craftforms')}
                            disabled={submitting}
                        />
                        {errors.name && <span className="cf-get-help-error">{errors.name}</span>}
                    </div>

                    <div className="cf-get-help-field">
                        <label htmlFor="cf-help-email">
                            {__('Email address', 'craftforms')} <span className="cf-get-help-required">*</span>
                        </label>
                        <input
                            id="cf-help-email"
                            type="email"
                            value={formData.email}
                            onChange={(e) => handleFieldChange('email', e.target.value)}
                            className={`cf-get-help-input${errors.email ? ' is-error' : ''}`}
                            placeholder="you@example.com"
                            disabled={submitting}
                        />
                        {errors.email && <span className="cf-get-help-error">{errors.email}</span>}
                    </div>

                    <div className="cf-get-help-field">
                        <label htmlFor="cf-help-description">
                            {__('Form description', 'craftforms')} <span className="cf-get-help-required">*</span>
                        </label>
                        <textarea
                            id="cf-help-description"
                            value={formData.message}
                            onChange={(e) => handleFieldChange('message', e.target.value)}
                            className={`cf-get-help-textarea${errors.message ? ' is-error' : ''}`}
                            placeholder={__('Describe what your form should do, what fields you need, any price calculations or conditions…', 'craftforms')}
                            rows={5}
                            disabled={submitting}
                        />
                        {errors.message && <span className="cf-get-help-error">{errors.message}</span>}
                    </div>

                    {errors.submit && (
                        <div className="cf-get-help-alert">
                            {errors.submit}
                        </div>
                    )}

                    <CfModalFooter
                        guard={guard}
                        onCancel={guard.requestClose}
                        cancelDisabled={submitting}
                        onConfirm={handleSubmit}
                        isBusy={submitting}
                        confirmLabel={submitting ? __('Sending…', 'craftforms') : __('Send Request', 'craftforms')}
                    />
                </div>
            )}
        </Modal>
    );
}

export default GetHelpModal;
