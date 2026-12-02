import { select } from '@wordpress/data';

const BLOCK = 'craftforms/consent-field';

/**
 * The block's name, unless an earlier Consent block in the document already uses it
 * (a duplicated block, a form saved before 2.4.10 with several "consent"): then the
 * first free one of consent, consent_2, consent_3… Field names are unique per form;
 * with every Consent box called "consent" only the first could be picked in Field
 * Conditions, and their answers overwrote each other. The first box keeps its name,
 * so conditions already written for it still work.
 */
export function freeConsentName(clientId, current) {
    const store = select('core/block-editor');
    const ids = store.getClientIdsWithDescendants().filter((id) => store.getBlockName(id) === BLOCK);
    const nameOf = (id) => store.getBlockAttributes(id)?.name;
    const own = ids.indexOf(clientId);
    const earlier = new Set(ids.slice(0, own < 0 ? ids.length : own).map(nameOf).filter(Boolean));
    if (current && !earlier.has(current)) {
        return current;
    }
    const taken = new Set(ids.filter((id) => id !== clientId).map(nameOf).filter(Boolean));
    let name = 'consent';
    for (let n = 2; taken.has(name); n++) {
        name = `consent_${n}`;
    }
    return name;
}
