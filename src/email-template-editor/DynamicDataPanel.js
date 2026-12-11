import { SelectControl, Spinner } from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import { useState, useEffect, useCallback } from '@wordpress/element';
import { useSelect, useDispatch, select, dispatch } from '@wordpress/data';
import { createBlock, parse } from '@wordpress/blocks';
import apiFetch from '@wordpress/api-fetch';
import { generateEmailTagOptions, generateSiteTagOptions, extractFieldsFromRawContent } from '../blocks/shared/utils/field-discovery';
import { getPdfDocumentTags } from '../blocks/shared/utils/pdf-tags';
import { getEmailSystemTokenGroup } from '../blocks/shared/utils/dynamic-data-tokens';
import TokenList from '../shared/token-list';
import useTemplateForm from '../shared/use-template-form';
import { collectFormFields } from '../blocks/shared/utils/use-form-fields-in-document';

/**
 * Tags offered for one form field. Uses the canonical {{field.*}} namespace
 * (shared with InfoBlocks); the server still resolves older {{email.*}} tags.
 */
const fieldTags = (fieldName, fieldMeta) => {
    const label = fieldMeta.label || fieldName;
    const type = fieldMeta.type || '';

    if (type.includes('booking-datepicker-field')) {
        const subTagDefs = {
            'day-based':        [['checkin', 'Check-in'], ['checkout', 'Check-out']],
            'single-date':      [['date', 'Date']],
            'fixed-slots':      [['date', 'Date'], ['time', 'Time Slot']],
            'flexible-range':   [['date', 'Start Date'], ['time', 'Start Time'], ['end_date', 'End Date'], ['end_time', 'End Time']],
            'continuous-range': [['date', 'Date'], ['start', 'Start Time'], ['end', 'End Time'], ['count', 'Slots Booked']],
        };
        const defs = subTagDefs[fieldMeta.bookingType || 'day-based'] || subTagDefs['day-based'];
        return defs.map(([sub, subLabel]) => ({ value: `{{field.${fieldName}.${sub}}}`, label: `${label} — ${subLabel}` }));
    }
    if (type === 'generated-image') {
        return [
            { value: `{{field.${fieldName}.image_url}}`, label: `${label} — ${__('image URL (Image block → Insert from URL)', 'craftforms')}` },
            { value: `{{field.${fieldName}.url}}`, label: `${label} — ${__('download link', 'craftforms')}` },
        ];
    }
    if (type.includes('signature-field')) {
        return [
            { value: `{{field.${fieldName}.image_url}}`, label: `${label} — ${__('signature image URL (Image block → Insert from URL)', 'craftforms')}` },
            { value: `{{field.${fieldName}}}`, label: `${label} — ${__('“Signed” if signed', 'craftforms')}` },
        ];
    }
    if (type.includes('file-field')) {
        return [
            { value: `{{field.${fieldName}}}`, label: `${label} — ${__('file name(s)', 'craftforms')}` },
            { value: `{{field.${fieldName}.image_url}}`, label: `${label} — ${__('image URL (Image block → Insert from URL; 2nd file: .2.image_url)', 'craftforms')}` },
            { value: `{{field.${fieldName}.url}}`, label: `${label} — ${__('download link', 'craftforms')}` },
            { value: `{{field.${fieldName}.links}}`, label: `${label} — ${__('download links for all files', 'craftforms')}` },
        ];
    }
    return [{ value: `{{field.${fieldName}}}`, label }];
};

/**
 * Add an All Form Data block after the selected block (replacing it when it's an
 * empty paragraph), or at the end of the template. A block rather than a raw
 * {{all_fields.table}} tag: the tag expands to a whole <table>/<ul>, which would
 * be invalid inside a paragraph — the block keeps it in a placeholder of its own.
 *
 * @param {string} format table | list | paragraphs
 * @return {boolean}
 */
const insertAllFormDataBlock = (format) => {
    const editor = select('core/block-editor');
    const { insertBlocks, replaceBlock } = dispatch('core/block-editor');
    const block = createBlock('craftforms/all-form-data', { format });
    const selectedId = editor.getSelectedBlockClientId();

    if (!selectedId) {
        insertBlocks(block);
        return true;
    }
    const selected = editor.getBlock(selectedId);
    if (selected?.name === 'core/paragraph' && !String(selected.attributes?.content ?? '').trim()) {
        replaceBlock(selectedId, block);
        return true;
    }
    const rootId = editor.getBlockRootClientId(selectedId);
    insertBlocks(block, editor.getBlockIndex(selectedId) + 1, rootId || undefined);
    return true;
};

const ALL_FIELDS_FORMATS = [
    ['table', () => __('Table', 'craftforms')],
    ['list', () => __('Bulleted list', 'craftforms')],
    ['paragraphs', () => __('Paragraphs', 'craftforms')],
];

/**
 * DynamicDataPanel Component
 *
 * Shows the tags an email or PDF template can use, for the form that sends it,
 * and inserts them at the caret in the canvas.
 */
const DynamicDataPanel = ({ metaKey = '_craftforms_linked_form_id' } = {}) => {
    const [forms, setForms] = useState([]);
    const [isLoadingForms, setIsLoadingForms] = useState(true);
    const [fields, setFields] = useState({});
    const [exposedVars, setExposedVars] = useState([]);
    const [isLoadingFields, setIsLoadingFields] = useState(false);

    const isPro = !!window.craftformsBlocksData?.features;

    // Detect the PDF template editor so we can surface the built-in pdf.* tokens.
    const isPdfEditor = useSelect(
        (select) => select('core/editor')?.getCurrentPostType() === 'craftforms_pdf',
        []
    );

    const { formId: selectedFormId, linkedFormId, forms: usingForms, isLoading: isDetecting } =
        useTemplateForm(isPdfEditor ? 'pdf' : 'email', metaKey);

    const { editPost } = useDispatch('core/editor');

    const setSelectedFormId = useCallback((value) => {
        editPost({ meta: { [metaKey]: value } });
    }, [editPost, metaKey]);

    // Fetch forms on component mount
    useEffect(() => {
        setIsLoadingForms(true);
        apiFetch({ path: '/wp/v2/craftforms_form?per_page=100' })
            .then((fetchedForms) => {
                setForms(fetchedForms);
                setIsLoadingForms(false);
            })
            .catch(() => {
                setForms([]);
                setIsLoadingForms(false);
            });
    }, []);

    // Fetch form content and extract fields when a form is known
    useEffect(() => {
        if (!selectedFormId) {
            setFields({});
            setExposedVars([]);
            window.craftformsEmailTags = [];
            window.craftformsConditionFields = [];
            window.craftformsConditionVars = [];
            return;
        }

        setIsLoadingFields(true);
        apiFetch({ path: `/wp/v2/craftforms_form/${selectedFormId}?context=edit` })
            .then((form) => {
                const rawContent = form.content?.raw || '';
                const extractedFields = extractFieldsFromRawContent(rawContent, { includeGeneratedImages: true });
                setFields(extractedFields);

                let formMetaData = form.meta?._craftforms_form_meta || {};
                if (typeof formMetaData === 'string') {
                    try { formMetaData = JSON.parse(formMetaData); } catch (e) { formMetaData = {}; }
                }
                const exposed = (formMetaData.transformations || []).filter((t) => t.expose);
                setExposedVars(exposed);

                // Autocomplete ({{ in the canvas): price first (PRO only), then smart vars, then fields.
                const priceTags = isPro
                    ? [
                        { value: '{{form.priceFormatted}}', label: __('Price', 'craftforms'), fieldName: 'form.priceFormatted', category: 'email' },
                        { value: '{{form.currency}}', label: __('Currency', 'craftforms'), fieldName: 'form.currency', category: 'email' },
                    ]
                    : [];
                const smartVarTags = exposed.map((t) => ({
                    value: `{{field.${t.name}}}`,
                    label: t.name,
                    fieldName: `field.${t.name}`,
                    category: 'email',
                }));
                window.craftformsEmailTags = [...priceTags, ...smartVarTags, ...generateEmailTagOptions(extractedFields)];
                // Fields + smart variables for the "Show if…" condition builder (shared/show-if-format.js).
                window.craftformsConditionFields = collectFormFields(parse(rawContent));
                window.craftformsConditionVars = formMetaData.transformations || [];
                setIsLoadingFields(false);
            })
            .catch(() => {
                setFields({});
                setExposedVars([]);
                window.craftformsEmailTags = [];
                setIsLoadingFields(false);
            });
    }, [selectedFormId, isPro]);

    const formOptions = [
        ...(selectedFormId ? [] : [{ label: __('-- Select a form --', 'craftforms'), value: '' }]),
        ...forms.map((form) => ({
            label: form.title.rendered || __('(Untitled)', 'craftforms'),
            value: form.id.toString(),
        })),
    ];

    const detected = !linkedFormId && selectedFormId && usingForms.some((f) => String(f.id) === selectedFormId);

    const groups = [];
    if (isPdfEditor) {
        groups.push({
            key: 'pdf',
            label: __('PDF Document', 'craftforms'),
            tokens: getPdfDocumentTags().map((t) => ({ value: t.value, label: t.label })),
            note: __('“Submission ID” resolves when the PDF is attached to a saved submission. “Order ID” only resolves when the PDF is tied to a WooCommerce or Catalog order.', 'craftforms'),
        });
    }
    if (selectedFormId && !isLoadingFields) {
        groups.push({
            key: 'all_fields',
            label: __('All submitted fields', 'craftforms'),
            tokens: ALL_FIELDS_FORMATS.map(([format, label]) => ({
                value: `{{all_fields.${format}}}`,
                label: label(),
                code: __('All Form Data block', 'craftforms'),
                insert: () => insertAllFormDataBlock(format),
            })),
            note: __('Adds the All Form Data block: every filled-in field with its name and value. Empty fields are skipped. Change the format later in the block settings.', 'craftforms'),
        });
        groups.push({
            key: 'fields',
            label: __('Form Field Tags', 'craftforms'),
            tokens: Object.entries(fields).flatMap(([name, meta]) => fieldTags(name, meta)),
        });
        groups.push({
            key: 'smartvars',
            label: __('Smart Variables', 'craftforms'),
            tokens: exposedVars.map((t) => ({ value: `{{field.${t.name}}}`, label: t.name })),
        });
        if (isPro) {
            groups.push({
                key: 'price',
                label: __('Price', 'craftforms'),
                tokens: [
                    { value: '{{form.priceFormatted}}', label: __('Calculated price', 'craftforms') },
                    { value: '{{form.currency}}', label: __('Currency symbol', 'craftforms') },
                    { value: '{{form.price}}', label: __('Price as a plain number', 'craftforms') },
                ],
            });
        }
    }
    // Submission / order / quote / catalog item (2.5.4): the same group as the toolbar's
    // tag picker, so {{quote.*}} and {{catalog.title}} can be found here too.
    const systemGroup = getEmailSystemTokenGroup(!!window.craftformsBlocksData?.features);
    if (systemGroup.tokens.length) {
        groups.push({ key: systemGroup.key, label: systemGroup.label, tokens: systemGroup.tokens.map((t) => ({ value: t.value, label: t.label })) });
    }
    const siteTags = generateSiteTagOptions();
    if (siteTags.length) {
        groups.push({ key: 'site', label: __('Site Tags', 'craftforms'), tokens: siteTags.map((t) => ({ value: t.value, label: t.label })) });
    }

    if (isLoadingForms || isDetecting) {
        return (
            <div className="craftforms-dynamic-data-panel cf-dynamic-data-loading">
                <Spinner />
                <span>{__('Loading forms...', 'craftforms')}</span>
            </div>
        );
    }

    return (
        <div className="craftforms-dynamic-data-panel">
            <SelectControl
                __nextHasNoMarginBottom
                label={__('Select Form', 'craftforms')}
                value={selectedFormId}
                options={formOptions}
                onChange={(value) => setSelectedFormId(value)}
                help={detected
                    ? __('Found from the form’s submit actions. Pick another form to see its tags.', 'craftforms')
                    : __('Choose a form to see its available dynamic tags.', 'craftforms')}
            />

            <h3 className="cf-dynamic-data-heading">{__('Available Tags', 'craftforms')}</h3>

            {isLoadingFields && (
                <div className="cf-dynamic-data-loading">
                    <Spinner />
                    <span>{__('Loading fields...', 'craftforms')}</span>
                </div>
            )}

            {selectedFormId && !isLoadingFields && Object.keys(fields).length === 0 && (
                <p className="cf-dynamic-data-hint">{__('No fields found in the selected form.', 'craftforms')}</p>
            )}

            <TokenList groups={groups} />

            <p className="cf-dynamic-data-hint">
                {__('Type {{ in the editor to trigger autocomplete', 'craftforms')}
            </p>
        </div>
    );
};

export default DynamicDataPanel;
