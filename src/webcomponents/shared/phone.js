/**
 * Phone number logic for the phone field (<craftforms-phone>): which country a
 * typed number belongs to, international form, validation. No DOM here.
 *
 * Data: shared/phone-data.js, generated from libphonenumber metadata by
 * bin/build-phone-data.mjs. The same table is used on the server
 * (includes/class-phone-field.php), so both sides accept the same numbers.
 */
import { COUNTRIES, MAIN_REGION, PREFIXES } from './phone-data';

const BY_ISO = {};
COUNTRIES.forEach(([iso, dial, pattern, lengths, nationalPrefix]) => {
    BY_ISO[iso] = { iso, dial, pattern, lengths, nationalPrefix, regex: null };
});

// Regions that some national-number prefix points to, per shared dial code.
const MAPPED = {};
Object.entries(PREFIXES).forEach(([dial, map]) => {
    MAPPED[dial] = new Set(Object.values(map));
});

export function getCountry(iso) {
    return BY_ISO[String(iso || '').toUpperCase()] || null;
}

export function getCountries() {
    return COUNTRIES.map(row => BY_ISO[row[0]]);
}

/** "+380 (67) 123-45-67" → "+380671234567"; keeps a leading "+", "00" counts as "+". */
export function cleanNumber(raw) {
    const s = String(raw || '').trim();
    const digits = s.replace(/\D/g, '');
    if (s.startsWith('+')) return '+' + digits;
    if (s.startsWith('00')) return '+' + digits.slice(2);
    return digits;
}

/** "+380671234567" → { dial: '380', national: '671234567' } or null. */
export function splitDialCode(international) {
    const digits = String(international || '').replace(/^\+/, '');
    for (let len = 3; len >= 1; len--) {
        const dial = digits.slice(0, len);
        if (dial.length === len && MAIN_REGION[dial]) {
            return { dial, national: digits.slice(len) };
        }
    }
    return null;
}

function regionByPrefix(dial, national) {
    const map = PREFIXES[dial];
    if (!map) return null;
    for (let len = Math.min(4, national.length); len >= 0; len--) {
        const hit = map[national.slice(0, len)];
        if (hit) return hit;
    }
    return null;
}

/**
 * The country a number belongs to. `current` is the country picked now: it is kept
 * while the number doesn't say otherwise (+1 with Canada picked stays Canada until
 * the area code is a US one).
 */
export function detectCountry(dial, national, current) {
    const cur = getCountry(current);
    const byPrefix = regionByPrefix(dial, national);
    if (byPrefix) return byPrefix;
    if (cur && cur.dial === dial) {
        // Too short to tell, or a region the prefix table can't single out.
        if (national.length < 3 || !(MAPPED[dial] && MAPPED[dial].has(cur.iso))) return cur.iso;
    }
    return MAIN_REGION[dial] || null;
}

/**
 * Parse what the visitor typed.
 * "+38067…" → international; "067…" → national for `current` (national prefix 0/8/1 dropped).
 *
 * @return {{ iso: string|null, dial: string, national: string, e164: string }}
 */
export function parsePhone(raw, current) {
    const clean = cleanNumber(raw);
    if (clean.startsWith('+')) {
        const split = splitDialCode(clean);
        if (!split) return { iso: null, dial: '', national: clean.slice(1), e164: clean };
        const iso = detectCountry(split.dial, split.national, current);
        return { iso, dial: split.dial, national: split.national, e164: '+' + split.dial + split.national };
    }
    const country = getCountry(current);
    if (!country) return { iso: null, dial: '', national: clean, e164: clean };
    let national = clean;
    if (country.nationalPrefix && national.startsWith(country.nationalPrefix)) {
        national = national.slice(country.nationalPrefix.length);
    }
    const iso = detectCountry(country.dial, national, country.iso);
    return { iso, dial: country.dial, national, e164: national ? '+' + country.dial + national : '' };
}

/** A complete number that is possible for its country (length + national pattern). */
export function isValidPhone(parsed) {
    const country = getCountry(parsed && parsed.iso);
    if (!country || !parsed.national || country.dial !== parsed.dial) return false;
    if (country.lengths.length && !country.lengths.includes(parsed.national.length)) return false;
    if (!country.regex) country.regex = new RegExp('^(?:' + country.pattern + ')$');
    return country.regex.test(parsed.national);
}

/**
 * "+380 067…": a national prefix typed after the dial code. Dropped when that makes
 * the number valid (and only then: in Italy the 0 belongs to the number).
 */
export function fixNationalPrefix(parsed) {
    const country = getCountry(parsed && parsed.iso);
    if (!country || !country.nationalPrefix || isValidPhone(parsed)) return parsed;
    if (!parsed.national.startsWith(country.nationalPrefix)) return parsed;
    const national = parsed.national.slice(country.nationalPrefix.length);
    const fixed = { ...parsed, national, e164: '+' + parsed.dial + national };
    return isValidPhone(fixed) ? fixed : parsed;
}

/** "+380 671234567" — the shape kept in the input: dial code, a space, the rest. */
export function formatInternational(parsed) {
    if (!parsed || !parsed.dial) return parsed ? parsed.e164 : '';
    return '+' + parsed.dial + (parsed.national ? ' ' + parsed.national : ' ');
}

/**
 * Default country from the browser's languages ("uk-UA" → UA, "fr" → FR via
 * Intl.Locale maximize), then the site locale. Nothing is sent anywhere.
 */
export function countryFromLocales(locales, allowed = null) {
    const ok = iso => iso && getCountry(iso) && (!allowed || !allowed.length || allowed.includes(iso));
    for (const tag of locales || []) {
        if (!tag) continue;
        try {
            const loc = new Intl.Locale(String(tag).replace('_', '-'));
            const region = loc.region || (loc.maximize ? loc.maximize().region : undefined);
            if (ok(region)) return region;
        } catch (e) {
            // not a valid language tag
        }
    }
    return null;
}
