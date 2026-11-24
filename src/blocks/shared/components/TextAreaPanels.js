import { PanelBody, TextControl, ToggleControl, SelectControl, RangeControl } from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import { isInsideCompositeBlock } from '../utils/composite-parent-detection';
import ValidationMessagesPanel from './ValidationMessagesPanel';

/**
 * TextAreaPanels Component
 *
 * Inspector control panels for the Textarea block
 * Refactored from TextAreaFields to use PanelBody instead of tabs
 */
const TextAreaPanels = ({ attributes, setAttributes }) => {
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
                <RangeControl
                    label={__('Rows', 'craftforms')}
                    value={attributes.rows || 4}
                    onChange={(value) => setAttributes({ rows: value })}
                    min={1}
                    max={20}
                />
                <RangeControl
                    label={__('Columns', 'craftforms')}
                    value={attributes.cols || 50}
                    onChange={(value) => setAttributes({ cols: value })}
                    min={10}
                    max={100}
                />
                <SelectControl
                    label={__('Resize', 'craftforms')}
                    value={attributes.resize || 'both'}
                    options={[
                        { label: 'Both', value: 'both' },
                        { label: 'Vertical', value: 'vertical' },
                        { label: 'Horizontal', value: 'horizontal' },
                        { label: 'None', value: 'none' },
                    ]}
                    onChange={(value) => setAttributes({ resize: value })}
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
                    onChange={(value) => setAttributes({ minlength: value ? parseInt(value) : '' })}
                />
                <TextControl
                    label={__('Maximum Length', 'craftforms')}
                    type="number"
                    value={attributes.maxlength || ''}
                    onChange={(value) => setAttributes({ maxlength: value ? parseInt(value) : '' })}
                />
            </PanelBody>}

            {!isInsideComposite && (
                <ValidationMessagesPanel
                    attributes={attributes}
                    setAttributes={setAttributes}
                    rules={['required', 'minlength', 'maxlength']}
                />
            )}
        </>
    );
};

export default TextAreaPanels;
