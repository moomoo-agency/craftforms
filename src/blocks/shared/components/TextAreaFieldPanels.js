import { PanelBody, TextControl, ToggleControl, SelectControl, RangeControl } from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import sanitizeFieldName from '../../../helpers/sanitizeFieldName';
import ValidationMessagesPanel from './ValidationMessagesPanel';

/**
 * TextAreaFieldPanels Component
 *
 * Inspector control panels for the Textarea Field block
 */
const TextAreaFieldPanels = ({ attributes, setAttributes }) => {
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
                    label={__('Default Value', 'craftforms')}
                    value={attributes.value || ''}
                    onChange={(value) => setAttributes({ value: value })}
                />
                <ToggleControl
                    label={__('Rich text editor', 'craftforms')}
                    checked={!!attributes.richText}
                    onChange={(value) => setAttributes({ richText: value })}
                    help={__('Visitors can format their text: bold, italic, lists and links, and with the Full toolbar headings and quotes. Good for content sent to Create Post. The text is cleaned on the server; emails show it as plain text.', 'craftforms')}
                />
                {attributes.richText && (
                    <SelectControl
                        label={__('Toolbar', 'craftforms')}
                        value={attributes.richToolbar || 'basic'}
                        options={[
                            { label: __('Basic: bold, italic, lists, link', 'craftforms'), value: 'basic' },
                            { label: __('Full: also headings, quote, underline, strikethrough, undo', 'craftforms'), value: 'full' },
                        ]}
                        onChange={(value) => setAttributes({ richToolbar: value })}
                    />
                )}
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
                    checked={attributes.readOnly || false}
                    onChange={(value) => setAttributes({ readOnly: value })}
                />
                <TextControl
                    label={__('Auto Complete', 'craftforms')}
                    value={attributes.autoComplete || ''}
                    onChange={(value) => setAttributes({ autoComplete: value })}
                />
            </PanelBody>

            <PanelBody title={__('Validation', 'craftforms')} initialOpen={false}>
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
            </PanelBody>

            <ValidationMessagesPanel
                attributes={attributes}
                setAttributes={setAttributes}
                rules={['required', 'minlength', 'maxlength']}
            />
        </>
    );
};

export default TextAreaFieldPanels;
