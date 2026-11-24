// includes(needle, haystack) — kept identical to the server's
// Expression_Language_Provider::includes_value():
//  - list haystack → the needle is one of its items (compared as strings, as checkbox values are);
//  - text haystack → the text contains the needle;
//  - anything else → false. A checkbox group with nothing ticked has NO value yet (undefined), and a
//    throw here made every "show when ticked" condition fail open: the field showed on page load.
// A list given first — includes(list, value), the order the server used to expect — is accepted too.
export default function(context, needle, haystack) {
    if (Array.isArray(needle) && !Array.isArray(haystack)) {
        [needle, haystack] = [haystack, needle];
    }
    const isScalar = v => ['string', 'number', 'boolean'].includes(typeof v);
    if (Array.isArray(haystack)) {
        return isScalar(needle) && haystack.some(item => isScalar(item) && String(item) === String(needle));
    }
    if (typeof haystack === 'string' && isScalar(needle)) {
        return haystack.includes(String(needle));
    }
    return false;
}
