import { PanelBody, TextControl, ToggleControl, SelectControl } from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import { CatalogItemsSource, CustomFieldSource, PostChoicesSource } from '../pro-slots';
import sanitizeFieldName from '../../../helpers/sanitizeFieldName';
import ValidationMessagesPanel from './ValidationMessagesPanel';
import OptionsEditor from './OptionsEditor';
import { applyGeneratedChoices } from '../utils/apply-generated-choices';
import CollapsibleSection from './CollapsibleSection';
import ExpressionFieldLabel from './ExpressionFieldLabel';
import DynamicValidationPanel from './DynamicValidationPanel';

/**
 * SelectFieldPanels Component
 *
 * Inspector control panels for the Select Field block
 */
const SelectFieldPanels = ({ attributes, setAttributes }) => {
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
                <ToggleControl
                    label={__('Multiple Selection', 'craftforms')}
                    checked={attributes.multiple || false}
                    onChange={(value) => setAttributes({ multiple: value })}
                    help={__('Allow users to select multiple options', 'craftforms')}
                />
            </PanelBody>

            <PanelBody title={__('Options', 'craftforms')} initialOpen={true}>
                <CatalogItemsSource attributes={attributes} setAttributes={setAttributes} />
                <CustomFieldSource attributes={attributes} setAttributes={setAttributes} />
                <PostChoicesSource attributes={attributes} setAttributes={setAttributes} plainList />
                {!['catalog', 'custom_field', 'posts'].includes(attributes.optionsSource) && (
                <OptionsEditor
                    options={attributes.options || []}
                    onChange={(options) => setAttributes({ options })}
                    plainList
                    withGroups
                    onGenerate={(generated) => {
                        // A select has no option style or filters: only the list and the sync.
                        const { options: opts, sync } = generated;
                        const patch = applyGeneratedChoices(attributes, { options: opts, sync });
                        setAttributes(patch);
                    }}
                />
                )}
                <div className="cf-opt-settings">
                    <CollapsibleSection title={__('Options Settings', 'craftforms')} initialOpen={false}>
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
                        {!attributes.multiple && (
                            <ToggleControl
                                label={__('Search box in the list', 'craftforms')}
                                checked={!!attributes.searchable}
                                onChange={(value) => setAttributes({ searchable: value })}
                                help={__('Visitors can type to find an option. Good for long lists, like countries.', 'craftforms')}
                            />
                        )}
                    </CollapsibleSection>
                </div>
            </PanelBody>


            <PanelBody title={__('Validation', 'craftforms')} initialOpen={false}>
                <ToggleControl
                    label={__('Required', 'craftforms')}
                    checked={attributes.required || false}
                    onChange={(value) => setAttributes({ required: value })}
                />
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
                rules={['required']}
            />

        </>
    );
};

export default SelectFieldPanels;
