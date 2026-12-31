import { useState, useCallback, useRef } from '@wordpress/element';
import {
    parseEnvelope, unlockedKey, unlockInbox, lockInbox, openEnvelope, openedListItem, openedItem,
    answersMatch,
} from '../../helpers/submissionCrypto';

const { __, _n, sprintf } = wp.i18n;

// The newest encrypted submissions a search opens; more would keep the browser busy.
const SEARCH_LIMIT = 2000;

const lockedFrom = () => ({ name: `🔒 ${__('Encrypted', 'craftforms')}`, email: '' });

/**
 * Encrypted inbox on the Submissions screen: rows and details with a `sealed`
 * envelope are opened in the browser once the inbox key is unlocked here.
 */
export function useSealedInbox() {
    const [lockedCount, setLockedCount] = useState(0);
    const [openedCount, setOpenedCount] = useState(0);
    const [kid, setKid] = useState('');
    // Encrypted submissions a search could not look into, and why ('locked' | 'limit').
    const [unsearched, setUnsearched] = useState({ count: 0, why: '' });
    // The opened answers of the last search: typing on and paging ask for nothing again.
    const opened = useRef({ scope: '', result: null });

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

    /**
     * The encrypted submissions whose answers match, as list rows, newest first.
     * @param {Function} fetchPage (page) => { data, total, totalPages } of sealed rows, 100 a page
     * @param {string}   scope     What fetchPage lists (form, status, order, columns)
     */
    const searchSealed = useCallback(async (search, scope, fetchPage, fieldNames) => {
        if (opened.current.scope !== scope || !opened.current.result) {
            const items = [];
            let total = 0;
            let locked = 0;
            for (let page = 1, pages = 1; page <= pages && page <= SEARCH_LIMIT / 100; page++) {
                const res = await fetchPage(page);
                total = res.total;
                pages = res.totalPages;
                const rows = await Promise.all((res.data || []).map((row) => open(row, (item, data) => ({ ...openedListItem(item, data, fieldNames), answers: data }))));
                items.push(...rows.filter((row) => row.answers));
                locked += rows.filter((row) => row.locked).length;
                // Locked: no need to fetch the rest.
                if (rows.length && !items.length) { locked = total; break; }
            }
            opened.current = { scope, result: { items, locked, skipped: Math.max(0, total - items.length - locked) } };
        }
        const { items, locked, skipped } = opened.current.result;
        setUnsearched(locked ? { count: locked, why: 'locked' } : { count: skipped, why: 'limit' });
        return items.filter((row) => answersMatch(row.answers, search)).map(({ answers, ...row }) => row);
    }, [open]);

    /** Forgets the opened answers (locked, deleted or changed rows, search cleared). */
    const forgetSearch = useCallback(() => {
        opened.current = { scope: '', result: null };
        setUnsearched((prev) => (prev.count ? { count: 0, why: '' } : prev));
    }, []);

    const openFull = useCallback((item) => open(item, openedItem), [open]);

    return { openRows, openFull, searchSealed, forgetSearch, unsearched, lockedCount, openedCount, kid };
}

/** The bar above the table: unlock with the passphrase, or lock again. */
export function SealedInboxBar({ inbox, onChange }) {
    const [pass, setPass] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const unsearched = inbox.unsearched?.count ? inbox.unsearched : null;
    const needsUnlock = inbox.lockedCount > 0 || unsearched?.why === 'locked';

    if (!needsUnlock && !inbox.openedCount && !unsearched) return null;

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

    if (!needsUnlock) {
        return (
            <div className="notice notice-info inline craftforms-sealed-inbox">
                <p>
                    {__('Encrypted inbox unlocked in this browser for 8 hours.', 'craftforms')}{' '}
                    <button type="button" className="button-link" onClick={lock}>{__('Lock now', 'craftforms')}</button>
                    {unsearched && ` ${sprintf(
                        /* translators: %d: number of submissions */
                        _n('%d older encrypted submission was not searched. Pick a form or a status to search fewer.', '%d older encrypted submissions were not searched. Pick a form or a status to search fewer.', unsearched.count, 'craftforms'),
                        unsearched.count
                    )}`}
                </p>
            </div>
        );
    }

    return (
        <div className="notice notice-warning inline craftforms-sealed-inbox">
            <form onSubmit={unlock} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', margin: '8px 0' }}>
                <span>
                    🔒 {unsearched?.why === 'locked' ? sprintf(
                        /* translators: %d: number of submissions */
                        _n('%d encrypted submission was not searched. Unlock the inbox to search it too.', '%d encrypted submissions were not searched. Unlock the inbox to search them too.', unsearched.count, 'craftforms'),
                        unsearched.count
                    ) : sprintf(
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
