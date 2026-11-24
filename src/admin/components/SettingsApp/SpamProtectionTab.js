import { useState, useEffect } from '@wordpress/element';

const { __, _n, sprintf } = wp.i18n;

const REASON_LABELS = () => ({
    honeypot: __('Filled the hidden trap field', 'craftforms'),
    token: __('No valid form token', 'craftforms'),
    too_fast: __('Sent too fast', 'craftforms'),
    pow: __('Proof-of-work not solved', 'craftforms'),
    replay: __('Token used again', 'craftforms'),
    random_text: __('Random text', 'craftforms'),
    rate_limit: __('Too many submissions', 'craftforms'),
    turnstile: __('Turnstile failed', 'craftforms'),
});

/**
 * The checks every form has without setup (includes/class-spam-protection.php):
 * the proof-of-work switch, what was blocked this month, and whether visitors can
 * reach the REST API (includes/class-rest-fallback.php).
 */
function BuiltInChecks({ apiUrl, nonce }) {
    const [state, setState]   = useState(null);
    const [saving, setSaving] = useState(false);
    const [checking, setChecking] = useState(false);
    const [powNote, setPowNote] = useState('');
    const [loads, setLoads] = useState('');
    const [loadsNote, setLoadsNote] = useState('');

    useEffect(() => {
        fetch(`${apiUrl}settings/spam-protection`, { headers: { 'X-WP-Nonce': nonce } })
            .then(r => (r.ok ? r.json() : null))
            .then((res) => {
                setState(res?.data || null);
                setLoads(String(res?.data?.tokenLimit ?? ''));
            })
            .catch(() => setState(null));
    }, [apiUrl, nonce]);

    if (!state) return null;

    const togglePow = async (e) => {
        const pow = e.target.checked;
        setSaving(true);
        try {
            const res = await fetch(`${apiUrl}settings/spam-protection`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce },
                body: JSON.stringify({ pow }),
            });
            const json = await res.json().catch(() => null);
            if (res.ok && json?.data) {
                setState(json.data);
                const cleared = json.data.cachesCleared;
                // Switched on: what happens to pages cached before now.
                setPowNote(Array.isArray(cleared)
                    ? (cleared.length
                        ? sprintf(
                            /* translators: %s: cache plugin names, e.g. "WP Rocket" */
                            __('Proof-of-work is on. The page cache of %s was cleared. Pages a host or CDN cached earlier keep working without the check for 30 days.', 'craftforms'),
                            cleared.join(', ')
                        )
                        : __('Proof-of-work is on. If your host or CDN caches pages, clear that cache: pages cached earlier keep working without the check for 30 days, and after that their forms can’t be sent.', 'craftforms'))
                    : '');
            }
        } finally {
            setSaving(false);
        }
    };

    const [loadsMin, loadsMax] = state.tokenLimitRange || [10, 100000];
    const saveLoads = async () => {
        const n = parseInt(loads, 10);
        if (!Number.isFinite(n) || n < loadsMin || n > loadsMax) {
            setLoadsNote(sprintf(
                /* translators: 1: smallest number, 2: largest number */
                __('Enter a number from %1$d to %2$d.', 'craftforms'),
                loadsMin,
                loadsMax
            ));
            return;
        }
        setSaving(true);
        setLoadsNote('');
        try {
            const res = await fetch(`${apiUrl}settings/spam-protection`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce },
                body: JSON.stringify({ token_limit: n }),
            });
            const json = await res.json().catch(() => null);
            if (res.ok && json?.data) {
                setState(json.data);
                setLoads(String(json.data.tokenLimit));
                setLoadsNote(__('Saved.', 'craftforms'));
            } else {
                setLoadsNote(json?.message || __('Could not save.', 'craftforms'));
            }
        } finally {
            setSaving(false);
        }
    };

    const checkRest = async () => {
        setChecking(true);
        try {
            const res = await fetch(`${apiUrl}settings/rest-check`, { method: 'POST', headers: { 'X-WP-Nonce': nonce } });
            const json = await res.json().catch(() => null);
            if (res.ok && json?.data) setState({ ...state, rest: json.data });
        } finally {
            setChecking(false);
        }
    };

    const labels = REASON_LABELS();
    const month = state.stats?.thisMonth || {};
    const last = state.stats?.lastMonth || {};
    const total = Object.values(month).reduce((a, b) => a + b, 0);
    const lastTotal = Object.values(last).reduce((a, b) => a + b, 0);
    const rest = state.rest;

    return (
        <div className="craftforms-settings-section">
            <h2 className="craftforms-settings-section__title">{__('Built-in checks', 'craftforms')}</h2>
            <div className="craftforms-settings-section__body">
                <p>
                    {__('Every form has invisible checks that need no setup: a hidden trap field, a time check, limits on how often one visitor can send, and a random-text filter. No captcha, no cookies, and nothing is sent to another service.', 'craftforms')}
                </p>
                <div className="craftforms-settings__headless-toggle">
                    <label className="craftforms-switch">
                        <input type="checkbox" checked={!!state.pow} disabled={saving} onChange={togglePow} />
                        <span className="craftforms-switch__track" aria-hidden="true"></span>
                    </label>
                    <div className="craftforms-settings__headless-toggle-label">
                        <strong>{__('Proof-of-work check', 'craftforms')}</strong>
                        <span className="field-hint">
                            {__('The visitor’s browser solves a small puzzle while they fill the form in, usually in under a second. People don’t notice it; a bot has to pay for every message it sends. It runs between the browser and this site only.', 'craftforms')}
                        </span>
                    </div>
                </div>
                {powNote && (
                    <div className="notice notice-info inline" style={{ margin: '0 0 12px' }}><p>{powNote}</p></div>
                )}

                <div className="craftforms-form-field">
                    <label htmlFor="cf-spam-form-loads"><strong>{__('Form loads per visitor, every 5 minutes', 'craftforms')}</strong></label>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <input
                            id="cf-spam-form-loads"
                            type="number"
                            min={loadsMin}
                            max={loadsMax}
                            value={loads}
                            onChange={e => setLoads(e.target.value)}
                            disabled={saving}
                            style={{ maxWidth: 120 }}
                        />
                        <button type="button" className="craftforms-admin-btn craftforms-admin-btn--outlined craftforms-admin-btn--sm" onClick={saveLoads} disabled={saving || loads === String(state.tokenLimit)}>
                            {__('Save', 'craftforms')}
                        </button>
                    </div>
                    <span className="field-hint">
                        {__('Each time a form comes into view it asks this site for a one-time spam token. One internet address can do that this many times in 5 minutes (default 60); after that its forms can’t be sent until the 5 minutes pass. Raise it when many people share one connection and use your forms at the same time: a school, an office, hotel or event Wi-Fi, some mobile networks, or a page that shows many forms.', 'craftforms')}
                    </span>
                    {state.tokenLimitApplied !== state.tokenLimit && (
                        <span className="field-hint">
                            {state.tokenLimitApplied === 0
                                ? __('A plugin or your theme switches this limit off (craftforms_form_token_rate_limit).', 'craftforms')
                                : sprintf(
                                    /* translators: %d: number of form loads */
                                    __('A plugin or your theme sets it to %d (craftforms_form_token_rate_limit).', 'craftforms'),
                                    state.tokenLimitApplied
                                )}
                        </span>
                    )}
                    {loadsNote && <span className="field-hint" role="status">{loadsNote}</span>}
                </div>

                <div className="craftforms-form-field">
                    <strong>
                        {sprintf(
                            /* translators: %d: number of submissions */
                            _n('%d spam submission blocked this month', '%d spam submissions blocked this month', total, 'craftforms'),
                            total
                        )}
                    </strong>
                    {total > 0 && (
                        <ul>
                            {Object.keys(labels).filter(k => month[k] > 0).map(k => (
                                <li key={k}>{labels[k]}: {month[k]}</li>
                            ))}
                        </ul>
                    )}
                    <span className="field-hint">
                        {sprintf(
                            /* translators: %d: number of submissions */
                            __('Last month: %d.', 'craftforms'),
                            lastTotal
                        )}
                    </span>
                    {state.stats?.outdated > 0 && state.stats?.graceEnds && (
                        <div className="notice notice-warning inline" style={{ margin: '8px 0 0' }}><p>
                            {sprintf(
                                /* translators: 1: number of submissions, 2: a date */
                                _n(
                                    '%1$d submission this month came from a page cached before the last CraftForms update. It was accepted, but from %2$s such submissions can’t be sent: clear your page cache (host, CDN or cache plugin).',
                                    '%1$d submissions this month came from pages cached before the last CraftForms update. They were accepted, but from %2$s such submissions can’t be sent: clear your page cache (host, CDN or cache plugin).',
                                    state.stats.outdated,
                                    'craftforms'
                                ),
                                state.stats.outdated,
                                state.stats.graceEnds
                            )}
                        </p></div>
                    )}
                </div>

                {rest && (
                    <div className="craftforms-form-field">
                        <strong>{__('Connection', 'craftforms')}</strong>
                        <span className="field-hint">
                            {rest.active
                                ? (rest.suspects?.length
                                    ? sprintf(
                                        /* translators: %s: plugin names, e.g. "Shield Security" */
                                        __('The WordPress REST API is blocked for visitors, probably by %s. Forms use CraftForms’ own route instead, so they keep working. To use the REST API again, allow the “craftforms” namespace in that plugin.', 'craftforms'),
                                        rest.suspects.join(', ')
                                    )
                                    : __('The WordPress REST API is blocked for visitors. Forms use CraftForms’ own route instead, so they keep working. To use the REST API again, allow the “craftforms” namespace in the plugin that blocks it.', 'craftforms'))
                                : __('Visitors can reach the WordPress REST API, which forms use to send submissions.', 'craftforms')}
                        </span>
                        <div style={{ marginTop: 8 }}>
                            <button type="button" className="craftforms-admin-btn craftforms-admin-btn--outlined craftforms-admin-btn--sm" onClick={checkRest} disabled={checking}>
                                {checking ? __('Checking…', 'craftforms') : __('Check again', 'craftforms')}
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

/**
 * Settings → Spam Protection: the site's Cloudflare Turnstile keys (includes/class-turnstile.php).
 * Turnstile is then switched on per form, in the form editor's Spam Protection panel.
 * The secret never comes back in full: the field shows the last characters masked, and
 * an empty secret on save keeps the saved one.
 */
function SpamProtectionTab() {
    const [state, setState]     = useState(null);
    const [siteKey, setSiteKey] = useState('');
    const [secret, setSecret]   = useState('');
    const [saving, setSaving]   = useState(false);
    const [notice, setNotice]   = useState('');
    const [error, setError]     = useState('');

    const apiUrl = window.craftformsAdmin?.apiUrl ?? '';
    const nonce  = window.craftformsAdmin?.nonce  ?? '';

    const take = (data) => {
        setState(data);
        setSiteKey(data.siteKey || '');
        setSecret('');
    };

    useEffect(() => {
        fetch(`${apiUrl}settings/turnstile`, { headers: { 'X-WP-Nonce': nonce } })
            .then(r => (r.ok ? r.json() : null))
            .then(res => take(res?.data || { siteKey: '', secretSet: false, forms: [] }))
            .catch(() => take({ siteKey: '', secretSet: false, forms: [] }));
    }, [apiUrl, nonce]);

    const send = async (body, done) => {
        setSaving(true);
        setNotice('');
        setError('');
        try {
            const res = await fetch(`${apiUrl}settings/turnstile`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce },
                body: JSON.stringify(body),
            });
            const json = await res.json().catch(() => null);
            if (!res.ok) {
                setError(json?.message || __('Save failed.', 'craftforms'));
                return;
            }
            take(json.data);
            setNotice(done(json.data));
        } catch (e) {
            setError(__('Save failed.', 'craftforms'));
        } finally {
            setSaving(false);
        }
    };

    const save = () => send({ siteKey: siteKey.trim(), secret: secret.trim() }, (data) => (data.checked === false
        ? __('Saved. Cloudflare couldn’t be reached to check the secret key; submissions will tell you if it’s wrong.', 'craftforms')
        : __('Saved. Cloudflare accepted the secret key.', 'craftforms')));

    const remove = () => send({ remove: true }, () => __('Keys removed. Turnstile is off on every form until you add keys again.', 'craftforms'));

    if (!state) return null;

    const forms = state.forms || [];

    return (
        <div className="craftforms-settings-section-list">
        <BuiltInChecks apiUrl={apiUrl} nonce={nonce} />
        <div className="craftforms-settings-section">
            <h2 className="craftforms-settings-section__title">{__('Cloudflare Turnstile', 'craftforms')}</h2>
            <div className="craftforms-settings-section__body">
                <p>
                    {__('For more, add Cloudflare Turnstile: a free check that most visitors pass without clicking anything. It sends the visitor’s IP address and browser data to Cloudflare, a US company, so check whether your privacy policy allows it.', 'craftforms')}
                </p>
                <ol className="craftforms-settings__steps">
                    <li>
                        {__('In Cloudflare, open Turnstile and add a widget for this website’s domain. A free Cloudflare account is enough; the website doesn’t have to use Cloudflare otherwise.', 'craftforms')}{' '}
                        <a href="https://dash.cloudflare.com/?to=/:account/turnstile" target="_blank" rel="noreferrer">{__('Open Turnstile in Cloudflare', 'craftforms')}</a>
                    </li>
                    <li>{__('Copy its site key and secret key here and save.', 'craftforms')}</li>
                    <li>{__('Switch Turnstile on in each form that needs it: form editor → Spam Protection.', 'craftforms')}</li>
                </ol>

                <div className="craftforms-form-field">
                    <label htmlFor="cf-turnstile-site-key">{__('Site key', 'craftforms')}</label>
                    <input
                        id="cf-turnstile-site-key"
                        type="text"
                        value={siteKey}
                        onChange={e => setSiteKey(e.target.value)}
                        autoComplete="off"
                        spellCheck={false}
                        disabled={saving}
                    />
                </div>
                <div className="craftforms-form-field">
                    <label htmlFor="cf-turnstile-secret">{__('Secret key', 'craftforms')}</label>
                    <input
                        id="cf-turnstile-secret"
                        type="password"
                        value={secret}
                        onChange={e => setSecret(e.target.value)}
                        placeholder={state.secretSet ? state.secretMask : ''}
                        autoComplete="new-password"
                        spellCheck={false}
                        disabled={saving}
                    />
                    {state.secretSet && <span className="field-hint">{__('Saved. Leave empty to keep it.', 'craftforms')}</span>}
                </div>

                {state.secretSet && (
                    <div className="craftforms-form-field">
                        <strong>{__('Forms with Turnstile on', 'craftforms')}</strong>
                        {forms.length ? (
                            <ul>
                                {forms.map(f => (
                                    <li key={f.id}>{f.editUrl ? <a href={f.editUrl}>{f.title}</a> : f.title}</li>
                                ))}
                            </ul>
                        ) : (
                            <span className="field-hint">{__('None yet. Switch it on in a form: form editor → Spam Protection.', 'craftforms')}</span>
                        )}
                    </div>
                )}
                {!state.secretSet && forms.length > 0 && (
                    <span className="field-hint">
                        {sprintf(
                            /* translators: %d: number of forms */
                            _n('%d form has Turnstile switched on. It starts working once the keys are saved.', '%d forms have Turnstile switched on. It starts working once the keys are saved.', forms.length, 'craftforms'),
                            forms.length
                        )}
                    </span>
                )}
            </div>
            <div className="craftforms-settings__footer">
                {error && <span className="craftforms-settings__error">{error}</span>}
                {notice && <span className="craftforms-settings__saved-notice">{notice}</span>}
                {state.secretSet && (
                    <button type="button" className="craftforms-admin-btn craftforms-admin-btn--outlined" onClick={remove} disabled={saving}>
                        {__('Remove keys', 'craftforms')}
                    </button>
                )}
                <button type="button" className="craftforms-admin-btn craftforms-admin-btn--primary" onClick={save} disabled={saving || !siteKey.trim() || (!secret.trim() && !state.secretSet)}>
                    {saving ? __('Saving…', 'craftforms') : __('Save', 'craftforms')}
                </button>
            </div>
        </div>
        </div>
    );
}

export default SpamProtectionTab;
