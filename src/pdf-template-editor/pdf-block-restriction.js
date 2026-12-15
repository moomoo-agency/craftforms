/**
 * PDF Template Block Restrictions
 *
 * Limits the inserter in the PDF template editor to PDF-safe blocks. This is the
 * only editor where craftforms/qr-barcode is offered — the email and form
 * editors don't list it, so it stays PDF-only. Tables/columns are allowed here
 * (unlike email) because Dompdf renders CSS tables reliably and starters use
 * them for invoice line items.
 *
 * @package CraftForms
 */
(function (wp) {
    const { addFilter } = wp.hooks;
    const { dispatch } = wp.data;

    const ALLOWED_BLOCKS = [
        'core/paragraph',
        'core/heading',
        'core/image',
        'core/button',
        'core/buttons',
        'core/list',
        'core/list-item',
        'core/separator',
        'core/spacer',
        'core/group',
        'core/columns',
        'core/column',
        'core/table',
        'core/media-text',
        'core/quote',
        'craftforms/qr-barcode',
        'craftforms/page-break',
        'craftforms/all-form-data',
        'craftforms/order-items',
        'craftforms/payment-details',
    ].concat(
        // More blocks a PRO package adds (Custom HTML), printed before this file.
        Array.isArray(window.craftformsPdfExtraBlocks) ? window.craftformsPdfExtraBlocks : []
    );

    addFilter(
        'blocks.registerBlockType',
        'craftforms/pdf-block-restrictions',
        function (settings, name) {
            if (ALLOWED_BLOCKS.includes(name)) {
                return settings;
            }
            return {
                ...settings,
                supports: {
                    ...settings.supports,
                    inserter: false,
                },
            };
        }
    );

    wp.domReady(function () {
        dispatch('core/notices').createInfoNotice(
            'Only PDF-safe blocks are available in PDF templates.',
            { isDismissible: true, type: 'snackbar' }
        );
    });
})(window.wp);
