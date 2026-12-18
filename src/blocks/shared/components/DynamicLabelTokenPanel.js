import { __ } from '@wordpress/i18n';
import { InspectorControls } from '@wordpress/block-editor';
import { PanelBody } from '@wordpress/components';
import { useSelect } from '@wordpress/data';
import { discoverFormFields, generateDynamicTagOptions, generateSmartVariableTagOptions } from '../utils/field-discovery';
import { groupFlatTags, getServerTokenGroups, CUSTOM_NAMESPACE_OPTIONS } from '../utils/dynamic-data-tokens';
import DynamicDataPicker from './DynamicDataPicker';

// Live tokens (field/form/formatted/transformations/error) update in the browser as the
// user fills the form — see craftforms-form.js's dynamic-label engine. WP dynamic data
// (post/term/site/user/date) resolves once server-side via Merge_Tags::apply() over the
// whole rendered form, which a Label's saved content passes through same as InfoBlock's.
const FORM_TAGS = [
    { value: '{{form.price}}', label: __('Form price', 'craftforms'), category: 'form' },
    { value: '{{form.currency}}', label: __('Form currency', 'craftforms'), category: 'form' },
    { value: '{{form.price_incl_tax}}', label: __('Price incl. tax', 'craftforms'), category: 'form' },
    { value: '{{form.price_excl_tax}}', label: __('Price excl. tax', 'craftforms'), category: 'form' },
    { value: '{{form.tax_amount}}', label: __('Tax amount', 'craftforms'), category: 'form' },
    { value: '{{form.price_suffix}}', label: __('Price suffix (WC)', 'craftforms'), category: 'form' },
    { value: '{{form.subtotal}}', label: __('Price before coupon', 'craftforms'), category: 'form' },
    { value: '{{form.discount}}', label: __('Coupon discount', 'craftforms'), category: 'form' },
    { value: '{{form.coupon_code}}', label: __('Coupon code', 'craftforms'), category: 'form' },
    { value: '{{form.due_now}}', label: __('Due now (deposit or full price)', 'craftforms'), category: 'form' },
    { value: '{{form.deposit}}', label: __('Deposit', 'craftforms'), category: 'form' },
    { value: '{{form.balance}}', label: __('Balance due later', 'craftforms'), category: 'form' },
    { value: '{{form.entries_left}}', label: __('Places left', 'craftforms'), category: 'form' },
];

const WP_DYNAMIC_DATA_GROUPS = getServerTokenGroups(['post', 'term', 'custom_fields', 'site', 'user', 'date']);

/**
 * Inspector panel that offers the live-data + WP-dynamic-data tokens available to a
 * field or choice label, via the shared DynamicDataPicker popover, and inserts one
 * (appended to the label content) on click.
 *
 * Unlike InfoblockPanels — which targets a FOREIGN connected form and fetches its
 * schema over REST — a label lives inside the current form, so field/smart-var tokens
 * are discovered straight from the live editor block tree (no REST round-trip).
 *
 * A label becomes dynamic only when its content contains a live token; the front-end
 * dynamic-label engine then re-renders it as the user types.
 *
 * @param {Object}   props
 * @param {Function} props.onInsert Called with the token string to append.
 * @param {string}   [props.notice] Optional help note shown under the picker.
 */
export default function DynamicLabelTokenPanel({ onInsert, notice }) {
    const transformations = useSelect((select) => {
        const meta = select('core/editor')?.getEditedPostAttribute('meta') || {};
        let formMeta = meta._craftforms_form_meta || {};
        if (typeof formMeta === 'string') {
            try { formMeta = JSON.parse(formMeta); } catch (e) { formMeta = {}; }
        }
        return formMeta.transformations || [];
    }, []);

    const fieldTags = generateDynamicTagOptions(discoverFormFields());
    const smartVarTags = generateSmartVariableTagOptions(transformations);
    const groups = [
        ...groupFlatTags([...FORM_TAGS, ...fieldTags, ...smartVarTags]),
        ...WP_DYNAMIC_DATA_GROUPS,
    ];

    return (
        <InspectorControls>
            <PanelBody title={__('Dynamic tokens', 'craftforms')} initialOpen={false}>
                <p style={{ fontSize: '12px', color: 'var(--cf-text-subtle, #646970)', marginTop: 0, marginBottom: '8px' }}>
                    {__('Insert a token to show live or site data in this label. Field/Smart Variable/price tokens update as the user fills the form; site/post/user/date tokens resolve once when the page loads.', 'craftforms')}
                </p>
                <DynamicDataPicker
                    groups={groups}
                    customNamespaces={CUSTOM_NAMESPACE_OPTIONS.formRender}
                    onInsert={onInsert}
                />
                {notice && (
                    <p style={{ fontSize: '12px', color: 'var(--cf-text-subtle, #646970)', marginBottom: 0, marginTop: '8px', fontStyle: 'italic' }}>
                        {notice}
                    </p>
                )}
                <p style={{ fontSize: '12px', color: 'var(--cf-text-subtle, #646970)', marginBottom: 0, marginTop: '8px', fontStyle: 'italic' }}>
                    {__('Or type {{ in the label to autocomplete.', 'craftforms')}
                </p>
            </PanelBody>
        </InspectorControls>
    );
}
