import { __ } from '@wordpress/i18n';

/**
 * Built-in PDF document tokens injected at generation time.
 *
 * These `pdf.*` tags are not form fields — they are added to the merge context
 * by the PDF generator (see includes/pdf/class-pdf-generator.php::with_pdf_tokens).
 * The Dynamic Data panel and the `{{` autocomplete have no other way to know
 * they exist, so we advertise them here for the PDF template editor.
 *
 *   - pdf.number       : the saved submission ID. Populated whenever the PDF is
 *                        attached to a submission (Save Submission action) — so
 *                        it is available in the FREE version.
 *   - pdf.generated_at : server date/time the PDF was rendered. Always present.
 *   - pdf.order_id     : the related order ID — either a WooCommerce order or a
 *                        CraftForms Catalog order. Premium only.
 */
export const PDF_DOCUMENT_TAGS = [
    {
        value: '{{pdf.number}}',
        label: __('Submission ID', 'craftforms'),
        fieldName: 'pdf.number',
        category: 'pdf',
        premium: false,
    },
    {
        value: '{{pdf.generated_at}}',
        label: __('Generated date/time', 'craftforms'),
        fieldName: 'pdf.generated_at',
        category: 'pdf',
        premium: false,
    },
    {
        // Sequential number (e.g. INV-2026-0042) for the numbered roles — invoice,
        // proforma, credit note — allocated once per order and role (premium).
        value: '{{pdf.invoice_number}}',
        label: __('Document number (invoice, proforma, credit note)', 'craftforms'),
        fieldName: 'pdf.invoice_number',
        category: 'pdf',
        premium: true,
    },
    {
        value: '{{pdf.order_id}}',
        label: __('Order ID (WooCommerce or Catalog order)', 'craftforms'),
        fieldName: 'pdf.order_id',
        category: 'pdf',
        premium: true,
    },
];

/**
 * PDF tokens available in the current install — premium-only tokens are hidden
 * unless CraftForms premium is active (mirrors the wc-tags gating).
 *
 * @returns {Array} Filtered PDF document tags.
 */
export const getPdfDocumentTags = () => {
    const isPremium = !!window.craftformsBlocksData?.features;
    return PDF_DOCUMENT_TAGS.filter((tag) => !tag.premium || isPremium);
};
