import { addFilter } from '@wordpress/hooks';

const { postType } = window.craftformsPatternFilterData || {};
const isEmailOrPdfEditor = postType === 'craftforms_email' || postType === 'craftforms_pdf';

// Only hide blocks if we're NOT on craftforms_form post type
if (postType !== 'craftforms_form') {
    // Blocks that are standalone and should be insertable on any page type
    // (a widget someone might embed on an arbitrary page/post, not just a
    // form).
    const standaloneBlocks = ['craftforms/order-summary', 'craftforms/account', 'craftforms/catalog-search', 'craftforms/catalog-listing'];
    // Blocks with their OWN, more specific visibility rule below (or in
    // email-block-restriction.js / pdf-block-restriction.js) — exempted here
    // so this generic filter doesn't fight with that more specific one over
    // the same `inserter` property.
    const handledElsewhere = ['craftforms/all-form-data', 'craftforms/order-items', 'craftforms/payment-details', 'craftforms/qr-barcode'];

    addFilter(
        'blocks.registerBlockType',
        'craftforms/hide-blocks-from-inserter',
        (settings, name) => {
            if (name.includes('craftforms/') && !standaloneBlocks.includes(name) && !handledElsewhere.includes(name)) {
                return {
                    ...settings,
                    supports: {
                        ...settings.supports,
                        inserter: false
                    }
                };
            }
            return settings;
        }
    );
}

// craftforms/all-form-data (and craftforms/order-items, whose
// {{order_items …}} token resolves the same way) only makes sense inside the email/PDF template
// editors — its {{all_fields.*}} tokens resolve against the submit-action
// (email) / PDF-generation context, never a live page view, and not even
// inside a plain craftforms_form (see the block's own description: "won't
// resolve inside a regular form"). Hide it everywhere else — including the
// craftforms_form editor, which the filter above deliberately leaves alone —
// so this runs unconditionally as its own filter regardless of post type.
const EMAIL_PDF_ONLY_BLOCKS = ['craftforms/all-form-data', 'craftforms/order-items', 'craftforms/payment-details'];
if (!isEmailOrPdfEditor) {
    addFilter(
        'blocks.registerBlockType',
        'craftforms/hide-all-form-data-outside-email-pdf',
        (settings, name) => {
            if (!EMAIL_PDF_ONLY_BLOCKS.includes(name)) return settings;
            return {
                ...settings,
                supports: { ...settings.supports, inserter: false },
            };
        }
    );
}

// craftforms/qr-barcode is drawn only when a PDF is generated (its front-end
// render outputs nothing), so offer it in the PDF template editor alone —
// pdf-block-restriction.js allows it there. Like the rule above, this one also
// covers the craftforms_form editor, which the first filter leaves alone.
const PDF_ONLY_BLOCKS = ['craftforms/qr-barcode'];
if (postType !== 'craftforms_pdf') {
    addFilter(
        'blocks.registerBlockType',
        'craftforms/hide-pdf-only-blocks',
        (settings, name) => {
            if (!PDF_ONLY_BLOCKS.includes(name)) return settings;
            return {
                ...settings,
                supports: { ...settings.supports, inserter: false },
            };
        }
    );
}
