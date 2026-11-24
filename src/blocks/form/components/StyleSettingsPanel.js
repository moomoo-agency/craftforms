import { PanelBody, ToggleControl, __experimentalUnitControl as UnitControl } from '@wordpress/components';
import { PanelColorSettings } from '@wordpress/block-editor';
import { __ } from '@wordpress/i18n';

const StyleSettingsPanel = ({ styleVars, setStyleVar, isModern, disableValidState, setDisableValidState }) => {
    const sharedColorSettings = [
        {
            value: styleVars['cf-color-invalid'] || undefined,
            onChange: (v) => setStyleVar('cf-color-invalid', v ?? ''),
            label: __('Invalid state color', 'craftforms'),
        },
        {
            value: styleVars['cf-color-valid'] || undefined,
            onChange: (v) => setStyleVar('cf-color-valid', v ?? ''),
            label: __('Valid state color', 'craftforms'),
        },
        {
            value: styleVars['cf-color-error-text'] || undefined,
            onChange: (v) => setStyleVar('cf-color-error-text', v ?? ''),
            label: __('Error message color', 'craftforms'),
        },
    ];

    const modernColorSettings = [
        {
            value: styleVars['cf-modern-input-bg'] || undefined,
            onChange: (v) => setStyleVar('cf-modern-input-bg', v ?? ''),
            label: __('Input Background', 'craftforms'),
        },
        {
            value: styleVars['cf-modern-input-color'] || undefined,
            onChange: (v) => setStyleVar('cf-modern-input-color', v ?? ''),
            label: __('Input Text Color', 'craftforms'),
        },
        {
            value: styleVars['cf-modern-input-border-color'] || undefined,
            onChange: (v) => setStyleVar('cf-modern-input-border-color', v ?? ''),
            label: __('Input Border Color', 'craftforms'),
        },
        {
            value: styleVars['cf-modern-focus-color'] || undefined,
            onChange: (v) => setStyleVar('cf-modern-focus-color', v ?? ''),
            label: __('Focus Color', 'craftforms'),
        },
        {
            value: styleVars['cf-modern-placeholder-color'] || undefined,
            onChange: (v) => setStyleVar('cf-modern-placeholder-color', v ?? ''),
            label: __('Placeholder Color', 'craftforms'),
        },
    ];

    return (
        <>
            <PanelColorSettings
                title={__('Validation Feedback', 'craftforms')}
                initialOpen={false}
                colorSettings={sharedColorSettings}
            >
                <ToggleControl
                    __nextHasNoMarginBottom
                    label={__('Disable valid field highlight', 'craftforms')}
                    help={disableValidState
                        ? __('Correctly filled fields keep their normal look. Invalid fields are still marked so visitors can fix them.', 'craftforms')
                        : __('Fields and their labels turn the valid color once the visitor fills them in correctly.', 'craftforms')}
                    checked={disableValidState}
                    onChange={setDisableValidState}
                />
                <p className="components-base-control__help">
                    {__('The colors apply to the input border and the label.', 'craftforms')}
                </p>
            </PanelColorSettings>
            <PanelBody title={__('Global Spacing', 'craftforms')} initialOpen={false}>
                <UnitControl
                    label={__('Form Gap', 'craftforms')}
                    value={styleVars['cf-form-gap'] || ''}
                    onChange={(v) => setStyleVar('cf-form-gap', v ?? '')}
                    help={__('Gap between form fields. Default: 2rem', 'craftforms')}
                />
                <UnitControl
                    label={__('Input Padding', 'craftforms')}
                    value={styleVars['cf-input-padding'] || ''}
                    onChange={(v) => setStyleVar('cf-input-padding', v ?? '')}
                    help={__('Default: 0.5rem', 'craftforms')}
                />
                <UnitControl
                    label={__('Field Gap', 'craftforms')}
                    value={styleVars['cf-field-gap'] || ''}
                    onChange={(v) => setStyleVar('cf-field-gap', v ?? '')}
                    help={__('Gap between label, input, and error message. Default: 0.5rem', 'craftforms')}
                />
                <UnitControl
                    label={__('Options Gap', 'craftforms')}
                    value={styleVars['cf-options-gap'] || ''}
                    onChange={(v) => setStyleVar('cf-options-gap', v ?? '')}
                    help={__('Gap between radio/checkbox options. Default: 0.5rem', 'craftforms')}
                />
                <UnitControl
                    label={__('Error Message Font Size', 'craftforms')}
                    value={styleVars['cf-error-font-size'] || ''}
                    onChange={(v) => setStyleVar('cf-error-font-size', v ?? '')}
                    help={__('Default: 0.8em. Applies to all error messages; can be overridden per block.', 'craftforms')}
                />
            </PanelBody>
            {isModern && (
                <>
                    <PanelColorSettings
                        title={__('Modern Style Colors', 'craftforms')}
                        initialOpen={false}
                        colorSettings={modernColorSettings}
                    />
                    <PanelBody title={__('Modern Style Dimensions', 'craftforms')} initialOpen={false}>
                        <UnitControl
                            label={__('Input Border Radius', 'craftforms')}
                            value={styleVars['cf-modern-input-border-radius'] || ''}
                            onChange={(v) => setStyleVar('cf-modern-input-border-radius', v ?? '')}
                            help={__('Default: 0.25rem', 'craftforms')}
                        />
                    </PanelBody>
                </>
            )}
        </>
    );
};

export default StyleSettingsPanel;
