/**
 * "Show if…" on the text toolbar: wraps the selected text in
 * {{#if <condition>}} … {{/if}}, the condition picked with the Field
 * Conditions builder, so nobody has to type expressions. The sections are
 * resolved by shared/template-logic.js (InfoBlock, live) and
 * includes/class-template-logic.php (confirmation, emails, PDFs).
 *
 * Offered where those templates are written: the InfoBlock and the
 * Confirmation block of a form, and email and PDF templates.
 */
import { registerFormatType, insert, slice } from '@wordpress/rich-text';
import { RichTextToolbarButton } from '@wordpress/block-editor';
import { Modal } from '@wordpress/components';
import { select, useSelect } from '@wordpress/data';
import { useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';

import ConditionalRuleEditor from '../form/components/ConditionalRuleEditor';
import { buildRuleExpr, isMultiValueField } from '../form/components/condition-compiler';
import { createRule, MODE_FORM } from '../../shared/rule-editor';
import { collectFormFields } from './utils/use-form-fields-in-document';

const ICON = (
    <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path fill="currentColor" d="M4 5h9v2H4V5zm0 6h6v2H4v-2zm0 6h9v2H4v-2zm13.5-9.5L21 11l-3.5 3.5-1.4-1.4 1.1-1.1H13V10h4.2l-1.1-1.1 1.4-1.4z" />
    </svg>
);

/** Where conditional sections are resolved (for the selected block). */
export function isConditionalContext() {
    const postType = select('core/editor')?.getCurrentPostType();
    if (postType === 'craftforms_email' || postType === 'craftforms_pdf') return true;
    if (postType !== 'craftforms_form') return false;
    const be = select('core/block-editor');
    const selected = be.getSelectedBlockClientId();
    if (!selected) return false;
    return be.getBlockParents(selected).some((id) => {
        const name = be.getBlockName(id);
        return name === 'craftforms/infoblock' || name === 'craftforms/confirmation';
    });
}

/**
 * The payment the customer chose, for conditions in the Confirmation and in email /
 * PDF templates (server: Template_Logic::scope() reads payment.* with a dot). Compared
 * by the gateway's slug, so a renamed bank transfer ("Überweisung") still matches.
 */
const PAYMENT_GATEWAY_FIELD = {
    name: 'payment.gateway',
    label: __('Payment method', 'craftforms'),
    type: 'craftforms/radio-field',
    options: [
        { label: 'PayPal', value: 'paypal' },
        { label: __('Card (Stripe)', 'craftforms'), value: 'stripe' },
        { label: __('Bank transfer', 'craftforms'), value: 'bank_transfer' },
        { label: __('Offline payment', 'craftforms'), value: 'offline' },
        { label: 'Mollie', value: 'mollie' },
        { label: 'Square', value: 'square' },
        { label: 'Razorpay', value: 'razorpay' },
        { label: 'Paddle', value: 'paddle' },
        { label: 'monobank', value: 'monobank' },
        { label: 'WayForPay', value: 'wayforpay' },
    ],
};

function hasPaymentBlock(blocks) {
    return (blocks || []).some(b => b.name === 'craftforms/payment' || hasPaymentBlock(b.innerBlocks));
}

export function useConditionSources() {
    return useSelect((sel) => {
        const postType = sel('core/editor')?.getCurrentPostType();
        if (postType === 'craftforms_form') {
            const meta = sel('core/editor').getEditedPostAttribute('meta')?._craftforms_form_meta;
            const be = sel('core/block-editor');
            const blocks = be.getBlocks();
            const fields = collectFormFields(blocks);
            // Only the Confirmation is shown after the payment; an InfoBlock runs live, before it.
            const selected = be.getSelectedBlockClientId();
            const inConfirmation = !!selected && [selected, ...be.getBlockParents(selected)]
                .some(id => be.getBlockName(id) === 'craftforms/confirmation');
            return {
                fields: inConfirmation && hasPaymentBlock(blocks) ? [...fields, PAYMENT_GATEWAY_FIELD] : fields,
                smartVariables: (meta && typeof meta === 'object' && meta.transformations) || [],
            };
        }
        // Email/PDF templates: the linked form (Dynamic Data panel).
        const linked = window.craftformsConditionFields || [];
        return {
            fields: linked.length ? [...linked, PAYMENT_GATEWAY_FIELD] : linked,
            smartVariables: window.craftformsConditionVars || [],
        };
    }, []);
}

/**
 * The condition picker used by "Show if…" (text) and the block "Show if" panel.
 * onSave receives { conditions, conditionLogic, expr } — expr compiled like
 * Field Conditions.
 */
export function ShowIfConditionModal({ title, intro, rule, saveLabel, onSave, onClose, onRemove, removeLabel }) {
    const { fields, smartVariables } = useConditionSources();
    const save = (edited) => {
        const multiFields = new Set(fields.filter(isMultiValueField).map(f => f.name));
        onSave({
            conditions: edited.conditions,
            conditionLogic: edited.conditionLogic,
            expr: buildRuleExpr(edited, multiFields),
        });
    };
    return (
        <Modal title={title} onRequestClose={onClose} size="medium">
            {intro && <p className="cf-show-if__intro">{intro}</p>}
            {!fields.length && (
                <p className="cf-show-if__intro">
                    {__('Pick the form in the Dynamic Data panel first to choose its fields.', 'craftforms')}
                </p>
            )}
            <ConditionalRuleEditor
                rule={rule || createRule(MODE_FORM)}
                formFields={fields}
                smartVariables={smartVariables}
                onSave={save}
                onCancel={onClose}
                saveLabel={saveLabel}
                onRemove={onRemove}
                removeLabel={removeLabel}
            />
        </Modal>
    );
}

function ShowIfButton({ value, onChange }) {
    const [open, setOpen] = useState(false);
    const contextOk = useSelect(() => isConditionalContext(), []);
    if (!contextOk) return null;

    const insertCondition = ({ expr }) => {
        const { start, end } = value;
        let next = value;
        if (start !== end) {
            // Closing marker first, so the start offset stays valid; formats inside are kept.
            next = insert(next, '{{/if}}', end, end);
            next = insert(next, `{{#if ${expr}}}`, start, start);
        } else {
            next = insert(next, `{{#if ${expr}}}${__('Text shown when the condition is met', 'craftforms')}{{/if}}`, start, end);
        }
        onChange(next);
        setOpen(false);
    };

    const selectedText = value.start !== value.end ? slice(value).text : '';

    return (
        <>
            <RichTextToolbarButton
                icon={ICON}
                title={__('Show if…', 'craftforms')}
                onClick={() => setOpen(true)}
            />
            {open && (
                <ShowIfConditionModal
                    title={__('Show only if…', 'craftforms')}
                    intro={selectedText
                        ? __('The selected text is shown only when these conditions are met. Everything else stays as it is.', 'craftforms')
                        : __('Inserts a text that is shown only when these conditions are met. Select text first to wrap it instead.', 'craftforms')}
                    saveLabel={__('Insert condition', 'craftforms')}
                    onSave={insertCondition}
                    onClose={() => setOpen(false)}
                />
            )}
        </>
    );
}

registerFormatType('craftforms/show-if', {
    title: __('Show if…', 'craftforms'),
    tagName: 'span',
    className: 'cf-show-if',
    edit: ShowIfButton,
});
