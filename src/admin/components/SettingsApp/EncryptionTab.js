import { useState, useEffect } from '@wordpress/element';
import {
    createInboxKey, rewrapInboxKey, lockInbox, MIN_PASSPHRASE,
} from '../../helpers/submissionCrypto';

const { __, _n, sprintf } = wp.i18n;

const apiUrl = () => window.craftformsAdmin?.apiUrl ?? '';
const nonce = () => window.craftformsAdmin?.nonce ?? '';
const showLocked = () => !!window.craftformsShowLockedFeatures;

async function call(path, method = 'GET', body) {
    const res = await fetch(`${apiUrl()}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce() },
        body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => null);
    if (!res.ok) throw new Error(json?.message || __('Could not save.', 'craftforms'));
    return json?.data;
}

function download(name, data) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Encryption at rest: the wp-config key and the switch (free). */
function AtRest({ state, onState }) {
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const s = state.atRest;
    const line = `define( 'CRAFTFORMS_ENCRYPTION_KEY', '${s.suggestedKey}' );`;

    const toggle = async (e) => {
        setSaving(true);
        setError('');
        try {
            onState(await call('settings/encryption', 'POST', { at_rest: e.target.checked }));
        } catch (err) {
            setError(err.message);
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="craftforms-settings-section">
            <h2 className="craftforms-settings-section__title">{__('Encrypt stored submissions', 'craftforms')}</h2>
            <div className="craftforms-settings-section__body">
                <p className="field-hint">
                    {__('Stores the answers of new submissions encrypted with a key in wp-config.php. A copy of the database (a backup, a staging site, a leak) can’t be read without the key. You read, search and export submissions as before. Emails in Email Logs are encrypted too.', 'craftforms')}
                </p>

                {!s.available && (
                    <div className="notice notice-warning inline"><p>{__('This server’s PHP has no sodium encryption, so this can’t be used.', 'craftforms')}</p></div>
                )}

                {s.available && !s.keyFound && (
                    <div className="craftforms-form-field">
                        <strong>{__('1. Add this line to wp-config.php, above “That’s all, stop editing!”', 'craftforms')}</strong>
                        <textarea readOnly rows={2} value={line} onFocus={(e) => e.target.select()} style={{ width: '100%', fontFamily: 'monospace' }} />
                        <span className="field-hint">
                            {__('Keep a copy of this key somewhere safe, away from the site. If the key is lost or changed, the encrypted submissions can never be read again. A new key shows each time you open this page until one is added.', 'craftforms')}
                        </span>
                        <strong>{__('2. Reload this page and switch encryption on.', 'craftforms')}</strong>
                    </div>
                )}

                {s.keyFound && (
                    <div className="craftforms-form-field">
                        <label>
                            <input
                                type="checkbox"
                                checked={!!s.enabled}
                                onChange={toggle}
                                disabled={saving || s.forced !== null}
                            />
                            {' '}{__('Encrypt the answers of new submissions', 'craftforms')}
                        </label>
                        <span className="field-hint">
                            {s.forced !== null
                                ? (s.forced
                                    ? __('Your host keeps this on for every site.', 'craftforms')
                                    : __('Your host keeps this off.', 'craftforms'))
                                : (s.keySource === 'filter'
                                    ? __('The key comes from your host or a plugin.', 'craftforms')
                                    : __('The key is in wp-config.php (CRAFTFORMS_ENCRYPTION_KEY).', 'craftforms'))}
                        </span>
                    </div>
                )}

                <div className="craftforms-form-field">
                    <span className="field-hint">
                        {sprintf(
                            /* translators: %d: number of submissions */
                            _n('%d submission is stored encrypted.', '%d submissions are stored encrypted.', s.encryptedCount, 'craftforms'),
                            s.encryptedCount
                        )}
                        {s.encryptedCount > 0 && ` ${__('Keep the key while any are left: switching encryption off encrypts no new ones, but the old ones still need the key.', 'craftforms')}`}
                    </span>
                    {s.encryptedCount > 0 && !s.keyFound && (
                        <div className="notice notice-error inline"><p>{__('Submissions are encrypted, but the key is missing. Put the same key back into wp-config.php to read them.', 'craftforms')}</p></div>
                    )}
                </div>
                {error && <span className="craftforms-settings__error">{error}</span>}
            </div>
        </div>
    );
}

/** The encrypted inbox (PRO to make a key; using one that exists is always possible). */
function Inbox({ state, onState }) {
    const inbox = state.inbox;
    const [pass, setPass] = useState('');
    const [pass2, setPass2] = useState('');
    const [oldPass, setOldPass] = useState('');
    const [mode, setMode] = useState(''); // '', 'create', 'change', 'remove'
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [confirm, setConfirm] = useState('');
    const [keyCopy, setKeyCopy] = useState(null);
    const [understood, setUnderstood] = useState(false);
    const [people, setPeople] = useState((inbox.people || []).join(', '));

    // Making or removing a key changes the list on the server.
    useEffect(() => { setPeople((inbox.people || []).join(', ')); }, [(inbox.people || []).join()]);

    const setEnabled = async (enabled) => {
        setBusy(true);
        setError('');
        setNotice('');
        try {
            onState(await call('settings/encryption/inbox', 'POST', { enabled }));
            setUnderstood(false);
            reset();
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };

    const savePeople = async () => {
        setBusy(true);
        setError('');
        setNotice('');
        try {
            onState(await call('settings/encryption/inbox-people', 'POST', { people }));
            setNotice(__('Saved. Everyone on the old and the new list gets an email about it.', 'craftforms'));
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };

    const clearEmailLogs = async () => {
        setBusy(true);
        setError('');
        try {
            onState(await call('settings/encryption/clear-email-logs', 'POST'));
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };

    const reset = () => {
        setPass(''); setPass2(''); setOldPass(''); setConfirm(''); setMode(''); setError('');
    };

    const passError = () => {
        if (pass.length < MIN_PASSPHRASE) {
            return sprintf(
                /* translators: %d: number of characters */
                __('Use at least %d characters. A few unrelated words work well.', 'craftforms'),
                MIN_PASSPHRASE
            );
        }
        if (pass !== pass2) return __('The two passphrases are not the same.', 'craftforms');
        return '';
    };

    const backup = (key) => download(`craftforms-inbox-key-${key.kid}.json`, {
        type: 'craftforms-inbox-key',
        site: window.location.host,
        kid: key.kid,
        publicKey: key.publicKey,
        wrapped: key.wrapped,
    });

    const create = async () => {
        const problem = passError();
        if (problem) { setError(problem); return; }
        setBusy(true);
        setError('');
        try {
            const key = await createInboxKey(pass);
            onState(await call('settings/encryption/inbox-key', 'POST', key));
            setKeyCopy(key);
            reset();
            setNotice(__('The inbox key is ready. Download the backup now and keep it with your passphrase.', 'craftforms'));
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };

    const restore = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        setBusy(true);
        setError('');
        try {
            const key = JSON.parse(await file.text());
            if (key?.type !== 'craftforms-inbox-key' || !key.publicKey || !key.wrapped) throw new Error(__('This is not a CraftForms inbox key file.', 'craftforms'));
            onState(await call('settings/encryption/inbox-key', 'POST', { publicKey: key.publicKey, kid: key.kid, wrapped: key.wrapped }));
            setNotice(__('The inbox key is back. Unlock it with its passphrase on the Submissions screen.', 'craftforms'));
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };

    const currentKey = async () => {
        const res = await fetch(`${apiUrl()}encryption/inbox-key`, { headers: { 'X-WP-Nonce': nonce() } });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.message || 'error');
        return json.data;
    };

    const downloadBackup = async () => {
        setError('');
        try {
            backup(keyCopy || await currentKey());
        } catch (err) {
            setError(err.message);
        }
    };

    const change = async () => {
        const problem = passError();
        if (problem) { setError(problem); return; }
        setBusy(true);
        setError('');
        try {
            const key = await currentKey();
            const wrapped = await rewrapInboxKey(key.wrapped, oldPass, pass);
            onState(await call('settings/encryption/inbox-key', 'POST', { publicKey: key.publicKey, kid: key.kid, wrapped, rewrap: true }));
            setKeyCopy(null);
            reset();
            setNotice(__('Passphrase changed. Download a new backup: the old one still opens with the old passphrase.', 'craftforms'));
        } catch (err) {
            setError(err.message === 'wrong-passphrase' ? __('The current passphrase is wrong.', 'craftforms') : err.message);
        } finally {
            setBusy(false);
        }
    };

    const remove = async () => {
        setBusy(true);
        setError('');
        try {
            const res = await fetch(`${apiUrl()}settings/encryption/inbox-key?confirm=${encodeURIComponent(confirm)}`, {
                method: 'DELETE',
                headers: { 'X-WP-Nonce': nonce() },
            });
            const json = await res.json().catch(() => null);
            if (!res.ok) throw new Error(json?.message || 'error');
            await lockInbox(inbox.key.kid);
            onState(json.data);
            setKeyCopy(null);
            reset();
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };

    if (!inbox.key && !inbox.canCreate && !showLocked()) return null;

    const passFields = (
        <>
            <div className="craftforms-form-field">
                <label htmlFor="cf-inbox-pass">{mode === 'change' ? __('New passphrase', 'craftforms') : __('Passphrase', 'craftforms')}</label>
                <input id="cf-inbox-pass" type="password" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} />
            </div>
            <div className="craftforms-form-field">
                <label htmlFor="cf-inbox-pass2">{__('Passphrase again', 'craftforms')}</label>
                <input id="cf-inbox-pass2" type="password" autoComplete="new-password" value={pass2} onChange={(e) => setPass2(e.target.value)} />
            </div>
        </>
    );

    return (
        <div className="craftforms-settings-section">
            <h2 className="craftforms-settings-section__title">
                {__('Encrypted inbox', 'craftforms')}
                {!inbox.canCreate && <span className="craftforms-pro-badge" style={{ marginLeft: 8 }}>PRO</span>}
            </h2>
            <div className="craftforms-settings-section__body">
                <p className="field-hint">
                    {__('Answers are encrypted with a key that only your passphrase opens. This site stores them but can’t read them, and neither can your host or anyone with a copy of the database. You unlock the inbox in your browser on the Submissions screen.', 'craftforms')}
                </p>
                <p className="field-hint">
                    {__('Good for sensitive enquiries: health, legal, HR, reports. Search and export work after you unlock the inbox. Flows that run later and the Enquiries inbox can’t read encrypted answers. Emails sent when the form is sent still contain them, so leave answers out of those emails. Uploaded files are not encrypted.', 'craftforms')}
                </p>

                {!inbox.available && (
                    <div className="notice notice-warning inline"><p>{__('This server’s PHP has no OpenSSL with AES-256-GCM, so the inbox can’t be used.', 'craftforms')}</p></div>
                )}

                {inbox.available && !inbox.enabled && inbox.canCreate && (
                    <div className="craftforms-form-field">
                        <strong>{__('Before you switch it on', 'craftforms')}</strong>
                        <ul style={{ listStyle: 'disc', paddingLeft: 20 }}>
                            <li>{__('You choose a passphrase. Only that passphrase opens the encrypted answers.', 'craftforms')}</li>
                            <li>{__('Nobody can reset it: not you, not your host, not CraftForms support. Without the passphrase and its backup file, the answers are lost.', 'craftforms')}</li>
                            <li>{__('Then you pick the forms that use it, one by one. Other forms are not changed.', 'craftforms')}</li>
                        </ul>
                        <label>
                            <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />
                            {' '}{__('I understand that lost passphrases can’t be recovered.', 'craftforms')}
                        </label>
                        <div className="craftforms-settings__footer">
                            <button type="button" className="craftforms-admin-btn craftforms-admin-btn--primary" onClick={() => setEnabled(true)} disabled={busy || !understood}>
                                {__('Switch on the encrypted inbox', 'craftforms')}
                            </button>
                        </div>
                    </div>
                )}

                {!inbox.enabled && !inbox.canCreate && !inbox.key && (
                    <p><a href={window.craftformsAdmin?.upgradeUrl || '#'}>{__('Available in PRO', 'craftforms')}</a></p>
                )}

                {!inbox.enabled && inbox.key && (
                    <div className="notice notice-info inline"><p>
                        {__('The encrypted inbox is off: new submissions are stored the usual way. Submissions encrypted earlier still open with your passphrase on the Submissions screen.', 'craftforms')}
                    </p></div>
                )}

                {inbox.available && inbox.enabled && !inbox.key && (
                    inbox.canCreate ? (
                        mode === 'create' ? (
                            <>
                                {passFields}
                                <div className="notice notice-warning inline"><p>{__('Nobody can reset this passphrase, not even CraftForms support. If you forget it and lose the backup, the encrypted submissions are gone for good.', 'craftforms')}</p></div>
                                <div className="craftforms-settings__footer">
                                    <button type="button" className="craftforms-admin-btn craftforms-admin-btn--outlined" onClick={reset} disabled={busy}>{__('Cancel', 'craftforms')}</button>
                                    <button type="button" className="craftforms-admin-btn craftforms-admin-btn--primary" onClick={create} disabled={busy}>
                                        {busy ? __('Making the key…', 'craftforms') : __('Make the inbox key', 'craftforms')}
                                    </button>
                                </div>
                            </>
                        ) : (
                            <div className="craftforms-settings__footer">
                                <label className="craftforms-admin-btn craftforms-admin-btn--outlined">
                                    {__('Restore from a backup file', 'craftforms')}
                                    <input type="file" accept="application/json,.json" onChange={restore} style={{ display: 'none' }} />
                                </label>
                                <button type="button" className="craftforms-admin-btn craftforms-admin-btn--outlined" onClick={() => setEnabled(false)} disabled={busy}>
                                    {__('Switch off', 'craftforms')}
                                </button>
                                <button type="button" className="craftforms-admin-btn craftforms-admin-btn--primary" onClick={() => { reset(); setMode('create'); }}>
                                    {__('Set up the inbox key', 'craftforms')}
                                </button>
                            </div>
                        )
                    ) : (
                        <p><a href={window.craftformsAdmin?.upgradeUrl || '#'}>{__('Available in PRO', 'craftforms')}</a></p>
                    )
                )}

                {inbox.key && (
                    <>
                        <div className="craftforms-form-field">
                            <strong>{__('Inbox key', 'craftforms')}: <code>{inbox.key.kid}</code></strong>
                            <span className="field-hint">
                                {sprintf(
                                    /* translators: %d: number of submissions */
                                    _n('%d submission on this site is in the encrypted inbox.', '%d submissions on this site are in the encrypted inbox.', inbox.sealedCount, 'craftforms'),
                                    inbox.sealedCount
                                )}
                            </span>
                        </div>
                        <div className="craftforms-form-field">
                            <strong>{__('Forms that use it', 'craftforms')}</strong>
                            {inbox.forms?.length ? (
                                <ul>{inbox.forms.map((f) => <li key={f.id}>{f.title || `#${f.id}`}</li>)}</ul>
                            ) : (
                                <span className="field-hint">{__('None yet. In a form, open the Save Submission action and tick “Encrypt with the inbox key”.', 'craftforms')}</span>
                            )}
                            {inbox.unprotected > 0 && (
                                <div className="notice notice-error inline"><p>{__('CraftForms PRO has no active licence, so new submissions from these forms are stored without the inbox key. Encrypted ones still open. Renew the licence, or unpublish the forms until then.', 'craftforms')}</p></div>
                            )}
                        </div>

                        <div className="craftforms-form-field">
                            <label htmlFor="cf-inbox-people">{__('Who to tell about changes', 'craftforms')}</label>
                            <input id="cf-inbox-people" type="text" value={people} onChange={(e) => setPeople(e.target.value)} />
                            <span className="field-hint">{__('Email addresses, with commas between them. Add everyone who has the passphrase. They get an email when the key is added or removed, the passphrase changes, the inbox is switched off, a form stops using it, or this list changes.', 'craftforms')}</span>
                            <button type="button" className="craftforms-admin-btn craftforms-admin-btn--outlined craftforms-admin-btn--sm" style={{ alignSelf: 'flex-start' }} onClick={savePeople} disabled={busy || people.trim() === (inbox.people || []).join(', ')}>{__('Save addresses', 'craftforms')}</button>
                        </div>

                        {inbox.emailLogs > 0 && (
                            <div className="craftforms-form-field">
                                <div className="notice notice-warning inline"><p>
                                    {sprintf(
                                        /* translators: %d: number of emails */
                                        _n('Email Logs still hold the content of %d email about an encrypted submission, from before CraftForms 2.6.9. Anyone who can open Email Logs can read it.', 'Email Logs still hold the content of %d emails about encrypted submissions, from before CraftForms 2.6.9. Anyone who can open Email Logs can read them.', inbox.emailLogs, 'craftforms'),
                                        inbox.emailLogs
                                    )}
                                </p></div>
                                <button type="button" className="craftforms-admin-btn craftforms-admin-btn--outlined" onClick={clearEmailLogs} disabled={busy}>{__('Remove their content', 'craftforms')}</button>
                                <span className="field-hint">{__('The entries stay in the list with their date and status. This can’t be undone.', 'craftforms')}</span>
                            </div>
                        )}

                        {mode === 'change' && (
                            <>
                                <div className="craftforms-form-field">
                                    <label htmlFor="cf-inbox-old">{__('Current passphrase', 'craftforms')}</label>
                                    <input id="cf-inbox-old" type="password" autoComplete="current-password" value={oldPass} onChange={(e) => setOldPass(e.target.value)} />
                                </div>
                                {passFields}
                            </>
                        )}
                        {mode === 'remove' && (
                            <div className="craftforms-form-field">
                                <div className="notice notice-error inline"><p>
                                    {inbox.sealedCount > 0
                                        ? __('Without this key, the encrypted submissions can never be read again. Download the backup first if you may need them. Type DELETE to remove the key.', 'craftforms')
                                        : __('No submissions use this key. Removing it is safe.', 'craftforms')}
                                </p></div>
                                {inbox.sealedCount > 0 && <input type="text" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="DELETE" />}
                            </div>
                        )}

                        <div className="craftforms-settings__footer">
                            {mode ? (
                                <>
                                    <button type="button" className="craftforms-admin-btn craftforms-admin-btn--outlined" onClick={reset} disabled={busy}>{__('Cancel', 'craftforms')}</button>
                                    {mode === 'change' && (
                                        <button type="button" className="craftforms-admin-btn craftforms-admin-btn--primary" onClick={change} disabled={busy}>{__('Change passphrase', 'craftforms')}</button>
                                    )}
                                    {mode === 'remove' && (
                                        <button type="button" className="craftforms-admin-btn craftforms-admin-btn--primary" onClick={remove} disabled={busy || (inbox.sealedCount > 0 && confirm !== 'DELETE')}>{__('Remove the key', 'craftforms')}</button>
                                    )}
                                </>
                            ) : (
                                <>
                                    {inbox.enabled
                                        ? <button type="button" className="craftforms-admin-btn craftforms-admin-btn--outlined" onClick={() => setEnabled(false)} disabled={busy}>{__('Switch off', 'craftforms')}</button>
                                        : inbox.canCreate && <button type="button" className="craftforms-admin-btn craftforms-admin-btn--outlined" onClick={() => setEnabled(true)} disabled={busy}>{__('Switch on again', 'craftforms')}</button>}
                                    <button type="button" className="craftforms-admin-btn craftforms-admin-btn--outlined" onClick={() => { reset(); setMode('remove'); }}>{__('Remove…', 'craftforms')}</button>
                                    <button type="button" className="craftforms-admin-btn craftforms-admin-btn--outlined" onClick={() => { reset(); setMode('change'); }}>{__('Change passphrase…', 'craftforms')}</button>
                                    <button type="button" className="craftforms-admin-btn craftforms-admin-btn--primary" onClick={downloadBackup}>{__('Download key backup', 'craftforms')}</button>
                                </>
                            )}
                        </div>
                    </>
                )}
                {error && <span className="craftforms-settings__error" role="alert">{error}</span>}
                {notice && <span className="craftforms-settings__saved-notice" role="status">{notice}</span>}
            </div>
        </div>
    );
}

/**
 * Settings → Privacy & encryption (includes/class-submission-encryption.php,
 * includes/pro-hooks/encrypted-inbox__premium_only.php).
 */
function EncryptionTab() {
    const [state, setState] = useState(null);
    const [error, setError] = useState('');

    useEffect(() => {
        call('settings/encryption').then(setState).catch((err) => setError(err.message));
    }, []);

    if (error) return <div className="notice notice-error inline"><p>{error}</p></div>;
    if (!state) return null;

    return (
        <div className="craftforms-settings-section-list">
            {/* A part the host withholds (allowed: false) is not shown. */}
            {state.atRest.allowed !== false && <AtRest state={state} onState={setState} />}
            {state.inbox.allowed !== false && <Inbox state={state} onState={setState} />}
        </div>
    );
}

export default EncryptionTab;
