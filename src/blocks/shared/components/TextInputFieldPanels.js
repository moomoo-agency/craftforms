import { PanelBody, TextControl, ToggleControl, SelectControl } from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import sanitizeFieldName from '../../../helpers/sanitizeFieldName';
import ValidationMessagesPanel from './ValidationMessagesPanel';
import PhoneSettingsPanel from './PhoneSettingsPanel';
import EntryRulesPanel from './EntryRulesPanel';
import { fieldLabelWithPicker as fieldLabelWithPickerBase } from './DynamicDataPicker';
import ExpressionFieldLabel from './ExpressionFieldLabel';
import DynamicValidationPanel from './DynamicValidationPanel';
import useFormFieldsInDocument from '../utils/use-form-fields-in-document';
import { getServerTokenGroups, CUSTOM_NAMESPACE_OPTIONS } from '../utils/dynamic-data-tokens';

// Resolved server-side by Merge_Tags::apply() over the assembled form HTML —
// works in any plain-text field attribute (Default Value, min/max/pattern),
// since those end up as literal HTML attribute values. See class-merge-tags.php.
const FORM_RENDER_TOKEN_GROUPS = getServerTokenGroups(['post', 'term', 'custom_fields', 'site', 'user', 'date']);
const FORM_RENDER_CUSTOM_NAMESPACES = CUSTOM_NAMESPACE_OPTIONS.formRender;

const fieldLabelWithPicker = (label, value, onChange) => fieldLabelWithPickerBase(label, value, onChange, {
    groups: FORM_RENDER_TOKEN_GROUPS,
    customNamespaces: FORM_RENDER_CUSTOM_NAMESPACES,
});

// Validation-message rules a text input can show, varying by input type.
const DATE_TYPES = ['date', 'time', 'datetime-local'];

const textInputMessageRules = (type, phone) => {
    if (DATE_TYPES.includes(type)) return ['required', 'min', 'max'];
    if (type === 'number') return ['required', 'min', 'max', 'pattern'];
    if (type === 'email') return ['required', 'email', 'minlength', 'maxlength', 'pattern'];
    if (type === 'tel' && phone) return ['required', 'phone'];
    return ['required', 'minlength', 'maxlength', 'pattern'];
};

/**
 * TextInputFieldPanels Component
 *
 * Inspector control panels for the Text Input Field block
 */
const TextInputFieldPanels = ({ attributes, setAttributes }) => {
    // "Must match field": the other text fields of this form (Confirm email → Email).
    const matchOptions = useFormFieldsInDocument()
        .filter((f) => f.type === 'craftforms/text-input-field' && f.name !== attributes.name)
        .map((f) => ({ value: f.name, label: f.label === f.name ? f.name : `${f.label} (${f.name})` }));
    // Length limits only mean something for text-like inputs, value limits only
    // for Number. A setting that doesn't apply stays visible while it still has
    // a value, so it can be cleared.
    const isNumber = (attributes.type || 'text') === 'number';
    const isDate = DATE_TYPES.includes(attributes.type);
    const isTime = attributes.type === 'time';
    const isText = !isNumber && !isDate;
    const boundHelp = isTime
        ? __('A time like 09:00, or the name of another time field.', 'craftforms')
        : __('A date like 2026-12-31, "today", "today+2", or the name of another date field (for example check_in), so a second date can\'t come before the first.', 'craftforms');
    const has = (v) => v !== undefined && v !== null && v !== '';
    const showFor = (applies, value) => applies || has(value);
    return (
        <>
            <PanelBody title={__('General', 'craftforms')} initialOpen={true}>
                <TextControl
                    label={__('Label', 'craftforms')}
                    value={attributes.label || ''}
                    onChange={(value) => setAttributes({ label: value })}
                    onBlur={() => {
                        if (!attributes.name && attributes.label) {
                            const slug = sanitizeFieldName(attributes.label);
                            if (slug) setAttributes({ name: slug });
                        }
                    }}
                />
                <TextControl
                    label={__('Field Name', 'craftforms')}
                    value={attributes.name || ''}
                    onChange={(value) => setAttributes({ name: sanitizeFieldName(value, { typing: true }) })}
                />
                <TextControl
                    label={__('Placeholder', 'craftforms')}
                    value={attributes.placeholder || ''}
                    onChange={(value) => setAttributes({ placeholder: value })}
                />
                <TextControl
                    label={fieldLabelWithPicker(__('Default Value', 'craftforms'), attributes.value, (v) => setAttributes({ value: v }))}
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
                        { label: __('Phone (tel)', 'craftforms'), value: 'tel' },
                        { label: 'URL', value: 'url' },
                        { label: __('Date', 'craftforms'), value: 'date' },
                        { label: __('Time', 'craftforms'), value: 'time' },
                        { label: __('Date and time', 'craftforms'), value: 'datetime-local' },
                        { label: 'Hidden', value: 'hidden' },
                    ]}
                    onChange={(value) => setAttributes({ type: value })}
                />
                {attributes.type === 'hidden' && (
                    <>
                        <ToggleControl
                            label={__('Generate a number when the form is sent', 'craftforms')}
                            help={__('A membership or reference number, made on the server and never repeated in this form. Use it in emails, PDFs and the thank-you message like any field.', 'craftforms')}
                            checked={!!attributes.generate}
                            onChange={(on) => setAttributes({ generate: on ? 'MEM-{YYYY}-{0001}' : '' })}
                        />
                        {!!attributes.generate && (
                            <TextControl
                                label={__('Number format', 'craftforms')}
                                value={attributes.generate}
                                onChange={(value) => setAttributes({ generate: value })}
                                help={__('{0001} counts up (as many digits as zeros, starts again each year when the format has {YYYY}). {XXXX} random letters and digits, {####} random digits. {YYYY} {YY} {MM} {DD} the date. Example: MEM-{YYYY}-{0001} → MEM-2026-0001; {XXXX-XXXX} → K7QM-3XRW.', 'craftforms')}
                            />
                        )}
                    </>
                )}
                <ToggleControl
                    label={__('Disabled', 'craftforms')}
                    checked={attributes.disabled || false}
                    onChange={(value) => setAttributes({ disabled: value })}
                />
                <ToggleControl
                    label={__('Read Only', 'craftforms')}
                    checked={attributes.readOnly || false}
                    onChange={(value) => setAttributes({ readOnly: value })}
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
            </PanelBody>

            <PhoneSettingsPanel attributes={attributes} setAttributes={setAttributes} />

            <PanelBody title={__('Validation', 'craftforms')} initialOpen={false}>
                <ToggleControl
                    label={__('Required', 'craftforms')}
                    checked={attributes.required || false}
                    onChange={(value) => {
                        const updates = { required: value };
                        if (value && attributes.type === 'number' && !attributes.min) {
                            updates.min = '1';
                        }
                        setAttributes(updates);
                    }}
                />
                {isDate && (
                    <TextControl
                        label={__('Earliest', 'craftforms')}
                        value={attributes.min || ''}
                        onChange={(value) => setAttributes({ min: value })}
                        help={boundHelp}
                    />
                )}
                {isDate && (
                    <TextControl
                        label={__('Latest', 'craftforms')}
                        value={attributes.max || ''}
                        onChange={(value) => setAttributes({ max: value })}
                        help={boundHelp}
                    />
                )}
                {isTime && (
                    <TextControl
                        label={__('Minutes between times', 'craftforms')}
                        type="number"
                        value={attributes.step ? String(Math.round(Number(attributes.step) / 60)) : ''}
                        onChange={(value) => { const n = parseInt(value, 10); setAttributes({ step: Number.isFinite(n) && n > 0 ? String(n * 60) : '' }); }}
                        help={__('For example 15 for quarter hours. Leave empty for any minute.', 'craftforms')}
                    />
                )}
                {showFor(isText, attributes.minlength) && (
                    <TextControl
                        label={__('Minimum Length', 'craftforms')}
                        type="number"
                        value={attributes.minlength || ''}
                        onChange={(value) => { const n = parseInt(value, 10); setAttributes({ minlength: Number.isFinite(n) ? n : '' }); }}
                        help={__('Character count limit. For Number inputs, use Minimum Value below instead.', 'craftforms')}
                    />
                )}
                {showFor(isText, attributes.maxlength) && (
                    <TextControl
                        label={__('Maximum Length', 'craftforms')}
                        type="number"
                        value={attributes.maxlength || ''}
                        onChange={(value) => { const n = parseInt(value, 10); setAttributes({ maxlength: Number.isFinite(n) ? n : '' }); }}
                        help={__('Character count limit. For Number inputs, use Maximum Value below instead.', 'craftforms')}
                    />
                )}
                {!isDate && showFor(isNumber, attributes.min) && (
                    <TextControl
                        label={__('Minimum Value', 'craftforms')}
                        type="number"
                        value={attributes.min || ''}
                        onChange={(value) => setAttributes({ min: value })}
                        help={__('Numeric range for Number inputs (not a character count).', 'craftforms')}
                    />
                )}
                {!isDate && showFor(isNumber, attributes.max) && (
                    <TextControl
                        label={__('Maximum Value', 'craftforms')}
                        type="number"
                        value={attributes.max || ''}
                        onChange={(value) => setAttributes({ max: value })}
                        help={__('Numeric range for Number inputs (not a character count).', 'craftforms')}
                    />
                )}
                {!isDate && showFor(isNumber, attributes.step) && (
                    <TextControl
                        label={__('Step', 'craftforms')}
                        value={attributes.step || ''}
                        onChange={(value) => setAttributes({ step: value })}
                        help={__('The step interval to use when clicking up/down buttons', 'craftforms')}
                    />
                )}
                {showFor(isText, attributes.match) && (
                    <SelectControl
                        label={__('Must match field', 'craftforms')}
                        value={attributes.match || ''}
                        options={[
                            { value: '', label: __('— None —', 'craftforms') },
                            ...matchOptions,
                            ...(attributes.match && !matchOptions.some((o) => o.value === attributes.match)
                                ? [{ value: attributes.match, label: attributes.match }] : []),
                        ]}
                        onChange={(value) => setAttributes({ match: value || undefined })}
                        help={__('For a "Confirm email" or "Repeat password" field: the visitor has to type the same as in the chosen field.', 'craftforms')}
                        __nextHasNoMarginBottom
                    />
                )}
                {showFor(!isDate, attributes.pattern) && (
                    <TextControl
                        label={fieldLabelWithPicker(__('Pattern', 'craftforms'), attributes.pattern, (v) => setAttributes({ pattern: v }))}
                        value={attributes.pattern || ''}
                        onChange={(value) => setAttributes({ pattern: value })}
                        help={__('Enter a regular expression for validation', 'craftforms')}
                    />
                )}
            </PanelBody>

            <EntryRulesPanel attributes={attributes} setAttributes={setAttributes} />

            <DynamicValidationPanel attributes={attributes}>
                <p style={{ fontSize: 12, color: 'var(--cf-text-subtle, #646970)', marginBottom: 12 }}>
                    {__('Advanced. Expressions set here override the static Validation values above at runtime. Use the picker to insert a field name, Smart Variable, or system value — plain names, not {{mustache}} syntax. Leave blank to use static values.', 'craftforms')}
                </p>
                <TextControl
                    label={<ExpressionFieldLabel label={__('Required (expression)', 'craftforms')} value={attributes.cfRequired} onChange={(v) => setAttributes({ cfRequired: v })} />}
                    value={attributes.cfRequired || ''}
                    onChange={(value) => setAttributes({ cfRequired: value })}
                    help={__('Resolves to true/false. E.g. some_field or some_flag == "yes"', 'craftforms')}
                />
                {showFor(isText, attributes.cfMinlength) && (
                    <TextControl
                        label={<ExpressionFieldLabel label={__('Min Length (expression)', 'craftforms')} value={attributes.cfMinlength} onChange={(v) => setAttributes({ cfMinlength: v })} />}
                        value={attributes.cfMinlength || ''}
                        onChange={(value) => setAttributes({ cfMinlength: value })}
                        help={__('Character count, not a numeric range.', 'craftforms')}
                    />
                )}
                {showFor(isText, attributes.cfMaxlength) && (
                    <TextControl
                        label={<ExpressionFieldLabel label={__('Max Length (expression)', 'craftforms')} value={attributes.cfMaxlength} onChange={(v) => setAttributes({ cfMaxlength: v })} />}
                        value={attributes.cfMaxlength || ''}
                        onChange={(value) => setAttributes({ cfMaxlength: value })}
                        help={__('Character count, not a numeric range.', 'craftforms')}
                    />
                )}
                {showFor(isNumber, attributes.cfMin) && (
                    <TextControl
                        label={<ExpressionFieldLabel label={__('Min Value (expression)', 'craftforms')} value={attributes.cfMin} onChange={(v) => setAttributes({ cfMin: v })} />}
                        value={attributes.cfMin || ''}
                        onChange={(value) => setAttributes({ cfMin: value })}
                        help={__('Numeric range for Number inputs.', 'craftforms')}
                    />
                )}
                {showFor(isNumber, attributes.cfMax) && (
                    <TextControl
                        label={<ExpressionFieldLabel label={__('Max Value (expression)', 'craftforms')} value={attributes.cfMax} onChange={(v) => setAttributes({ cfMax: v })} />}
                        value={attributes.cfMax || ''}
                        onChange={(value) => setAttributes({ cfMax: value })}
                        help={__('Numeric range for Number inputs.', 'craftforms')}
                    />
                )}
                {showFor(isNumber, attributes.cfStep) && (
                    <TextControl
                        label={<ExpressionFieldLabel label={__('Step (expression)', 'craftforms')} value={attributes.cfStep} onChange={(v) => setAttributes({ cfStep: v })} />}
                        value={attributes.cfStep || ''}
                        onChange={(value) => setAttributes({ cfStep: value })}
                    />
                )}
            </DynamicValidationPanel>

            <ValidationMessagesPanel
                attributes={attributes}
                setAttributes={setAttributes}
                rules={[...textInputMessageRules(attributes.type, attributes.phoneCountryPicker), ...(attributes.match ? ['match'] : [])]}
            />
        </>
    );
};

export default TextInputFieldPanels;
