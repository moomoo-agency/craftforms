/**
 * Email typo suggestion (2.6.3): "ada@gmial.com" → "Did you mean ada@gmail.com?".
 * In the browser only, no network. Loaded by craftforms-form.js only when the form has
 * an Email field with "Suggest a fix for typos" (data-cf-email-suggest on the field,
 * whose value is the translated "Did you mean %s?").
 */

// Common mailbox domains. A domain in this list is never "corrected".
export const DOMAINS = [
    'gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.co.uk', 'yahoo.fr', 'yahoo.de', 'yahoo.es', 'yahoo.it',
    'hotmail.com', 'hotmail.co.uk', 'hotmail.fr', 'hotmail.de', 'hotmail.it', 'hotmail.es',
    'outlook.com', 'outlook.de', 'outlook.fr', 'live.com', 'live.co.uk', 'live.fr', 'msn.com',
    'icloud.com', 'me.com', 'mac.com', 'aol.com', 'mail.com', 'email.com', 'gmx.de', 'gmx.net', 'gmx.ch', 'gmx.com',
    'web.de', 't-online.de', 'freenet.de', 'orange.fr', 'free.fr', 'laposte.net', 'sfr.fr', 'wanadoo.fr',
    'libero.it', 'virgilio.it', 'ukr.net', 'i.ua', 'meta.ua', 'proton.me', 'protonmail.com', 'pm.me',
    'yandex.ru', 'yandex.com', 'mail.ru', 'bk.ru', 'inbox.ru', 'list.ru', 'rambler.ru',
    'btinternet.com', 'sky.com', 'virginmedia.com', 'talktalk.net', 'ntlworld.com',
    'comcast.net', 'verizon.net', 'att.net', 'sbcglobal.net', 'bellsouth.net', 'cox.net',
    'zoho.com', 'yahoo.ca', 'shaw.ca', 'rogers.com', 'bigpond.com', 'optusnet.com.au',
    'seznam.cz', 'wp.pl', 'o2.pl', 'onet.pl', 'interia.pl', 'telenet.be', 'skynet.be', 'ziggo.nl', 'kpnmail.nl',
    'qq.com', '163.com', 'naver.com', 'hanmail.net', 'tutanota.com', 'fastmail.com', 'hey.com',
];

// Top-level domains people mean, and the typos they make of them.
const TLD_FIXES = {
    con: 'com', cmo: 'com', ocm: 'com', vom: 'com', xom: 'com', comm: 'com', cim: 'com', coom: 'com', om: 'com', co: 'com',
    nte: 'net', ner: 'net', nett: 'net', ent: 'net',
    ogr: 'org', prg: 'org', orgg: 'org',
    'co.ul': 'co.uk', 'co.uj': 'co.uk', 'co.ik': 'co.uk', 'couk': 'co.uk', 'uk.co': 'co.uk',
    dee: 'de', ed: 'de', rf: 'fr', fe: 'fr',
    // Real country TLDs that are mostly typos of .com on a mailbox domain (icloud.cm).
    cm: 'com',
};

/** Damerau (adjacent swap = 1) distance between two short strings. */
function editDistance(a, b) {
    const d = [];
    for (let i = 0; i <= a.length; i++) {
        d[i] = [i];
    }
    for (let j = 0; j <= b.length; j++) {
        d[0][j] = j;
    }
    for (let i = 1; i <= a.length; i++) {
        for (let j = 1; j <= b.length; j++) {
            const cost = a[i - 1] === b[j - 1] ? 0 : 1;
            d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
                d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
            }
        }
    }
    return d[a.length][b.length];
}

/**
 * The address the visitor probably meant, or null.
 *
 * @param {string} email
 * @param {string[]} [domains]
 * @returns {string|null}
 */
export function suggestEmail(email, domains = DOMAINS) {
    if (typeof email !== 'string') return null;
    const value = email.trim();
    const at = value.lastIndexOf('@');
    if (at < 1 || at === value.length - 1) return null;
    const local = value.slice(0, at);
    const domain = value.slice(at + 1).toLowerCase();
    if (domains.includes(domain)) return null;

    // 1. A close match to a common domain (distance ≤ 2, ≤ 1 for domains under 9 letters).
    let best = null;
    let bestDist = Infinity;
    for (const known of domains) {
        if (Math.abs(known.length - domain.length) > 2) continue;
        // Short domains (me.com, i.ua) only for a changed or swapped letter: "ame.com" is a real company.
        if (known.length <= 6 && known.length !== domain.length) continue;
        const dist = editDistance(domain, known);
        const limit = known.length >= 9 ? 2 : 1;
        if (dist <= limit && dist < bestDist) {
            best = known;
            bestDist = dist;
        }
    }
    // A real domain of the same provider family that differs only in its country
    // part (gmx.at, yahoo.co.jp) is left alone: only the TLD differs and the TLD is real.
    if (best) {
        const name = (d) => d.split('.')[0];
        const tldOf = (d) => d.slice(d.indexOf('.') + 1);
        const sameName = name(best) === name(domain);
        const tld = tldOf(domain);
        if (sameName && tld !== tldOf(best) && !TLD_FIXES[tld] && /^[a-z]{2,3}(\.[a-z]{2})?$/.test(tld)) {
            best = null;
        }
    }
    if (best) return `${local}@${best}`;

    // 2. A typo in the top-level domain of any domain: example.con → example.com.
    const dot = domain.indexOf('.');
    if (dot > 0) {
        const name = domain.slice(0, dot);
        const tld = domain.slice(dot + 1);
        // Only TLD typos that are not real TLDs (".co" is real, but "gmail.co" is caught above).
        if (TLD_FIXES[tld] && !['co', 'om', 'ed', 'cm'].includes(tld)) {
            return `${local}@${name}.${TLD_FIXES[tld]}`;
        }
    }
    return null;
}

/**
 * Shows the suggestion under each Email field of `root` that asks for it.
 *
 * @param {HTMLElement} root The form element.
 */
export function attachEmailSuggest(root) {
    root.querySelectorAll('[data-cf-email-suggest] input[type="email"]').forEach((input) => {
        if (input.dataset.cfSuggestBound) return;
        input.dataset.cfSuggestBound = '1';
        const wrap = input.closest('[data-cf-email-suggest]');
        const template = wrap.getAttribute('data-cf-email-suggest');
        const text = template && template !== '1' ? template : 'Did you mean %s?';
        let box = null;
        const clear = () => {
            if (box) {
                box.remove();
                box = null;
            }
        };
        const show = () => {
            const suggestion = suggestEmail(input.value);
            clear();
            if (!suggestion) return;
            box = document.createElement('p');
            box.className = 'cf-email-suggest';
            box.setAttribute('role', 'status');
            const [before, after = ''] = text.split('%s');
            const link = document.createElement('button');
            link.type = 'button';
            link.className = 'cf-email-suggest__fix';
            link.textContent = suggestion;
            link.addEventListener('click', () => {
                input.value = suggestion;
                input.dispatchEvent(new Event('input', { bubbles: true }));
                input.dispatchEvent(new Event('change', { bubbles: true }));
                clear();
                input.focus();
            });
            box.append(document.createTextNode(before), link, document.createTextNode(after));
            input.insertAdjacentElement('afterend', box);
        };
        input.addEventListener('blur', show);
        input.addEventListener('input', clear);
    });
}
