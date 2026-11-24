import { PanelBody, TextControl, ToggleControl, Button, SelectControl } from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import { isInsideCompositeBlock } from '../utils/composite-parent-detection';
import slugify from '../../../helpers/slugify';
import ValidationMessagesPanel from './ValidationMessagesPanel';
import ExpressionFieldLabel from './ExpressionFieldLabel';
import DynamicValidationPanel from './DynamicValidationPanel';

/**
 * OptionField Component
 * Helper component for rendering individual option fields in the Select block
 */
const OptionField = ({ option, index, total, onChange, onRemove, onMoveUp, onMoveDown, onLabelBlur }) => (
    <div key={index} style={{
        marginBottom: '12px',
        padding: '12px',
        border: '1px solid var(--cf-border, #dcdcde)',
        borderRadius: '4px',
        backgroundColor: 'var(--cf-surface-subtle, #f6f7f7)'
    }}>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '8px', gap: '4px' }}>
            <Button
                icon="arrow-up-alt2"
                label={__('Move up', 'craftforms')}
                showTooltip={false}
                disabled={index === 0}
                onClick={() => onMoveUp(index)}
                size="small"
            />
            <Button
                icon="arrow-down-alt2"
                label={__('Move down', 'craftforms')}
                showTooltip={false}
                disabled={index === total - 1}
                onClick={() => onMoveDown(index)}
                size="small"
            />
        </div>
        <TextControl
            label={__('Label', 'craftforms')}
            value={option.label || ''}
            onChange={(value) => onChange(index, 'label', value)}
            onBlur={() => onLabelBlur(index)}
        />
        <TextControl
            label={__('Value', 'craftforms')}
            value={option.value || ''}
            onChange={(value) => onChange(index, 'value', value)}
        />
        <Button
            isDestructive
            onClick={() => onRemove(index)}
            style={{ marginTop: '8px' }}
        >
            {__('Remove Option', 'craftforms')}
        </Button>
    </div>
);

/**
 * SelectPanels Component
 *
 * Inspector control panels for the Select block
 * Refactored from SelectFields to use PanelBody instead of tabs
 */
const SelectPanels = ({ attributes, setAttributes }) => {
    const isInsideComposite = isInsideCompositeBlock();

    // Handle option changes
    const handleOptionChange = (index, field, value) => {
        const options = attributes.options || [];
        if (!options[index]) return;

        const newOptions = [...options];
        newOptions[index] = { ...newOptions[index], [field]: value };
        setAttributes({ options: newOptions });
    };

    // Add new option
    const addOption = () => {
        const currentOptions = attributes.options || [];
        setAttributes({
            options: [...currentOptions, { label: '', value: '' }]
        });
    };

    // Remove option
    const removeOption = (index) => {
        const options = attributes.options || [];
        const newOptions = [...options];
        newOptions.splice(index, 1);
        setAttributes({ options: newOptions });
    };

    // Move option up
    const moveOptionUp = (index) => {
        if (index <= 0) return;
        const options = attributes.options || [];
        const newOptions = [...options];
        const [moved] = newOptions.splice(index, 1);
        newOptions.splice(index - 1, 0, moved);
        setAttributes({ options: newOptions });
    };

    // Move option down
    const moveOptionDown = (index) => {
        const options = attributes.options || [];
        if (index >= options.length - 1) return;
        const newOptions = [...options];
        const [moved] = newOptions.splice(index, 1);
        newOptions.splice(index + 1, 0, moved);
        setAttributes({ options: newOptions });
    };

    // Handle label blur - auto-fill value from label if value is empty
    const handleLabelBlur = (index) => {
        const options = attributes.options || [];
        const option = options[index];

        // Only auto-fill if label exists and value is empty
        if (option && option.label && !option.value) {
            const newOptions = [...options];
            newOptions[index] = { ...option, value: slugify(option.label) };
            setAttributes({ options: newOptions });
        }
    };

    return (
        <>
            {!isInsideComposite && <PanelBody title={__('General', 'craftforms')} initialOpen={true}>
                <TextControl
                    label={__('Field Name', 'craftforms')}
                    value={attributes.name || ''}
                    onChange={(value) => setAttributes({ name: value })}
                />
                <ToggleControl
                    label={__('Multiple Selection', 'craftforms')}
                    checked={attributes.multiple || false}
                    onChange={(value) => setAttributes({ multiple: value })}
                />
                <ToggleControl
                    label={__('Disabled', 'craftforms')}
                    checked={attributes.disabled || false}
                    onChange={(value) => setAttributes({ disabled: value })}
                />
            </PanelBody>}

            {!isInsideComposite && <PanelBody title={__('Validation', 'craftforms')} initialOpen={false}>
                <ToggleControl
                    label={__('Required', 'craftforms')}
                    checked={attributes.required || false}
                    onChange={(value) => setAttributes({ required: value })}
                />
            </PanelBody>}

            {!isInsideComposite && <DynamicValidationPanel attributes={attributes}>
                <p style={{ fontSize: 12, color: 'var(--cf-text-subtle, #646970)', marginBottom: 12 }}>
                    {__('Advanced. Expression that resolves to true/false to make this field required at runtime. Leave blank to use the static Required toggle above.', 'craftforms')}
                </p>
                <TextControl
                    label={<ExpressionFieldLabel label={__('Required (expression)', 'craftforms')} value={attributes.cfRequired} onChange={(v) => setAttributes({ cfRequired: v })} />}
                    value={attributes.cfRequired || ''}
                    onChange={(value) => setAttributes({ cfRequired: value })}
                    help={__('E.g. some_field or some_flag == "yes"', 'craftforms')}
                />
            </DynamicValidationPanel>}

            {!isInsideComposite && (
                <ValidationMessagesPanel
                    attributes={attributes}
                    setAttributes={setAttributes}
                    rules={['required']}
                />
            )}

            {!isInsideComposite && <PanelBody title={__('Options', 'craftforms')} initialOpen={false}>
                <div style={{ margin: '16px 0' }}>
                    <h4>{__('Options', 'craftforms')}</h4>
                    {(attributes.options || []).map((option, index) => (
                        <OptionField
                            key={index}
                            option={option}
                            index={index}
                            total={(attributes.options || []).length}
                            onChange={handleOptionChange}
                            onRemove={removeOption}
                            onMoveUp={moveOptionUp}
                            onMoveDown={moveOptionDown}
                            onLabelBlur={handleLabelBlur}
                        />
                    ))}
                    <Button
                        variant="secondary"
                        onClick={addOption}
                        style={{ marginTop: '8px' }}
                    >
                        {__('Add Option', 'craftforms')}
                    </Button>
                </div>
                <SelectControl
                    label={__('Default Value', 'craftforms')}
                    value={attributes.defaultValue || ''}
                    options={[
                        { label: __('— Select —', 'craftforms'), value: '' },
                        ...(attributes.options || []).map((option) => ({
                            label: option.label || option.value,
                            value: option.value
                        }))
                    ]}
                    onChange={(value) => setAttributes({ defaultValue: value })}
                />
                {!attributes.defaultValue && (
                    <TextControl
                        label={__('Placeholder', 'craftforms')}
                        value={attributes.placeholder || ''}
                        placeholder={__('— Select —', 'craftforms')}
                        onChange={(value) => setAttributes({ placeholder: value })}
                        help={__('Shown until a choice is made. Leave empty for the default.', 'craftforms')}
                    />
                )}
            </PanelBody>}
        </>
    );
};

export default SelectPanels;
