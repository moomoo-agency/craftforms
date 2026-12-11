import { PanelBody, TextControl, ToggleControl, SelectControl, __experimentalNumberControl as NumberControl, ColorPicker, Button } from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import { CustomFieldSource, PostChoicesSource } from '../pro-slots';
import { useState } from '@wordpress/element';
import sanitizeFieldName from '../../../helpers/sanitizeFieldName';
import OptionsEditor from './OptionsEditor';
import ChoiceFilterPanel from './ChoiceFilterPanel';
import { applyGeneratedChoices } from '../utils/apply-generated-choices';
import CollapsibleSection from './CollapsibleSection';
import ValidationMessagesPanel from './ValidationMessagesPanel';
import ExpressionFieldLabel from './ExpressionFieldLabel';
import DynamicValidationPanel from './DynamicValidationPanel';

/**
 * CheckboxesFieldPanels Component
 *
 * Inspector control panels for the Checkboxes Field block
 */
const ColorField = ({ label, value, onChange }) => {
    const [open, setOpen] = useState(false);
    return (
        <div style={{ marginBottom: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}
                onClick={() => setOpen(o => !o)}>
                <span style={{ fontSize: '12px', fontWeight: 500, textTransform: 'uppercase', color: 'var(--cf-text, #1e1e1e)' }}>{label}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {value && (
                        <span style={{ display: 'inline-block', width: '16px', height: '16px', borderRadius: '2px', background: value, border: '1px solid rgba(0,0,0,0.15)' }} />
                    )}
                    <Button isSmall variant="tertiary" onClick={(e) => { e.stopPropagation(); if (value) onChange(''); else setOpen(true); }}>
                        {value ? __('Clear', 'craftforms') : __('Set', 'craftforms')}
                    </Button>
                </div>
            </div>
            {open && (
                <ColorPicker
                    color={value || '#000000'}
                    onChange={onChange}
                    enableAlpha={false}
                />
            )}
        </div>
    );
};

const CheckboxesFieldPanels = ({ attributes, setAttributes }) => {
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
                <ToggleControl
                    label={__('Disabled', 'craftforms')}
                    checked={attributes.disabled || false}
                    onChange={(value) => setAttributes({ disabled: value })}
                />
            </PanelBody>

            <PanelBody title={__('Options', 'craftforms')} initialOpen={true}>
                <CustomFieldSource attributes={attributes} setAttributes={setAttributes} />
                <PostChoicesSource attributes={attributes} setAttributes={setAttributes} />
                {!['custom_field', 'posts'].includes(attributes.optionsSource) && (
                <OptionsEditor
                    options={attributes.options || []}
                    onChange={(options) => setAttributes({ options })}
                    withChecked={true}
                    optionStyle={attributes.optionStyle || 'default'}
                    facets={attributes.choiceFilter?.enabled ? (attributes.choiceFilter.facets || []).filter(f => f.key) : []}
                    onGenerate={(generated) => setAttributes(applyGeneratedChoices(attributes, generated))}
                    withGroups
                />
                )}
                <div className="cf-opt-settings">
                <CollapsibleSection title={__('Options Settings', 'craftforms')} initialOpen={false}>
                <SelectControl
                    label={__('Option Style', 'craftforms')}
                    value={attributes.optionStyle || 'default'}
                    options={[
                        { label: __('Default', 'craftforms'),       value: 'default' },
                        { label: __('Cards', 'craftforms'),          value: 'card'    },
                        { label: __('Color Swatches', 'craftforms'), value: 'color'   },
                        { label: __('Image Swatches', 'craftforms'), value: 'image'   },
                        { label: __('Text Swatches', 'craftforms'),  value: 'text'    },
                    ]}
                    onChange={(value) => setAttributes({ optionStyle: value })}
                />
                {attributes.optionStyle === 'default' && (
                    <NumberControl
                        label={__('Option Font Size (px)', 'craftforms')}
                        value={attributes.optionFontSize > 0 ? attributes.optionFontSize : ''}
                        placeholder={__('inherit', 'craftforms')}
                        onChange={(v) => setAttributes({ optionFontSize: parseInt(v, 10) || 0 })}
                        min={0}
                        max={96}
                    />
                )}
                {(attributes.optionStyle === 'color' || attributes.optionStyle === 'image' || attributes.optionStyle === 'text') && (
                    <>
                        {(attributes.optionStyle === 'color' || attributes.optionStyle === 'image') && (
                            <SelectControl
                                label={__('Swatch Shape', 'craftforms')}
                                value={attributes.optionShape || 'square'}
                                options={[
                                    { label: __('Square', 'craftforms'), value: 'square' },
                                    { label: __('Circle', 'craftforms'), value: 'circle' },
                                ]}
                                onChange={(value) => setAttributes({ optionShape: value })}
                            />
                        )}
                        <div style={{ display: 'flex', gap: '8px' }}>
                            <NumberControl
                                label={__('Width (px)', 'craftforms')}
                                value={attributes.optionSwatchWidth > 0 ? attributes.optionSwatchWidth : ''}
                                placeholder={__('auto', 'craftforms')}
                                onChange={(value) => setAttributes({ optionSwatchWidth: parseInt(value, 10) || 0 })}
                                min={0}
                                max={200}
                            />
                            <NumberControl
                                label={__('Height (px)', 'craftforms')}
                                value={attributes.optionSwatchHeight > 0 ? attributes.optionSwatchHeight : ''}
                                placeholder={__('auto', 'craftforms')}
                                onChange={(value) => setAttributes({ optionSwatchHeight: parseInt(value, 10) || 0 })}
                                min={0}
                                max={200}
                            />
                        </div>
                    </>
                )}
                {attributes.optionStyle === 'card' && (
                    <div style={{ display: 'flex', gap: '8px' }}>
                        <NumberControl
                            label={__('Image Width (px)', 'craftforms')}
                            value={attributes.optionCardImgWidth > 0 ? attributes.optionCardImgWidth : ''}
                            placeholder="300"
                            onChange={(value) => setAttributes({ optionCardImgWidth: parseInt(value, 10) || 0 })}
                            min={0}
                            max={600}
                        />
                        <NumberControl
                            label={__('Image Height (px)', 'craftforms')}
                            value={attributes.optionCardImgHeight > 0 ? attributes.optionCardImgHeight : ''}
                            placeholder="110"
                            onChange={(value) => setAttributes({ optionCardImgHeight: parseInt(value, 10) || 0 })}
                            min={0}
                            max={600}
                        />
                    </div>
                )}
                </CollapsibleSection>
                </div>
            </PanelBody>

            <ChoiceFilterPanel attributes={attributes} setAttributes={setAttributes} />

            <PanelBody title={__('Validation', 'craftforms')} initialOpen={false}>
                <ToggleControl
                    label={__('Required', 'craftforms')}
                    checked={attributes.required || false}
                    onChange={(value) => setAttributes({ required: value })}
                    help={__('When enabled, at least one option must be selected', 'craftforms')}
                />
                {attributes.required && (
                    <>
                        <NumberControl
                            label={__('Minimum selections', 'craftforms')}
                            value={attributes.min || 0}
                            onChange={(value) => setAttributes({ min: parseInt(value, 10) || 0 })}
                            min={0}
                            help={__('Minimum number of options that must be selected (0 for none)', 'craftforms')}
                        />
                        <NumberControl
                            label={__('Maximum selections', 'craftforms')}
                            value={attributes.max || 0}
                            onChange={(value) => setAttributes({ max: parseInt(value, 10) || 0 })}
                            min={0}
                            help={__('Maximum number of options that can be selected (0 for unlimited)', 'craftforms')}
                        />
                    </>
                )}
            </PanelBody>

            <DynamicValidationPanel attributes={attributes}>
                <p style={{ fontSize: 12, color: 'var(--cf-text-subtle, #646970)', marginBottom: 12 }}>
                    {__('Advanced. Expression that resolves to true/false to make this field required at runtime. Leave blank to use the static Required toggle above.', 'craftforms')}
                </p>
                <TextControl
                    label={<ExpressionFieldLabel label={__('Required (expression)', 'craftforms')} value={attributes.cfRequired} onChange={(v) => setAttributes({ cfRequired: v })} />}
                    value={attributes.cfRequired || ''}
                    onChange={(value) => setAttributes({ cfRequired: value })}
                    help={__('E.g. some_field or some_flag == "yes"', 'craftforms')}
                />
            </DynamicValidationPanel>

            <ValidationMessagesPanel
                attributes={attributes}
                setAttributes={setAttributes}
                rules={['required', 'min', 'max']}
            />

            {attributes.optionStyle === 'text' && (
                <PanelBody title={__('Text Swatch Style', 'craftforms')} initialOpen={false}>
                    <p style={{ fontSize: '12px', color: 'var(--cf-text-subtle, #646970)', margin: '0 0 12px' }}>
                        {__('These settings apply only to options in Text Swatches mode.', 'craftforms')}
                    </p>

                    <ToggleControl
                        label={__('Show annotation inside swatch', 'craftforms')}
                        help={__('Render the option annotation inside the styled swatch pill so it shares the swatch colors.', 'craftforms')}
                        checked={!!attributes.textSwatchAnnotationInside}
                        onChange={(v) => setAttributes({ textSwatchAnnotationInside: v })}
                    />

                    <p style={{ fontSize: '12px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--cf-text, #1e1e1e)', margin: '12px 0 8px' }}>
                        {__('Typography', 'craftforms')}
                    </p>
                    <div style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
                        <NumberControl
                            label={__('Font Size (px)', 'craftforms')}
                            value={attributes.textSwatchFontSize > 0 ? attributes.textSwatchFontSize : ''}
                            placeholder={__('inherit', 'craftforms')}
                            onChange={(v) => setAttributes({ textSwatchFontSize: parseInt(v, 10) || 0 })}
                            min={0}
                            max={96}
                        />
                        <NumberControl
                            label={__('Line Height', 'craftforms')}
                            value={attributes.textSwatchLineHeight > 0 ? attributes.textSwatchLineHeight : ''}
                            placeholder={__('inherit', 'craftforms')}
                            onChange={(v) => setAttributes({ textSwatchLineHeight: parseFloat(v) || 0 })}
                            min={0}
                            step={0.1}
                        />
                    </div>
                    <SelectControl
                        label={__('Font Weight', 'craftforms')}
                        value={attributes.textSwatchFontWeight || ''}
                        options={[
                            { label: __('Inherit', 'craftforms'), value: '' },
                            { label: '300 — Light', value: '300' },
                            { label: '400 — Normal', value: '400' },
                            { label: '500 — Medium', value: '500' },
                            { label: '600 — Semi-bold', value: '600' },
                            { label: '700 — Bold', value: '700' },
                            { label: '800 — Extra-bold', value: '800' },
                        ]}
                        onChange={(v) => setAttributes({ textSwatchFontWeight: v })}
                    />

                    <p style={{ fontSize: '12px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--cf-text, #1e1e1e)', margin: '12px 0 8px' }}>
                        {__('Padding', 'craftforms')}
                    </p>
                    <div style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
                        <NumberControl
                            label={__('Vertical (px)', 'craftforms')}
                            value={attributes.textSwatchPaddingV > 0 ? attributes.textSwatchPaddingV : ''}
                            placeholder="8"
                            onChange={(v) => setAttributes({ textSwatchPaddingV: parseInt(v, 10) || 0 })}
                            min={0}
                            max={100}
                        />
                        <NumberControl
                            label={__('Horizontal (px)', 'craftforms')}
                            value={attributes.textSwatchPaddingH > 0 ? attributes.textSwatchPaddingH : ''}
                            placeholder="16"
                            onChange={(v) => setAttributes({ textSwatchPaddingH: parseInt(v, 10) || 0 })}
                            min={0}
                            max={100}
                        />
                    </div>

                    <p style={{ fontSize: '12px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--cf-text, #1e1e1e)', margin: '12px 0 8px' }}>
                        {__('Border', 'craftforms')}
                    </p>
                    <SelectControl
                        label={__('Style', 'craftforms')}
                        value={attributes.textSwatchBorderStyle || ''}
                        options={[
                            { label: __('Inherit', 'craftforms'), value: '' },
                            { label: __('Solid', 'craftforms'),   value: 'solid' },
                            { label: __('Dashed', 'craftforms'),  value: 'dashed' },
                            { label: __('Dotted', 'craftforms'),  value: 'dotted' },
                            { label: __('None', 'craftforms'),    value: 'none' },
                        ]}
                        onChange={(v) => setAttributes({ textSwatchBorderStyle: v })}
                    />
                    <div style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
                        <NumberControl
                            label={__('Width (px)', 'craftforms')}
                            value={attributes.textSwatchBorderWidth > 0 ? attributes.textSwatchBorderWidth : ''}
                            placeholder="1"
                            onChange={(v) => setAttributes({ textSwatchBorderWidth: parseInt(v, 10) || 0 })}
                            min={0}
                            max={20}
                        />
                        <NumberControl
                            label={__('Radius (px)', 'craftforms')}
                            value={attributes.textSwatchBorderRadius > 0 ? attributes.textSwatchBorderRadius : ''}
                            placeholder="4"
                            onChange={(v) => setAttributes({ textSwatchBorderRadius: parseInt(v, 10) || 0 })}
                            min={0}
                            max={100}
                        />
                    </div>
                    <ColorField
                        label={__('Border Color', 'craftforms')}
                        value={attributes.textSwatchBorderColor}
                        onChange={(v) => setAttributes({ textSwatchBorderColor: v })}
                    />

                    <p style={{ fontSize: '12px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--cf-text, #1e1e1e)', margin: '12px 0 8px' }}>
                        {__('Colors — Default', 'craftforms')}
                    </p>
                    <ColorField
                        label={__('Text Color', 'craftforms')}
                        value={attributes.textSwatchColor}
                        onChange={(v) => setAttributes({ textSwatchColor: v })}
                    />
                    <ColorField
                        label={__('Background', 'craftforms')}
                        value={attributes.textSwatchBackground}
                        onChange={(v) => setAttributes({ textSwatchBackground: v })}
                    />

                    <p style={{ fontSize: '12px', fontWeight: 600, textTransform: 'uppercase', color: 'var(--cf-text, #1e1e1e)', margin: '12px 0 8px' }}>
                        {__('Colors — Selected', 'craftforms')}
                    </p>
                    <ColorField
                        label={__('Text Color', 'craftforms')}
                        value={attributes.textSwatchColorChecked}
                        onChange={(v) => setAttributes({ textSwatchColorChecked: v })}
                    />
                    <ColorField
                        label={__('Background', 'craftforms')}
                        value={attributes.textSwatchBackgroundChecked}
                        onChange={(v) => setAttributes({ textSwatchBackgroundChecked: v })}
                    />
                </PanelBody>
            )}


        </>
    );
};

export default CheckboxesFieldPanels;
