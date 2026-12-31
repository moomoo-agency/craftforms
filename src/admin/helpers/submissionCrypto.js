/**
 * Encrypted inbox in the browser (2.6): make the key pair, unlock it with the
 * passphrase, and open sealed submissions. WebCrypto only, no library.
 *
 * The server seals with the public key (includes/pro-hooks/encrypted-inbox__premium_only.php):
 * "cfseal1:" + base64(JSON {v, kid, k, iv, ct}), k = RSA-OAEP/SHA-1 of an AES-256 key,
 * ct = AES-GCM ciphertext + tag of the JSON answers.
 *
 * The private key leaves the browser only wrapped: PBKDF2-SHA-256 (600,000 rounds)
 * of the passphrase → AES-GCM. Unlocked, it is a non-extractable CryptoKey kept in
 * IndexedDB for UNLOCK_HOURS, so a page reload doesn't ask again; Lock removes it.
 */

export const SEALED_PREFIX = 'cfseal1:';
export const PBKDF2_ITERATIONS = 600000;
export const MIN_PASSPHRASE = 12;
const UNLOCK_HOURS = 8;
const RSA = { name: 'RSA-OAEP', hash: 'SHA-1' };
const DB_NAME = 'craftforms-inbox';
const STORE = 'keys';

const subtle = () => globalThis.crypto.subtle;
const enc = new TextEncoder();
const dec = new TextDecoder();

export function toB64(buffer) {
    const bytes = new Uint8Array(buffer);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(bin);
}

export function fromB64(text) {
    const bin = atob(text);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
}

async function keyId(spki) {
    const hash = new Uint8Array(await subtle().digest('SHA-256', spki));
    return Array.from(hash.slice(0, 8), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function passphraseKey(passphrase, salt, iterations) {
    const base = await subtle().importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
    return subtle().deriveKey(
        { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
        base,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt'],
    );
}

async function wrapPkcs8(pkcs8, passphrase, iterations = PBKDF2_ITERATIONS) {
    const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    const key = await passphraseKey(passphrase, salt, iterations);
    const data = await subtle().encrypt({ name: 'AES-GCM', iv }, key, pkcs8);
    return { salt: toB64(salt), iv: toB64(iv), data: toB64(data), iterations, hash: 'SHA-256' };
}

/** @throws Error('wrong-passphrase') */
async function unwrapPkcs8(wrapped, passphrase) {
    const key = await passphraseKey(passphrase, fromB64(wrapped.salt), Number(wrapped.iterations) || PBKDF2_ITERATIONS);
    try {
        return await subtle().decrypt({ name: 'AES-GCM', iv: fromB64(wrapped.iv) }, key, fromB64(wrapped.data));
    } catch (e) {
        throw new Error('wrong-passphrase');
    }
}

/**
 * A new inbox key pair. Only `publicKey`, `kid` and `wrapped` go to the server.
 * @returns {Promise<{publicKey: string, kid: string, wrapped: object}>}
 */
export async function createInboxKey(passphrase) {
    const pair = await subtle().generateKey(
        { ...RSA, modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]) },
        true,
        ['encrypt', 'decrypt'],
    );
    const spki = await subtle().exportKey('spki', pair.publicKey);
    const pkcs8 = await subtle().exportKey('pkcs8', pair.privateKey);
    return { publicKey: toB64(spki), kid: await keyId(spki), wrapped: await wrapPkcs8(pkcs8, passphrase) };
}

/** The same private key under a new passphrase. */
export async function rewrapInboxKey(wrapped, oldPassphrase, newPassphrase) {
    const pkcs8 = await unwrapPkcs8(wrapped, oldPassphrase);
    return wrapPkcs8(pkcs8, newPassphrase);
}

/* ---- Unlocked keys: memory + IndexedDB ---- */

const memory = new Map();

function db() {
    return new Promise((resolve, reject) => {
        if (!globalThis.indexedDB) {
            reject(new Error('no-indexeddb'));
            return;
        }
        const req = globalThis.indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

async function idb(mode, fn) {
    const handle = await db();
    return new Promise((resolve, reject) => {
        const tx = handle.transaction(STORE, mode);
        const req = fn(tx.objectStore(STORE));
        tx.oncomplete = () => { handle.close(); resolve(req?.result); };
        tx.onerror = () => { handle.close(); reject(tx.error); };
    });
}

/** Unlocks the inbox key in this browser. @throws Error('wrong-passphrase') */
export async function unlockInbox(wrapped, kid, passphrase) {
    const pkcs8 = await unwrapPkcs8(wrapped, passphrase);
    const key = await subtle().importKey('pkcs8', pkcs8, RSA, false, ['decrypt']);
    const entry = { key, until: Date.now() + UNLOCK_HOURS * 3600 * 1000 };
    memory.set(kid, entry);
    try {
        await idb('readwrite', (store) => store.put(entry, kid));
    } catch (e) {
        // Private windows may have no IndexedDB: unlocked for this page only.
    }
    return key;
}

/** The unlocked private key for `kid`, or null. */
export async function unlockedKey(kid) {
    let entry = memory.get(kid);
    if (!entry) {
        try {
            entry = await idb('readonly', (store) => store.get(kid));
        } catch (e) {
            entry = null;
        }
    }
    if (!entry || !entry.key || entry.until < Date.now()) {
        if (entry) await lockInbox(kid);
        return null;
    }
    memory.set(kid, entry);
    return entry.key;
}

export async function lockInbox(kid) {
    memory.delete(kid);
    try {
        await idb('readwrite', (store) => (kid ? store.delete(kid) : store.clear()));
    } catch (e) {
        // Nothing stored.
    }
}

/* ---- Opening a sealed submission ---- */

export function parseEnvelope(envelope) {
    if (typeof envelope !== 'string' || !envelope.startsWith(SEALED_PREFIX)) return null;
    try {
        return JSON.parse(dec.decode(fromB64(envelope.slice(SEALED_PREFIX.length))));
    } catch (e) {
        return null;
    }
}

/** The stored answers, as the server would read them unsealed. @throws on a wrong key. */
export async function openEnvelope(envelope, privateKey) {
    const env = parseEnvelope(envelope);
    if (!env) throw new Error('bad-envelope');
    const raw = await subtle().decrypt(RSA, privateKey, fromB64(env.k));
    const aes = await subtle().importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
    const plain = await subtle().decrypt({ name: 'AES-GCM', iv: fromB64(env.iv) }, aes, fromB64(env.ct));
    let data = JSON.parse(dec.decode(plain));
    // The WooCommerce order handler stores a JSON string with JSON strings inside.
    if (typeof data === 'string') data = JSON.parse(data);
    if (!data || typeof data !== 'object') return {};
    for (const [key, value] of Object.entries(data)) {
        if (typeof value === 'string' && value.startsWith('{')) {
            try { data[key] = JSON.parse(value); } catch (e) { /* plain text */ }
        }
    }
    return data;
}

/* ---- The same views of the answers the server builds (class-submission-management-controller.php) ---- */

export function stringifyValue(value) {
    if (value === null || value === undefined) return '';
    if (Array.isArray(value)) return value.map(stringifyValue).filter((v) => v !== '').join(', ');
    if (typeof value === 'object') {
        if ('displayValue' in value) return stringifyValue(value.displayValue);
        if (value.url) return String(value.url);
        if ('value' in value) return stringifyValue(value.value);
        return Object.values(value).map(stringifyValue).filter((v) => v !== '').join(', ');
    }
    if (typeof value === 'boolean') return value ? '1' : '0';
    return String(value);
}

const stripTags = (text) => text.replace(/<[^>]*>/g, '');
const isEmail = (text) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text);

export function guessSubmitter(data) {
    const keys = Object.keys(data).filter((k) => !k.startsWith('_'));
    const text = (k) => stripTags(stringifyValue(data[k])).trim();
    const label = (k) => (data[k] && typeof data[k] === 'object' ? String(data[k].displayName || '') : '');
    let email = keys.map((k) => (/e-?mail/i.test(`${k} ${label(k)}`) && isEmail(text(k)) ? text(k) : '')).find(Boolean)
        || keys.map((k) => (isEmail(text(k)) ? text(k) : '')).find(Boolean) || '';
    let name = keys.map((k) => (/^(full_?name|your_?name|name|contact_?name)$/i.test(k) ? text(k) : '')).find(Boolean) || '';
    if (!name) {
        const first = keys.map((k) => (/^(first_?name|firstname|fname)$/i.test(k) ? text(k) : '')).find(Boolean) || '';
        const last = keys.map((k) => (/^(last_?name|lastname|lname|surname|family_?name)$/i.test(k) ? text(k) : '')).find(Boolean) || '';
        name = `${first} ${last}`.trim();
    }
    if (!name && !email) return null;
    return { name: name.slice(0, 120), email };
}

/** A list row with its columns and sender filled from the opened answers. */
export function openedListItem(item, data, fieldNames = []) {
    const columns = {};
    for (const name of fieldNames) {
        if (!(name in data)) continue;
        const value = data[name];
        const raw = value && typeof value === 'object' && !('displayValue' in value) && value.url && value.name
            ? String(value.name)
            : stringifyValue(value);
        const text = stripTags(raw).replace(/\s+/g, ' ').trim();
        if (text) columns[name] = text.length > 200 ? `${text.slice(0, 200)}…` : text;
    }
    return { ...item, columns, from: guessSubmitter(data), opened: true };
}

/** A full submission with `data`, `email` and `system_data` from the opened answers. */
export function openedItem(item, data) {
    const fields = Object.entries(data).filter(([key, field]) => {
        if (key.startsWith('_') || key === 'paymentData') return false;
        if (field && typeof field === 'object' && 'displayName' in field && field.displayName === '') return false;
        const val = field && typeof field === 'object' ? (field.displayValue ?? field.value ?? '') : field;
        return val !== '' && val !== null && !(Array.isArray(val) && val.length === 0);
    }).map(([, field]) => field);
    const system = Object.fromEntries(Object.entries(data).filter(([key]) => key.startsWith('_')));
    return {
        ...item,
        data: fields,
        system_data: system,
        email: typeof data.email === 'string' ? data.email : (item.email || ''),
        from: guessSubmitter(data),
        opened: true,
    };
}

/* ---- Search and CSV of opened answers: the server can't read them, so the browser does it ---- */

const fold = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Whether every word of `search` is somewhere in the answers. */
export function answersMatch(data, search) {
    const words = fold(search).split(/\s+/).filter(Boolean);
    const text = fold(Object.entries(data)
        .filter(([key]) => !key.startsWith('_'))
        .map(([, value]) => stripTags(stringifyValue(value)))
        .join('\n'));
    return words.length > 0 && words.every((word) => text.includes(word));
}

/**
 * The answers as CSV columns, as build_export_row() makes them on the server.
 * @param {Object}   data
 * @param {Object}   labels      Column names of old plain fields: { name: 'Name', … }.
 * @param {Function} consentText (consent) => what is added to a consent answer as proof.
 */
export function exportFields(data, labels = {}, consentText = () => '') {
    const fields = {};
    for (const [key, field] of Object.entries(data)) {
        if (key.startsWith('_') || key === 'email') continue;
        const structured = field && typeof field === 'object' && !Array.isArray(field) && 'displayName' in field;
        if (structured && field.displayName === '') continue;
        let label = structured ? String(field.displayName) : (labels[key] || key);
        let value = stringifyValue(structured && !('displayValue' in field) ? field.value : field);
        if (structured && field.consent?.text_plain) value += consentText(field.consent);
        if (value === '') continue;
        if (Object.prototype.hasOwnProperty.call(fields, label)) label = `${label} (${key})`;
        fields[label] = value;
    }
    return { fields, email: stringifyValue(data.email) };
}

/** One cell: never a formula for the spreadsheet (as csv_safe() on the server), quoted when needed. */
export function csvCell(value) {
    let text = value === null || value === undefined ? '' : String(value);
    const number = /^\s*[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?\s*$/i.test(text);
    if (!number && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[",\s\\]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** @param {{meta: Array, fields: Object}[]} rows */
export function buildCsv(headers, rows) {
    const labels = [...new Set(rows.flatMap((row) => Object.keys(row.fields)))];
    const lines = [
        [...headers, ...labels],
        ...rows.map((row) => [...row.meta, ...labels.map((label) => (
            Object.prototype.hasOwnProperty.call(row.fields, label) ? row.fields[label] : ''
        ))]),
    ];
    // The BOM tells Excel the encoding.
    return `\uFEFF${lines.map((line) => line.map(csvCell).join(',')).join('\n')}\n`;
}
