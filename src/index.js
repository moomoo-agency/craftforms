// Before any block registers: marks locked PRO blocks.
import './blocks/shared/pro-title-filter';
// Before any block registers: adds the cfShowIf attribute to every block type.
import './blocks/shared/show-if-block';
// Blocks with their own Block spacing keep it against the form's Spacing.
import './blocks/shared/own-gap';
import './blocks/shared/form-language';
import './blocks/form';
import './blocks/select';
import './blocks/select-field';
import './blocks/radio-field';
import './blocks/radio-option';
import './blocks/checkboxes-field';
import './blocks/checkbox-option';
import './blocks/choice-label';
import './blocks/options-group';
import './blocks/text-input';
import './blocks/text-input-field';
import './blocks/textarea';
import './blocks/textarea-field';
import './blocks/signature';
import './blocks/signature-field';
import './blocks/consent-field';
import './blocks/steps';
import './blocks/step';
import './blocks/section';
import './blocks/step-progress';
import './blocks/confirmation';
import './blocks/submit-button';
import './blocks/label';
import './blocks/form-error';
import './blocks/notification';
import './blocks/infoblock';
// PRO blocks: locked stand-ins here; the real ones are in build/pro/editor.js (PRO only).
import './blocks/shared/locked-pro-blocks';
import './blocks/product-image';
import './blocks/all-form-data';
import './blocks/qr-barcode';
import './blocks/page-break';
import './blocks/shared/field-layout-guard';
import './blocks/shared/help-popup-panel';
import './blocks/shared/show-if-format';

// Import WordPress dependencies for autocomplete
import { addFilter } from '@wordpress/hooks';
import { select } from '@wordpress/data';
import {
    discoverFormFields,
    generateDynamicTagOptions,
    generateSiteTagOptions,
    generateSmartVariableTagOptions
} from './blocks/shared/utils/field-discovery';
import { isInsideInfoBlock, isInsideDynamicLabel, isInsideConfirmation } from './blocks/shared/utils/infoblock-detection';
import { isWcTagsEnabled, WC_INFOBLOCK_TAGS } from './blocks/shared/utils/wc-tags';
import { getPdfDocumentTags } from './blocks/shared/utils/pdf-tags';
import { getServerTokenGroups, getEmailSystemTokenGroup, getWcOrderTokenGroup, flattenTokenGroups } from './blocks/shared/utils/dynamic-data-tokens';

// Date + Submission/Order (submission.id, order.id, catalog.title, catalog.id)
// tokens for the email template body's {{ autocomplete — same source as the
// Email Subject/Recipient picker (dynamic-data-tokens.js), so the two
// surfaces stay in sync instead of drifting. Computed once at module load
// like EMAIL_TOKEN_GROUPS in email-template-editor.js; window.craftformsBlocksData
// is set by this same 'craftforms-blocks' bundle's own localized data, which
// runs before this module's top-level code (inline script precedes <script src>).
const EMAIL_BODY_EXTRA_TAGS = flattenTokenGroups([
    ...getServerTokenGroups(['date']),
    getEmailSystemTokenGroup(!!window.craftformsBlocksData?.features),
    getWcOrderTokenGroup(),
].filter(Boolean));

// WooCommerce order tokens for PDF templates (invoices, packing slips) — filled when
// a flow's WooCommerce-order step generates the PDF.
const PDF_ORDER_TAGS = flattenTokenGroups([getWcOrderTokenGroup()].filter(Boolean));

/**
 * Add dynamic tags completer to WordPress autocomplete
 * This function is called by WordPress when the autocomplete is triggered
 *
 * @param {Array} completers - Existing completers
 * @param {string} blockName - Name of the block where autocomplete is triggered
 * @returns {Array} Updated completers array with our custom completer
 */
function addDynamicTagsCompleter(completers, blockName) {
    const postType = select('core/editor')?.getCurrentPostType();

    // Skip non-CraftForms post types
    if (postType !== 'craftforms_form' && postType !== 'craftforms_email' && postType !== 'craftforms_pdf') {
        return completers;
    }

    // craftforms_email: site tags, email tags (if available), and the
    // Date + Submission/Order tokens the Subject/Recipient picker also offers
    // — previously missing here entirely, so {{catalog.title}}/{{order.id}}/
    // etc. couldn't be inserted into the template body via autocomplete.
    if (postType === 'craftforms_email') {
        return [...completers, {
            name: 'craftforms-email-tags',
            triggerPrefix: '{{',
            options: () => {
                const siteTags = generateSiteTagOptions();
                const emailTags = window.craftformsEmailTags || [];
                return [...siteTags, ...emailTags, ...EMAIL_BODY_EXTRA_TAGS];
            },
            getOptionLabel: (option) => option.label,
            getOptionKeywords: (option) => [option.fieldName, option.label, option.category],
            getOptionCompletion: (option) => option.value
        }];
    }

    // craftforms_pdf: built-in pdf.* document tokens, plus site tags and the
    // linked form's email.* tags (populated by the Dynamic Data panel once a
    // form is selected — same global the email editor uses).
    if (postType === 'craftforms_pdf') {
        return [...completers, {
            name: 'craftforms-pdf-tags',
            triggerPrefix: '{{',
            options: () => {
                const siteTags = generateSiteTagOptions();
                const emailTags = window.craftformsEmailTags || [];
                return [...getPdfDocumentTags(), ...siteTags, ...emailTags, ...PDF_ORDER_TAGS];
            },
            getOptionLabel: (option) => option.label,
            getOptionKeywords: (option) => [option.fieldName, option.label, option.category],
            getOptionCompletion: (option) => option.value
        }];
    }

    // craftforms_form: show field tags inside an InfoBlock or a dynamic label
    // (field/choice label — those blocks resolve the same live tokens).
    return [...completers, {
        name: 'craftforms-dynamic-tags',
        triggerPrefix: '{{',
        options: () => {
            const inConfirmation = isInsideConfirmation();
            if (!inConfirmation && !isInsideInfoBlock() && !isInsideDynamicLabel()) return []; // Empty = no menu
            const fields = discoverFormFields();
            const fieldOptions = generateDynamicTagOptions(fields);

            // Add smart variables from form meta
            const meta = select('core/editor')?.getEditedPostAttribute('meta');
            let transformations = [];
            let formData = null;
            if (meta?._craftforms_form_meta) {
                try {
                    formData = typeof meta._craftforms_form_meta === 'string'
                        ? JSON.parse(meta._craftforms_form_meta)
                        : meta._craftforms_form_meta;
                    transformations = formData.transformations || [];
                } catch (e) {}
            }
            const smartVarOptions = generateSmartVariableTagOptions(transformations);

            // Add {{form.price}} and {{form.currency}} if a formula is configured (Pro)
            const priceOption = formData?.formula
                ? [
                    { value: '{{form.price}}',    label: 'Price (calculated)',  fieldName: 'form.price',    category: 'form' },
                    { value: '{{form.currency}}',  label: 'Currency',            fieldName: 'form.currency', category: 'form' },
                    { value: '{{form.price_incl_tax}}', label: 'Price incl. tax', fieldName: 'form.price_incl_tax', category: 'form' },
                    { value: '{{form.price_excl_tax}}', label: 'Price excl. tax', fieldName: 'form.price_excl_tax', category: 'form' },
                    { value: '{{form.tax_amount}}',     label: 'Tax amount',      fieldName: 'form.tax_amount',     category: 'form' },
                    { value: '{{form.price_suffix}}',   label: 'Price suffix (WC)', fieldName: 'form.price_suffix', category: 'form' },
                  ]
                : [];

            // WooCommerce smart variables (wc_price/wc_sku/wc_stock) — injected at
            // render on the product page; advertise them when WC + premium are active.
            const wcOptions = isWcTagsEnabled() ? WC_INFOBLOCK_TAGS : [];

            // The confirmation is rendered after the submit, with the emails' tags:
            // submitted answers and smart variables plus submission/order/date.
            if (inConfirmation) {
                return [...smartVarOptions, ...fieldOptions, ...EMAIL_BODY_EXTRA_TAGS];
            }

            return [...priceOption, ...wcOptions, ...smartVarOptions, ...fieldOptions];
        },
        getOptionLabel: (option) => option.label,
        getOptionKeywords: (option) => [option.fieldName, option.label, option.category],
        getOptionCompletion: (option) => option.value
    }];
}

// Register the completer with WordPress
// Defensive check to ensure hooks API is available
if (typeof addFilter === 'function') {
    addFilter(
        'editor.Autocomplete.completers',
        'craftforms/dynamic-tags-completer',
        addDynamicTagsCompleter
    );
} else {
    console.error('CraftForms: wp-hooks not available, autocomplete will not work');
}
