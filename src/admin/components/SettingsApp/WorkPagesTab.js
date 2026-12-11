import { useState, useEffect } from '@wordpress/element';
import { hideLocked } from '../../../shared/locked-features';

const { __ } = wp.i18n;

const PURPOSE = () => ({
    enquiries: __('Everything sent through your forms, and what still needs an answer.', 'craftforms'),
    bookings: __('Rooms and stays: a calendar, guests and who arrives today.', 'craftforms'),
    rentals: __('Things you rent by the time or the day: what is out, and what is left.', 'craftforms'),
    schedule: __('Appointments, tours and classes: who is coming, and when.', 'craftforms'),
    orders: __('Orders taken by your forms: what to make, and what is done.', 'craftforms'),
    products: __('What you sell through your forms: prices, stock and status.', 'craftforms'),
    quotes: __('Quote requests: what still needs a price, and what customers answered.', 'craftforms'),
    members: __('Memberships: who is a member, and which pages are for members only.', 'craftforms'),
});

/**
 * Settings → Work pages: which daily pages this site uses. Switching one off hides
 * it and deletes nothing. Saving for the first time moves the record screens under
 * Records (Work\Menu).
 */
function WorkPagesTab() {
    const [state, setState]   = useState(null);
    const [saving, setSaving] = useState(false);
    const [saved, setSaved]   = useState(false);
    const [error, setError]   = useState('');

    const apiUrl = window.craftformsAdmin?.apiUrl ?? '';
    const nonce  = window.craftformsAdmin?.nonce  ?? '';
    const purpose = PURPOSE();

    useEffect(() => {
        fetch(`${apiUrl}work/pages`, { headers: { 'X-WP-Nonce': nonce } })
            .then((r) => r.json())
            .then((res) => setState(res.data ?? null))
            .catch(() => setError(__('Couldn’t load your work pages.', 'craftforms')));
    }, [apiUrl, nonce]);

    if (!state) {
        return error
            ? <div className="craftforms-settings__error">{error}</div>
            : <div className="craftforms-settings__loading">{__('Loading…', 'craftforms')}</div>;
    }

    const change = (id, patch) => setState({
        ...state,
        pages: state.pages.map((page) => (page.id === id ? { ...page, ...patch } : page)),
    });

    const save = async () => {
        setSaving(true);
        setSaved(false);
        setError('');
        try {
            const pages = Object.fromEntries(state.pages.map(({ id, on, custom }) => [id, { on, label: custom }]));
            const res = await fetch(`${apiUrl}work/pages`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce },
                body: JSON.stringify({ pages }),
            });
            if (!res.ok) throw new Error();
            // The menu is printed by the server: reload so a page switched on, off or
            // renamed shows in it straight away (owner, 2026-11-03).
            window.location.reload();
        } catch (e) {
            setError(__('Save failed.', 'craftforms'));
            setSaving(false); // on success the button stays busy until the page reloads
        }
    };

    return (
        <div className="craftforms-settings-section-list">
            <div className="craftforms-settings-section">
                <h2 className="craftforms-settings-section__title">{__('Work Pages', 'craftforms')}</h2>
                <div className="craftforms-settings-section__body">
                    <p className="craftforms-settings__intro">
                        {__('The pages your team uses every day, at the top of the menu. Switching one off hides it and deletes nothing.', 'craftforms')}
                    </p>
                    <ul className="craftforms-work-pages">
                        {state.pages.filter((page) => !hideLocked(page.locked)).map((page) => (
                            <li key={page.id} className={`craftforms-work-page${page.on ? ' craftforms-work-page--on' : ''}`}>
                                <label className="craftforms-work-page__switch">
                                    <input
                                        type="checkbox"
                                        checked={page.on}
                                        disabled={!page.available}
                                        onChange={(event) => change(page.id, { on: event.target.checked })}
                                    />
                                    <span className="craftforms-work-page__name">
                                        {page.default}
                                        {'pro' === page.tier && <span className="craftforms-work-page__pro">PRO</span>}
                                    </span>
                                </label>
                                <p className="craftforms-work-page__purpose">{purpose[page.id]}</p>
                                {page.needs && <p className="craftforms-work-page__needs">{page.needs}</p>}
                                {!page.available && !page.locked && <p className="craftforms-work-page__needs">{__('Coming in a CraftForms update.', 'craftforms')}</p>}
                                {page.locked && <p className="craftforms-work-page__needs"><a href={window.craftformsAdmin?.upgradeUrl}>{__('Part of CraftForms PRO', 'craftforms')}</a></p>}
                                {page.available && (
                                    <div className="craftforms-work-page__foot">
                                        <label>
                                            <span>{__('Menu name', 'craftforms')}</span>
                                            <input
                                                type="text"
                                                maxLength={40}
                                                value={page.custom}
                                                placeholder={page.default}
                                                onChange={(event) => change(page.id, { custom: event.target.value })}
                                            />
                                        </label>
                                        {page.on && state.chosen && <a className="craftforms-admin-btn craftforms-admin-btn--secondary" href={page.url}>{__('Open', 'craftforms')}</a>}
                                    </div>
                                )}
                            </li>
                        ))}
                    </ul>
                </div>
                <div className="craftforms-settings__footer">
                    {error && <span className="craftforms-settings__error">{error}</span>}
                    {saved && <span className="craftforms-settings__saved-notice">{__('Saved', 'craftforms')}</span>}
                    <button type="button" className="craftforms-admin-btn craftforms-admin-btn--primary" onClick={save} disabled={saving}>
                        {saving ? __('Saving…', 'craftforms') : __('Save', 'craftforms')}
                    </button>
                </div>
            </div>
        </div>
    );
}

export default WorkPagesTab;
