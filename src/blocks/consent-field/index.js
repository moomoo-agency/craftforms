import { registerBlockType } from '@wordpress/blocks';
import { useBlockProps, InspectorControls, RichText } from '@wordpress/block-editor';
import { PanelBody, TextControl, ToggleControl } from '@wordpress/components';
import { useEffect } from '@wordpress/element';
import { __ } from '@wordpress/i18n';

import blockMetadata from './block.json';
import { freeConsentName } from './consent-name';
import { ReInitButton, translateBlockMetadata } from '../shared';
import sanitizeFieldName from '../../helpers/sanitizeFieldName';

/**
 * Consent: one checkbox and the wording the visitor agrees to (links allowed).
 * Rendered by PHP (Consent_Field_Block). On submit the server stores this wording
 * as saved here, never what the browser sent, with a version and the time.
 */
const ICON = <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="3.5" y="3.5" width="17" height="17" rx="3" /><path d="M8 12.5l2.8 2.8L16.5 9" /></svg>;

function ConsentFieldEdit({ attributes, setAttributes, clientId }) {
    const blockProps = useBlockProps({ className: 'wp-block-craftforms-field form-field cf-consent-field' });

    useEffect(() => {
        const name = freeConsentName(clientId, attributes.name);
        if (name !== attributes.name) {
            setAttributes({ name });
        }
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    return (
        <>
            <InspectorControls>
                <PanelBody title={__('General', 'craftforms')} initialOpen>
                    <TextControl
                        label={__('Label', 'craftforms')}
                        value={attributes.label || ''}
                        onChange={(label) => setAttributes({ label })}
                        help={__('Not shown on the form. Names the field in entries and emails.', 'craftforms')}
                        __nextHasNoMarginBottom
                    />
                    <TextControl
                        label={__('Field Name', 'craftforms')}
                        value={attributes.name || ''}
                        onChange={(value) => setAttributes({ name: sanitizeFieldName(value, { typing: true }) })}
                        __nextHasNoMarginBottom
                    />
                    <ToggleControl
                        label={__('Required', 'craftforms')}
                        checked={!!attributes.required}
                        onChange={(required) => setAttributes({ required })}
                        help={__('Most consent boxes are required. Turn this off for an optional one, such as a newsletter.', 'craftforms')}
                        __nextHasNoMarginBottom
                    />
                    {attributes.required && (
                        <TextControl
                            label={__('“Required” message', 'craftforms')}
                            value={attributes.requiredMessage || ''}
                            placeholder={__('This field is required', 'craftforms')}
                            onChange={(requiredMessage) => setAttributes({ requiredMessage })}
                            __nextHasNoMarginBottom
                        />
                    )}
                    <p className="components-base-control__help">
                        {__('Each submission keeps the wording shown here, a version of it and the time it was agreed. Changing the wording starts a new version; earlier submissions keep theirs. Page tags such as {{post.title}} or {{meta.duration}} are kept as the visitor saw them.', 'craftforms')}
                    </p>
                </PanelBody>
                <ReInitButton />
            </InspectorControls>
            <div {...blockProps}>
                <label className="wp-block-craftforms-checkbox-option cf-consent-option">
                    <input type="checkbox" disabled aria-hidden="true" />
                    <RichText
                        tagName="span"
                        className="cf-consent-text"
                        value={attributes.text}
                        onChange={(text) => setAttributes({ text })}
                        placeholder={__('I agree to the terms…', 'craftforms')}
                        allowedFormats={['core/bold', 'core/italic', 'core/link']}
                    />
                    {attributes.required && <span aria-hidden="true" style={{ color: '#d63638', marginLeft: 2 }}>*</span>}
                </label>
            </div>
        </>
    );
}

registerBlockType(blockMetadata.name, {
    ...translateBlockMetadata(blockMetadata),
    icon: { src: ICON },
    edit: ConsentFieldEdit,
    save() {
        return null; // rendered with PHP
    },
});
