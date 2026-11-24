import { Button, SelectControl, TextControl } from '@wordpress/components';
import { MediaUpload, MediaUploadCheck } from '@wordpress/block-editor';
import { __ } from '@wordpress/i18n';
import { useState } from '@wordpress/element';

function generateId() {
    return 'cond_' + Math.random().toString(36).substring(2, 9);
}

const OPERATOR_OPTIONS_TEXT = [
    { label: __('equals', 'craftforms'),        value: 'equals' },
    { label: __('not equals', 'craftforms'),    value: 'not-equals' },
    { label: __('is empty', 'craftforms'),      value: 'is-empty' },
    { label: __('is not empty', 'craftforms'),  value: 'is-not-empty' },
];

const OPERATOR_OPTIONS_CHOICE = [
    { label: __('is one of', 'craftforms'),      value: 'one-of' },
    { label: __('includes any of', 'craftforms'), value: 'any-of' },
    { label: __('includes all of', 'craftforms'), value: 'all-of' },
    { label: __('none of', 'craftforms'),        value: 'none-of' },
    { label: __('is empty', 'craftforms'),       value: 'is-empty' },
    { label: __('is not empty', 'craftforms'),   value: 'is-not-empty' },
];

const CHIP_OPERATORS = ['one-of', 'any-of', 'all-of', 'none-of'];

const ConditionRow = ({ condition, index, total, formFields, onUpdate, onRemove }) => {
    const { field, operator, value, values = [] } = condition;

    const fieldObj = formFields.find(f => f.name === field);
    const hasOptions = (fieldObj?.options?.length || 0) > 0;
    const operatorOptions = hasOptions ? OPERATOR_OPTIONS_CHOICE : OPERATOR_OPTIONS_TEXT;
    const isChip = CHIP_OPERATORS.includes(operator);
    const hideValue = operator === 'is-empty' || operator === 'is-not-empty';

    const fieldOptions = [
        { label: __('Select a field…', 'craftforms'), value: '' },
        ...formFields.map(f => ({ label: f.label || f.name, value: f.name })),
    ];

    const toggleValue = (val) => {
        const next = values.includes(val) ? values.filter(v => v !== val) : [...values, val];
        onUpdate({ ...condition, values: next });
    };

    const handleFieldChange = (newField) => {
        const newFieldObj = formFields.find(f => f.name === newField);
        const newHasOptions = (newFieldObj?.options?.length || 0) > 0;
        onUpdate({
            ...condition,
            field: newField,
            operator: newHasOptions ? 'one-of' : 'equals',
            value: '',
            values: [],
        });
    };

    return (
        <div className="cf-condition-row">
            <div className="cf-condition-row__header">
                <span className="cf-condition-row__title">
                    {__('Condition', 'craftforms')} {index + 1}
                </span>
                {total > 1 && (
                    <Button
                        className="cf-condition-row__remove"
                        variant="tertiary"
                        isDestructive
                        onClick={onRemove}
                    >
                        {__('Remove', 'craftforms')}
                    </Button>
                )}
            </div>

            {formFields.length === 0 ? (
                <p className="cf-condition-row__no-fields">
                    {__('No fields available. Connect a form above.', 'craftforms')}
                </p>
            ) : (
                <>
                    <SelectControl
                        label={__('Field', 'craftforms')}
                        value={field}
                        options={fieldOptions}
                        onChange={handleFieldChange}
                        __nextHasNoMarginBottom
                    />

                    <div className="cf-condition-row__field">
                        <SelectControl
                            label={__('Operator', 'craftforms')}
                            value={operator}
                            options={operatorOptions}
                            onChange={(op) => onUpdate({ ...condition, operator: op, value: '', values: [] })}
                            __nextHasNoMarginBottom
                        />
                    </div>

                    {!hideValue && (
                        <div className="cf-condition-row__field">
                            {isChip && hasOptions && fieldObj.options.length > 0 ? (
                                <>
                                    <label className="cf-value-chips__label">
                                        {__('Values', 'craftforms')}
                                    </label>
                                    <div className="cf-value-chips">
                                        {fieldObj.options.map(opt => {
                                            const val = opt.value ?? opt.label;
                                            const selected = values.includes(val);
                                            return (
                                                <button
                                                    key={val}
                                                    type="button"
                                                    onClick={() => toggleValue(val)}
                                                    className={`cf-value-chip${selected ? ' cf-value-chip--selected' : ''}`}
                                                >
                                                    {opt.label}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </>
                            ) : !isChip ? (
                                <TextControl
                                    label={__('Value', 'craftforms')}
                                    value={value}
                                    onChange={(v) => onUpdate({ ...condition, value: v })}
                                    __nextHasNoMarginBottom
                                />
                            ) : null}
                        </div>
                    )}
                </>
            )}
        </div>
    );
};

const ImageRuleEditor = ({ rule, formFields, onSave, onCancel }) => {
    const [image, setImage] = useState(rule?.image || null);
    const [conditions, setConditions] = useState(
        rule?.conditions?.length > 0
            ? rule.conditions
            : [{ id: generateId(), field: '', operator: 'equals', value: '', values: [] }]
    );
    const [conditionLogic, setConditionLogic] = useState(rule?.conditionLogic || 'and');

    const updateCondition = (index, updated) => {
        setConditions(prev => prev.map((c, i) => i === index ? updated : c));
    };

    const addCondition = () => {
        setConditions(prev => [
            ...prev,
            { id: generateId(), field: '', operator: 'equals', value: '', values: [] },
        ]);
    };

    const removeCondition = (index) => {
        setConditions(prev => prev.filter((_, i) => i !== index));
    };

    const isValid = !!image?.url && conditions.every(c => !!c.field);

    const handleSave = () => {
        if (!isValid) return;
        onSave({ image, conditions, conditionLogic });
    };

    return (
        <div className="cf-rule-editor">
            <div className="cf-rule-editor__section">
                <label className="cf-rule-editor__label">
                    {__('Show this image', 'craftforms')}
                </label>

                <MediaUploadCheck>
                    <MediaUpload
                        onSelect={(media) => setImage({
                            id: media.id,
                            url: media.url,
                            thumbUrl: media.sizes?.thumbnail?.url || media.url,
                            alt: media.alt || '',
                        })}
                        allowedTypes={['image']}
                        value={image?.id}
                        render={({ open }) => (
                            <div className="cf-rule-editor__image-row">
                                {image?.url ? (
                                    <img
                                        src={image.thumbUrl || image.url}
                                        alt={image.alt}
                                        className="cf-rule-editor__image-preview"
                                        onClick={open}
                                    />
                                ) : (
                                    <div className="cf-rule-editor__image-placeholder" onClick={open}>
                                        <span className="cf-rule-editor__image-placeholder-icon">+</span>
                                    </div>
                                )}
                                <Button className="cf-rule-editor__image-btn" variant="secondary" onClick={open}>
                                    {image?.url ? __('Change', 'craftforms') : __('Select image', 'craftforms')}
                                </Button>
                                {image?.url && (
                                    <Button className="cf-rule-editor__image-btn" variant="tertiary" isDestructive onClick={() => setImage(null)}>
                                        {__('Remove', 'craftforms')}
                                    </Button>
                                )}
                            </div>
                        )}
                    />
                </MediaUploadCheck>
            </div>

            <div className="cf-rule-editor__section">
                <label className="cf-rule-editor__label">
                    {__('When', 'craftforms')}
                </label>

                {conditions.map((cond, idx) => (
                    <ConditionRow
                        key={cond.id}
                        condition={cond}
                        index={idx}
                        total={conditions.length}
                        formFields={formFields}
                        onUpdate={(updated) => updateCondition(idx, updated)}
                        onRemove={() => removeCondition(idx)}
                    />
                ))}

                {conditions.length >= 2 && (
                    <div className="cf-logic-toggle">
                        <label className="cf-logic-toggle__label">
                            {__('Conditions match', 'craftforms')}
                        </label>
                        <div className="cf-logic-toggle__buttons">
                            {['and', 'or'].map(l => (
                                <button
                                    key={l}
                                    type="button"
                                    onClick={() => setConditionLogic(l)}
                                    className={`cf-logic-toggle__btn${conditionLogic === l ? ' cf-logic-toggle__btn--active' : ''}`}
                                >
                                    {l === 'and' ? __('ALL (AND)', 'craftforms') : __('ANY (OR)', 'craftforms')}
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                <Button
                    className="cf-add-condition-btn"
                    variant="tertiary"
                    onClick={addCondition}
                >
                    {__('+ Add condition', 'craftforms')}
                </Button>
            </div>

            <div className="cf-rule-editor__footer">
                <Button variant="secondary" onClick={onCancel}>{__('Cancel', 'craftforms')}</Button>
                <Button variant="primary" onClick={handleSave} disabled={!isValid}>
                    {__('Save Rule', 'craftforms')}
                </Button>
            </div>
        </div>
    );
};

export default ImageRuleEditor;
