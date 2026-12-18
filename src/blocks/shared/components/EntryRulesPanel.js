import { PanelBody, ToggleControl, SelectControl, TextControl } from '@wordpress/components';
import { __ } from '@wordpress/i18n';

// Field types that can take "Only one entry per value" (Unique_Values on the server).
const UNIQUE_TYPES = ['text', 'email', 'tel', 'number'];

/**
 * 2.6.3: the Email field's checks (typo suggestion in the browser, domain check on the
 * server) and "Only one entry per value" for Email, Text, Phone and Number fields.
 */
const EntryRulesPanel = ({ attributes, setAttributes }) => {
    const type = attributes.type || 'text';
    const isEmail = type === 'email';
    if (!UNIQUE_TYPES.includes(type)) {
        return null;
    }
    return (
        <PanelBody title={isEmail ? __('Email checks and duplicates', 'craftforms') : __('Duplicates', 'craftforms')} initialOpen={false}>
            {isEmail && (
                <>
                    <ToggleControl
                        __nextHasNoMarginBottom
                        label={__('Suggest a fix for typos', 'craftforms')}
                        help={__('“gmial.com” shows “Did you mean …@gmail.com?” under the field. Checked in the browser.', 'craftforms')}
                        checked={attributes.emailSuggest !== false}
                        onChange={(value) => setAttributes({ emailSuggest: value })}
                    />
                    <ToggleControl
                        __nextHasNoMarginBottom
                        label={__('Check that the address can receive email', 'craftforms')}
                        help={__('When the form is sent, the server checks that the domain accepts mail. If the check can’t answer, the address is accepted.', 'craftforms')}
                        checked={!!attributes.emailDomainCheck}
                        onChange={(value) => setAttributes({ emailDomainCheck: value })}
                    />
                </>
            )}
            <ToggleControl
                __nextHasNoMarginBottom
                label={__('Only one entry per value', 'craftforms')}
                help={isEmail
                    ? __('An email address that was already sent with this form is refused. Only a fingerprint of each value is kept, never the value.', 'craftforms')
                    : __('A value that was already sent with this form is refused. Only a fingerprint of each value is kept, never the value.', 'craftforms')}
                checked={!!attributes.uniqueValue}
                onChange={(value) => setAttributes({ uniqueValue: value })}
            />
            {!!attributes.uniqueValue && (
                <>
                    <SelectControl
                        __next40pxDefaultSize
                        __nextHasNoMarginBottom
                        label={__('For', 'craftforms')}
                        value={attributes.uniqueFor || 'always'}
                        options={[
                            { label: __('Always', 'craftforms'), value: 'always' },
                            { label: __('24 hours', 'craftforms'), value: '24h' },
                            { label: __('7 days', 'craftforms'), value: '7d' },
                            { label: __('30 days', 'craftforms'), value: '30d' },
                        ]}
                        onChange={(value) => setAttributes({ uniqueFor: value })}
                    />
                    <TextControl
                        __next40pxDefaultSize
                        __nextHasNoMarginBottom
                        label={__('Message', 'craftforms')}
                        placeholder={isEmail
                            ? __('This email address has already been used.', 'craftforms')
                            : __('This value has already been used.', 'craftforms')}
                        value={attributes.uniqueMessage || ''}
                        onChange={(value) => setAttributes({ uniqueMessage: value })}
                    />
                </>
            )}
        </PanelBody>
    );
};

export default EntryRulesPanel;
