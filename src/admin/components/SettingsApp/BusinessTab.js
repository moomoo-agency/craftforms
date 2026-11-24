import { useState } from '@wordpress/element';

const { __ } = wp.i18n;

/**
 * Settings → Business: the answers the setup wizard asks for, editable afterwards.
 * They decide which starters are recommended.
 */
function BusinessTab() {
    const business = window.craftformsAdmin?.business ?? {};
    const [profile, setProfile] = useState(business.profile ?? {});
    const [saving, setSaving]   = useState(false);
    const [saved, setSaved]     = useState(false);
    const [error, setError]     = useState('');

    const apiUrl = window.craftformsAdmin?.apiUrl ?? '';
    const nonce  = window.craftformsAdmin?.nonce  ?? '';

    const fields = [
        { key: 'goal', id: 'cf-business-goal', label: __('What are your forms for?', 'craftforms'), options: business.goals },
        { key: 'industry', id: 'cf-business-industry', label: __('What kind of business is this?', 'craftforms'), options: business.industries },
        { key: 'delivery', id: 'cf-business-delivery', label: __('Where do your forms run?', 'craftforms'), options: business.deliveries },
    ];

    const save = async () => {
        setSaving(true);
        setSaved(false);
        setError('');
        try {
            const res = await fetch(`${apiUrl}business-profile`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce },
                body: JSON.stringify({ goal: profile.goal, industry: profile.industry, delivery: profile.delivery }),
            });
            if (!res.ok) throw new Error();
            setSaved(true);
            setTimeout(() => setSaved(false), 3000);
        } catch (e) {
            setError(__('Save failed.', 'craftforms'));
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="craftforms-settings-section">
            <h2 className="craftforms-settings-section__title">{__('Business Info', 'craftforms')}</h2>
            <div className="craftforms-settings-section__body">
                {fields.map(({ key, id, label, options }) => (
                    <div className="craftforms-form-field" key={key}>
                        <label htmlFor={id}>{label}</label>
                        <select
                            id={id}
                            className="craftforms-settings__select"
                            value={profile[key] ?? ''}
                            onChange={(event) => setProfile({ ...profile, [key]: event.target.value })}
                        >
                            <option value="">{__('Not set', 'craftforms')}</option>
                            {Object.entries(options ?? {}).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
                        </select>
                    </div>
                ))}
                <span className="field-hint">{__('Optional. Your answers decide which starters CraftForms recommends, and whether setup offers a page or an embed.', 'craftforms')}</span>
            </div>
            <div className="craftforms-settings__footer">
                {error && <span className="craftforms-settings__error">{error}</span>}
                {saved && <span className="craftforms-settings__saved-notice">{__('Saved', 'craftforms')}</span>}
                <button type="button" className="craftforms-admin-btn craftforms-admin-btn--primary" onClick={save} disabled={saving}>
                    {saving ? __('Saving…', 'craftforms') : __('Save', 'craftforms')}
                </button>
            </div>
        </div>
    );
}

export default BusinessTab;
