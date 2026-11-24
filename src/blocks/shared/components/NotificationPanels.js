import { PanelBody, SelectControl, ToggleControl, RangeControl, TextareaControl } from '@wordpress/components';
import { __ } from '@wordpress/i18n';

/**
 * NotificationPanels Component
 *
 * Inspector control panels for the Notification block
 * Refactored from NotificationFields to use PanelBody instead of tabs
 */
const NotificationPanels = ({ attributes, setAttributes }) => {
    const mode = attributes.mode || 'classic';

    return (
        <>
        <PanelBody title={__('General', 'craftforms')} initialOpen={true}>
            <SelectControl
                label={__('Display Mode', 'craftforms')}
                value={mode}
                options={[
                    { label: __('Classic (Toast)', 'craftforms'), value: 'classic' },
                    { label: __('Inline', 'craftforms'), value: 'inline' }
                ]}
                onChange={(value) => setAttributes({ mode: value })}
                help={__('Classic displays as a toast notification, inline displays in place.', 'craftforms')}
            />

            {mode === 'classic' && (
                <SelectControl
                    label={__('Position', 'craftforms')}
                    value={attributes.position || 'top-right'}
                    options={[
                        { label: __('Top Left', 'craftforms'), value: 'top-left' },
                        { label: __('Top Center', 'craftforms'), value: 'top-center' },
                        { label: __('Top Right', 'craftforms'), value: 'top-right' },
                        { label: __('Bottom Left', 'craftforms'), value: 'bottom-left' },
                        { label: __('Bottom Center', 'craftforms'), value: 'bottom-center' },
                        { label: __('Bottom Right', 'craftforms'), value: 'bottom-right' }
                    ]}
                    onChange={(value) => setAttributes({ position: value })}
                />
            )}

            <RangeControl
                label={__('Duration (milliseconds)', 'craftforms')}
                value={attributes.duration || 8000}
                onChange={(value) => setAttributes({ duration: value })}
                min={1000}
                max={10000}
                step={500}
                help={__('How long the notification stays visible.', 'craftforms')}
            />

            <ToggleControl
                label={__('Stop timer on hover', 'craftforms')}
                checked={attributes.stopOnFocus !== undefined ? attributes.stopOnFocus : true}
                onChange={(value) => setAttributes({ stopOnFocus: value })}
                help={__('Pause auto-dismiss timer when hovering.', 'craftforms')}
            />

            <ToggleControl
                label={__('Show close button', 'craftforms')}
                checked={attributes.close !== undefined ? attributes.close : true}
                onChange={(value) => setAttributes({ close: value })}
            />
        </PanelBody>
        <PanelBody title={__('Messages', 'craftforms')} initialOpen={false}>
            <TextareaControl
                label={__('Success message', 'craftforms')}
                value={attributes.successMessage || ''}
                onChange={(value) => setAttributes({ successMessage: value })}
                placeholder={__('Leave blank to use the default', 'craftforms')}
                rows={3}
            />
            <TextareaControl
                label={__('Fail message', 'craftforms')}
                value={attributes.failMessage || ''}
                onChange={(value) => setAttributes({ failMessage: value })}
                placeholder={__('Leave blank to use the default. Availability / stock errors always show their specific message regardless of this setting.', 'craftforms')}
                rows={3}
            />
        </PanelBody>
        </>
    );
};

export default NotificationPanels;
