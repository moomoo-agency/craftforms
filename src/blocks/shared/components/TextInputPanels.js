import { PanelBody, TextControl, ToggleControl, SelectControl } from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import { isInsideCompositeBlock } from '../utils/composite-parent-detection';
import ValidationMessagesPanel from './ValidationMessagesPanel';
import ExpressionFieldLabel from './ExpressionFieldLabel';
import DynamicValidationPanel from './DynamicValidationPanel';

// Validation-message rules a text input can show, varying by input type.
const textInputMessageRules = (type) => {
    if (['date', 'time', 'datetime-local'].includes(type)) return ['required', 'min', 'max'];
    if (type === 'number') return ['required', 'min', 'max', 'pattern'];
    if (type === 'email') return ['required', 'email', 'minlength', 'maxlength', 'pattern'];
    return ['required', 'minlength', 'maxlength', 'pattern'];
};

/**
 * TextInputPanels Component
 *
 * Inspector control panels for the Text Input block
 * Refactored from TextInputFields to use PanelBody instead of tabs
 */
const TextInputPanels = ({ attributes, setAttributes }) => {
    const isInsideComposite = isInsideCompositeBlock();

    return (
        <>
            {!isInsideComposite && <PanelBody title={__('General', 'craftforms')} initialOpen={true}>
                <TextControl
                    label={__('Field Name', 'craftforms')}
                    value={attributes.name || ''}
                    onChange={(value) => setAttributes({ name: value })}
                />
                <TextControl
                    label={__('Placeholder', 'craftforms')}
                    value={attributes.placeholder || ''}
                    onChange={(value) => setAttributes({ placeholder: value })}
                />
                <TextControl
                    label={__('Default Value', 'craftforms')}
                    value={attributes.value || ''}
                    onChange={(value) => setAttributes({ value: value })}
                />
                <SelectControl
                    label={__('Input Type', 'craftforms')}
                    value={attributes.type || 'text'}
                    options={[
                        { label: 'Text', value: 'text' },
                        { label: 'Email', value: 'email' },
                        { label: 'Number', value: 'number' },
                        { label: 'Password', value: 'password' },
                        { label: 'Tel', value: 'tel' },
                        { label: 'URL', value: 'url' },
                        { label: __('Date', 'craftforms'), value: 'date' },
                        { label: __('Time', 'craftforms'), value: 'time' },
                        { label: __('Date and time', 'craftforms'), value: 'datetime-local' },
                        { label: 'Hidden', value: 'hidden' },
                    ]}
                    onChange={(value) => setAttributes({ type: value })}
                />
                <ToggleControl
                    label={__('Disabled', 'craftforms')}
                    checked={attributes.disabled || false}
                    onChange={(value) => setAttributes({ disabled: value })}
                />
                <ToggleControl
                    label={__('Read Only', 'craftforms')}
                    checked={attributes.readonly || false}
                    onChange={(value) => setAttributes({ readonly: value })}
                />
                <TextControl
                    label={__('Auto Complete', 'craftforms')}
                    value={attributes.autoComplete || ''}
                    onChange={(value) => setAttributes({ autoComplete: value })}
                />
                <TextControl
                    label={__('Data List', 'craftforms')}
                    value={attributes.list || ''}
                    onChange={(value) => setAttributes({ list: value })}
                    help={__('Enter the ID of a datalist element', 'craftforms')}
                />
            </PanelBody>}

            {!isInsideComposite && <PanelBody title={__('Validation', 'craftforms')} initialOpen={false}>
                <ToggleControl
                    label={__('Required', 'craftforms')}
                    checked={attributes.required || false}
                    onChange={(value) => setAttributes({ required: value })}
                />
                <TextControl
                    label={__('Minimum Length', 'craftforms')}
                    type="number"
                    value={attributes.minlength || ''}
                    onChange={(value) => { const n = parseInt(value, 10); setAttributes({ minlength: Number.isFinite(n) ? n : '' }); }}
                    help={__('Character count limit. For Number inputs, use Minimum Value below instead.', 'craftforms')}
                />
                <TextControl
                    label={__('Maximum Length', 'craftforms')}
                    type="number"
                    value={attributes.maxlength || ''}
                    onChange={(value) => { const n = parseInt(value, 10); setAttributes({ maxlength: Number.isFinite(n) ? n : '' }); }}
                    help={__('Character count limit. For Number inputs, use Maximum Value below instead.', 'craftforms')}
                />
                <TextControl
                    label={__('Minimum Value', 'craftforms')}
                    value={attributes.min || ''}
                    onChange={(value) => setAttributes({ min: value })}
                    help={__('Numeric range for Number inputs (not a character count). Number or transformation name (e.g. min_height_cm)', 'craftforms')}
                />
                <TextControl
                    label={__('Maximum Value', 'craftforms')}
                    value={attributes.max || ''}
                    onChange={(value) => setAttributes({ max: value })}
                    help={__('Numeric range for Number inputs (not a character count). Number or transformation name (e.g. max_width_cm)', 'craftforms')}
                />
                <TextControl
                    label={__('Step', 'craftforms')}
                    value={attributes.step || ''}
                    onChange={(value) => setAttributes({ step: value })}
                    help={__('The step interval to use when clicking up/down buttons', 'craftforms')}
                />
                <TextControl
                    label={__('Pattern', 'craftforms')}
                    value={attributes.pattern || ''}
                    onChange={(value) => setAttributes({ pattern: value })}
                    help={__('Enter a regular expression for validation', 'craftforms')}
                />
            </PanelBody>}

            {!isInsideComposite && <DynamicValidationPanel attributes={attributes}>
                <p style={{ fontSize: 12, color: 'var(--cf-text-subtle, #646970)', marginBottom: 12 }}>
                    {__('Advanced. Expressions set here override the static Validation values above at runtime. Use the picker to insert a field name, Smart Variable, or system value — plain names, not {{mustache}} syntax. Leave blank to use static values.', 'craftforms')}
                </p>
                <TextControl
                    label={<ExpressionFieldLabel label={__('Required (expression)', 'craftforms')} value={attributes.cfRequired} onChange={(v) => setAttributes({ cfRequired: v })} />}
                    value={attributes.cfRequired || ''}
                    onChange={(value) => setAttributes({ cfRequired: value })}
                    help={__('Resolves to true/false. E.g. some_field or some_flag == "yes"', 'craftforms')}
                />
                <TextControl
                    label={<ExpressionFieldLabel label={__('Min Length (expression)', 'craftforms')} value={attributes.cfMinlength} onChange={(v) => setAttributes({ cfMinlength: v })} />}
                    value={attributes.cfMinlength || ''}
                    onChange={(value) => setAttributes({ cfMinlength: value })}
                    help={__('Character count, not a numeric range.', 'craftforms')}
                />
                <TextControl
                    label={<ExpressionFieldLabel label={__('Max Length (expression)', 'craftforms')} value={attributes.cfMaxlength} onChange={(v) => setAttributes({ cfMaxlength: v })} />}
                    value={attributes.cfMaxlength || ''}
                    onChange={(value) => setAttributes({ cfMaxlength: value })}
                    help={__('Character count, not a numeric range.', 'craftforms')}
                />
                <TextControl
                    label={<ExpressionFieldLabel label={__('Min Value (expression)', 'craftforms')} value={attributes.cfMin} onChange={(v) => setAttributes({ cfMin: v })} />}
                    value={attributes.cfMin || ''}
                    onChange={(value) => setAttributes({ cfMin: value })}
                    help={__('Numeric range for Number inputs.', 'craftforms')}
                />
                <TextControl
                    label={<ExpressionFieldLabel label={__('Max Value (expression)', 'craftforms')} value={attributes.cfMax} onChange={(v) => setAttributes({ cfMax: v })} />}
                    value={attributes.cfMax || ''}
                    onChange={(value) => setAttributes({ cfMax: value })}
                    help={__('Numeric range for Number inputs.', 'craftforms')}
                />
                <TextControl
                    label={<ExpressionFieldLabel label={__('Step (expression)', 'craftforms')} value={attributes.cfStep} onChange={(v) => setAttributes({ cfStep: v })} />}
                    value={attributes.cfStep || ''}
                    onChange={(value) => setAttributes({ cfStep: value })}
                />
            </DynamicValidationPanel>}

            {!isInsideComposite && (
                <ValidationMessagesPanel
                    attributes={attributes}
                    setAttributes={setAttributes}
                    rules={textInputMessageRules(attributes.type)}
                />
            )}
        </>
    );
};

export default TextInputPanels;
