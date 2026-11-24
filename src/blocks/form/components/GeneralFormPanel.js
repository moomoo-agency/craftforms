import { PanelBody, ToggleControl, SelectControl } from '@wordpress/components';
import { __ } from '@wordpress/i18n';

// Lives in the block's collapsed "Developer" panel (ReInitButton), not in General.
export const DebugModeToggle = ({ debugMode, setDebugMode }) => (
    <ToggleControl
        label={__('(Advanced) Enable Debug Mode', 'craftforms')}
        checked={debugMode || false}
        onChange={setDebugMode}
        help={__('Enable debug mode to see detailed form submission information in the dedicated panel-console.', 'craftforms')}
    />
);

const GeneralFormPanel = ({ errorMessagesStyle, setErrorMessagesStyle }) => {
    return (
        <>
            <PanelBody title={__('General', 'craftforms')} initialOpen={true}>
                <SelectControl
                    label={__('Error messages style', 'craftforms')}
                    value={errorMessagesStyle || 'modern'}
                    options={[
                        { label: __('Modern (popover, no layout shift)', 'craftforms'), value: 'modern' },
                        { label: __('Legacy (inline)', 'craftforms'), value: 'default' },
                    ]}
                    onChange={setErrorMessagesStyle}
                    help={__('Modern uses the Popover API — errors appear without pushing other fields.', 'craftforms')}
                />
            </PanelBody>
        </>
    );
};

export default GeneralFormPanel;
