import { PanelBody, SelectControl, Spinner } from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import { useState, useEffect, useMemo } from '@wordpress/element';
import { useSelect, useDispatch } from '@wordpress/data';
import { createBlock } from '@wordpress/blocks';
import { insertIntoBlockSelection } from '../../../shared/insert-token';
import apiFetch from '@wordpress/api-fetch';
import { generateDynamicTagOptions, generateSmartVariableTagOptions } from '../utils/field-discovery';
import { isWcTagsEnabled, WC_INFOBLOCK_TAGS } from '../utils/wc-tags';
import { getServerTokenGroups } from '../utils/dynamic-data-tokens';
import TokenList from '../../../shared/token-list';

const FORM_TAGS = [
    { value: '{{form.price}}',          label: __('Price', 'craftforms'),          category: 'price' },
    { value: '{{form.currency}}',       label: __('Currency', 'craftforms'),       category: 'price' },
    { value: '{{form.price_incl_tax}}', label: __('Price incl. tax', 'craftforms'), category: 'price' },
    { value: '{{form.price_excl_tax}}', label: __('Price excl. tax', 'craftforms'), category: 'price' },
    { value: '{{form.tax_amount}}',     label: __('Tax amount', 'craftforms'),     category: 'price' },
    { value: '{{form.price_suffix}}',   label: __('Price suffix (WC)', 'craftforms'), category: 'price' },
    { value: '{{form.subtotal}}',       label: __('Price before coupon', 'craftforms'), category: 'price' },
    { value: '{{form.discount}}',       label: __('Coupon discount', 'craftforms'), category: 'price' },
    { value: '{{form.coupon_code}}',    label: __('Coupon code', 'craftforms'),    category: 'price' },
    { value: '{{form.due_now}}',        label: __('Due now (deposit or full price)', 'craftforms'), category: 'price' },
    { value: '{{form.deposit}}',        label: __('Deposit', 'craftforms'),        category: 'price' },
    { value: '{{form.balance}}',        label: __('Balance due later', 'craftforms'), category: 'price' },
    // 2.6.3: a form with a maximum number of entries (Availability panel).
    { value: '{{form.entries_left}}',   label: __('Places left', 'craftforms'),     category: 'form' },
];

// Resolved once, server-side, when the page renders (Merge_Tags::apply() over the whole
// form) — unlike price/field/smart-var tags above, these don't update live as the user
// fills the form.
const WP_DYNAMIC_TAGS = getServerTokenGroups(['post', 'term', 'custom_fields', 'site', 'user', 'date'])
    .flatMap((group) => group.tokens.map((t) => ({ ...t, category: group.key })));

const CATEGORY_LABELS = {
    price: __('Price', 'craftforms'),
    form: __('Form', 'craftforms'),
    field: __('Fields', 'craftforms'),
    error: __('Errors', 'craftforms'),
    woocommerce: __('WooCommerce', 'craftforms'),
    post: __('Post', 'craftforms'),
    term: __('Term', 'craftforms'),
    site: __('Site', 'craftforms'),
    user: __('User', 'craftforms'),
    date: __('Date', 'craftforms'),
    acf: 'ACF',
    mb: 'Meta Box',
    acpt: 'ACPT',
};

const InfoblockPanels = ({ attributes, setAttributes }) => {
    const [forms, setForms] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [formSchema, setFormSchema] = useState(null);
    const [isLoadingSchema, setIsLoadingSchema] = useState(false);

    // Insert at the caret when a text block inside the InfoBlock has one;
    // otherwise (the InfoBlock itself is selected) add the tag as a new
    // paragraph at the end of the InfoBlock.
    const selectedClientId = useSelect((select) => select('core/block-editor').getSelectedBlockClientId(), []);
    const { insertBlock } = useDispatch('core/block-editor');
    const insertTag = (tag) => {
        if (insertIntoBlockSelection(tag)) {
            return true;
        }
        if (!selectedClientId) {
            return false;
        }
        insertBlock(createBlock('core/paragraph', { content: tag }), undefined, selectedClientId, false);
        return true;
    };

    // Get post type and current post ID to auto-connect form on craftforms_form post type
    const { postType, currentPostId } = useSelect((select) => {
        const { getCurrentPostType, getCurrentPostId } = select('core/editor');
        return {
            postType: getCurrentPostType(),
            currentPostId: getCurrentPostId()
        };
    }, []);

    // Automatically set connectedForm if current post is a craftforms_form and connectedForm is not set
    useEffect(() => {
        if (postType === 'craftforms_form' && currentPostId && !attributes.connectedForm) {
            setAttributes({ connectedForm: currentPostId });
        }
    }, [postType, currentPostId, attributes.connectedForm, setAttributes]);

    // Fetch forms on component mount
    useEffect(() => {
        setIsLoading(true);
        apiFetch({ path: '/wp/v2/craftforms_form?per_page=100' })
            .then((fetchedForms) => {
                setForms(fetchedForms);
                setIsLoading(false);
            })
            .catch(() => {
                setForms([]);
                setIsLoading(false);
            });
    }, []);

    // Fetch form schema when connected form changes
    useEffect(() => {
        if (!attributes.connectedForm) {
            setFormSchema(null);
            return;
        }
        setIsLoadingSchema(true);
        apiFetch({ path: `/craftforms/v1/forms/${attributes.connectedForm}/schema` })
            .then((schema) => {
                setFormSchema(schema);
                setIsLoadingSchema(false);
            })
            .catch(() => {
                setFormSchema(null);
                setIsLoadingSchema(false);
            });
    }, [attributes.connectedForm]);

    // Build tag list: static form tags + dynamic field/var tags from schema
    const allTags = useMemo(() => {
        const tags = [...FORM_TAGS];
        if (!formSchema) return tags;

        // Convert schema arrays to the object format expected by generateDynamicTagOptions
        const fieldsObj = {};
        (formSchema.fields || []).forEach(f => {
            fieldsObj[f.name] = { type: 'craftforms/text-input-field', label: f.label || f.name };
        });
        (formSchema.datepicker_fields || []).forEach(f => {
            fieldsObj[f.name] = {
                type:        'craftforms/booking-datepicker-field',
                label:       f.label || f.name,
                bookingType: f.bookingType || 'day-based',
            };
        });

        const fieldTags   = generateDynamicTagOptions(fieldsObj);
        const smartVarTags = generateSmartVariableTagOptions(formSchema.transformations);
        const wcTags = isWcTagsEnabled() ? WC_INFOBLOCK_TAGS : [];

        return [...tags, ...wcTags, ...fieldTags, ...smartVarTags, ...WP_DYNAMIC_TAGS];
    }, [formSchema]);

    // Group for display so live tokens (price/field/smart-var/WC) and once-only WP
    // dynamic-data tokens (post/term/site/user/date) read as distinct sections.
    const groupedTags = useMemo(() => {
        const order = [];
        const byCategory = {};
        allTags.forEach((tag) => {
            const cat = tag.category || 'field';
            if (!byCategory[cat]) { byCategory[cat] = []; order.push(cat); }
            byCategory[cat].push(tag);
        });
        return order.map((cat) => ({ key: cat, label: CATEGORY_LABELS[cat] || cat, tags: byCategory[cat] }));
    }, [allTags]);

    // Build options for the select control
    const formOptions = [
        { label: __('-- Select a form --', 'craftforms'), value: '' },
        ...forms.map((form) => ({
            label: form.title.rendered || __('(Untitled)', 'craftforms'),
            value: form.id.toString()
        }))
    ];

    return (
        <>
            <PanelBody title={__('Content', 'craftforms')} initialOpen={true}>
                {isLoading ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Spinner />
                        <span>{__('Loading forms...', 'craftforms')}</span>
                    </div>
                ) : (
                    <SelectControl
                        label={__('Connected form', 'craftforms')}
                        value={attributes.connectedForm ? attributes.connectedForm.toString() : ''}
                        options={formOptions}
                        onChange={(value) => setAttributes({ connectedForm: value ? parseInt(value, 10) : undefined })}
                        help={__('Select the CraftForms form this infoblock is connected to.', 'craftforms')}
                    />
                )}
            </PanelBody>

            {attributes.connectedForm && (
                <PanelBody title={__('Available Tags', 'craftforms')} initialOpen={false}>
                    <p style={{ fontSize: '12px', color: 'var(--cf-text-subtle, #646970)', marginTop: 0 }}>
                        {__('Use these tags in the block content. They update live as the user fills the form.', 'craftforms')}
                    </p>
                    {isLoadingSchema ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                            <Spinner />
                            <span style={{ fontSize: '12px' }}>{__('Loading tags...', 'craftforms')}</span>
                        </div>
                    ) : (
                        <TokenList
                            headingLevel={3}
                            onInsert={insertTag}
                            groups={groupedTags.map((group) => ({
                                key: group.key,
                                label: group.label,
                                tokens: group.tags.map(({ value, label }) => ({ value, label })),
                            }))}
                        />
                    )}
                    <p style={{ fontSize: '12px', color: 'var(--cf-text-muted, #50575e)', marginBottom: 0, marginTop: '8px' }}>
                        {__('Type {{ to autocomplete field tags like {{field.name}}.', 'craftforms')}
                    </p>
                </PanelBody>
            )}
        </>
    );
};

export default InfoblockPanels;
