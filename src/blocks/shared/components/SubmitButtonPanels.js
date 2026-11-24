import { PanelBody, TextControl } from '@wordpress/components';
import { __ } from '@wordpress/i18n';

/**
 * SubmitButtonPanels Component
 *
 * Inspector control panels for the Submit Button block
 * Refactored from SubmitButtonFields to use PanelBody instead of tabs
 */
const SubmitButtonPanels = ({ attributes, setAttributes }) => {
    return (
        <PanelBody title={__('General', 'craftforms')} initialOpen={true}>
            <TextControl
                label={__('Button Label', 'craftforms')}
                value={attributes.label || ''}
                onChange={(value) => setAttributes({ label: value })}
                help={__('The text displayed on the submit button', 'craftforms')}
            />
        </PanelBody>
    );
};

export default SubmitButtonPanels;
