import { PanelBody, SelectControl, TextControl } from '@wordpress/components';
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
            <SelectControl
                label={__('Width', 'craftforms')}
                value={attributes.width ? String(attributes.width) : ''}
                options={[
                    { label: __('Auto (fits the text)', 'craftforms'), value: '' },
                    { label: '25%', value: '25' },
                    { label: '50%', value: '50' },
                    { label: '75%', value: '75' },
                    { label: '100%', value: '100' },
                ]}
                onChange={(value) => setAttributes({ width: value ? Number(value) : undefined })}
                help={__('Of the form\'s width. On phones the button always takes the full width.', 'craftforms')}
                __nextHasNoMarginBottom
            />
        </PanelBody>
    );
};

export default SubmitButtonPanels;
