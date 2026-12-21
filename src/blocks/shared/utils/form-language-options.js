/**
 * Helpers of the "Form language" setting (form-language.js), kept free of WordPress
 * packages so they can be unit-tested.
 */

/** Options for the language select: page language first; a saved one stays listed. */
export const languageOptions = (languages, current, pageLabel = 'Page language (default)') => {
    const options = [
        { label: pageLabel, value: '' },
        ...(languages || []).map((l) => ({ label: l.label, value: l.code })),
    ];
    if (current && !options.some((o) => o.value === current)) {
        options.push({ label: current, value: current });
    }
    return options;
};

/** Whether a synced pattern's content holds a CraftForms form. */
export const patternHasForm = (content) => typeof content === 'string' && content.includes('<!-- wp:craftforms/form');
