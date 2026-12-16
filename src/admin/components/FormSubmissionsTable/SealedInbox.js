import { useState, useCallback } from '@wordpress/element';
import {
    parseEnvelope, unlockedKey, unlockInbox, lockInbox, openEnvelope, openedListItem, openedItem,
} from '../../helpers/submissionCrypto';

const { __, _n, sprintf } = wp.i18n;

const lockedFrom = () => ({ name: `🔒 ${__('Encrypted', 'craftforms')}`, email: '' });

/**
 * Encrypted inbox on the Submissions screen: rows and details with a `sealed`
 * envelope are opened in the browser once the inbox key is unlocked here.
 */
export function useSealedInbox() {
    const [lockedCount, setLockedCount] = useState(0);
    const [openedCount, setOpenedCount] = useState(0);
    const [kid, setKid] = useState('');

    const open = useCallback(async (item, build) => {
        if (!item?.sealed) return item;
        const env = parseEnvelope(item.sealed);
        if (!env) return { ...item, locked: true, from: lockedFrom() };
        setKid(env.kid);
        const key = await unlockedKey(env.kid);
        if (!key) return { ...item, locked: true, from: lockedFrom() };
        try {
            return build(item, await openEnvelope(item.sealed, key));
        } catch (e) {
            // Another key (removed and made again) or damaged: stays locked.
            return { ...item, locked: true, from: lockedFrom() };
        }
    }, []);

    const openRows = useCallback(async (rows, fieldNames) => {
        const out = await Promise.all((rows || []).map((row) => open(row, (item, data) => openedListItem(item, data, fieldNames))));
        setLockedCount(out.filter((r) => r.locked).length);
        setOpenedCount(out.filter((r) => r.opened).length);
        return out;
    }, [open]);

    const openFull = useCallback((item) => open(item, openedItem), [open]);

    return { openRows, openFull, lockedCount, openedCount, kid };
}

/** The bar above the table: unlock with the passphrase, or lock again. */
export function SealedInboxBar({ inbox, onChange }) {
    const [pass, setPass] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    if (!inbox.lockedCount && !inbox.openedCount) return null;

    const unlock = async (e) => {
        e.preventDefault();
        setBusy(true);
        setError('');
        try {
            const res = await fetch(`${window.craftformsAdmin?.apiUrl ?? ''}encryption/inbox-key`, {
                headers: { 'X-WP-Nonce': window.craftformsAdmin?.nonce ?? '' },
            });
            const json = await res.json().catch(() => null);
            if (!res.ok) throw new Error(json?.message || __('The inbox key could not be loaded.', 'craftforms'));
            if (inbox.kid && json.data.kid !== inbox.kid) {
                throw new Error(__('These submissions were encrypted with another inbox key. Restore that key from its backup in Settings → Privacy & encryption.', 'craftforms'));
            }
            await unlockInbox(json.data.wrapped, json.data.kid, pass);
            setPass('');
            onChange();
        } catch (err) {
            setError(err.message === 'wrong-passphrase' ? __('Wrong passphrase.', 'craftforms') : err.message);
        } finally {
            setBusy(false);
        }
    };

    const lock = async () => {
        await lockInbox(inbox.kid);
        onChange();
    };

    if (!inbox.lockedCount) {
        return (
            <div className="notice notice-info inline craftforms-sealed-inbox">
                <p>
                    {__('Encrypted inbox unlocked in this browser for 8 hours.', 'craftforms')}{' '}
                    <button type="button" className="button-link" onClick={lock}>{__('Lock now', 'craftforms')}</button>
                </p>
            </div>
        );
    }

    return (
        <div className="notice notice-warning inline craftforms-sealed-inbox">
            <form onSubmit={unlock} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', margin: '8px 0' }}>
                <span>
                    🔒 {sprintf(
                        /* translators: %d: number of submissions */
                        _n('%d submission on this page is encrypted.', '%d submissions on this page are encrypted.', inbox.lockedCount, 'craftforms'),
                        inbox.lockedCount
                    )}
                </span>
                <input
                    type="password"
                    autoComplete="current-password"
                    placeholder={__('Inbox passphrase', 'craftforms')}
                    aria-label={__('Inbox passphrase', 'craftforms')}
                    value={pass}
                    onChange={(e) => setPass(e.target.value)}
                />
                <button type="submit" className="craftforms-admin-btn craftforms-admin-btn--primary craftforms-admin-btn--sm" disabled={busy || !pass}>
                    {busy ? __('Unlocking…', 'craftforms') : __('Unlock', 'craftforms')}
                </button>
                {error && <span className="craftforms-settings__error" role="alert">{error}</span>}
            </form>
        </div>
    );
}
