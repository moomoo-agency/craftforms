/**
 * "Link" panel for buttons in email templates.
 *
 * The block editor's own link box only accepts real addresses, so a tag such as
 * {{field.order_link}} was refused with "Enter a valid URL", and authors typed it into
 * the HTML by hand. This panel takes an address, a tag or both
 * (https://example.com/?ref={{field.code}}), offers the form's tags, and warns when
 * the button has no link: such a button can't be clicked in the email.
 */
import { addFilter } from '@wordpress/hooks';
import { createHigherOrderComponent } from '@wordpress/compose';
import { InspectorControls } from '@wordpress/block-editor';
import { PanelBody, TextControl, Notice } from '@wordpress/components';
import { select } from '@wordpress/data';
import { __ } from '@wordpress/i18n';

import DynamicDataPicker from '../blocks/shared/components/DynamicDataPicker';
import { normalizeButtonUrl, isMissingLink } from './button-link-url';

/**
 * @param {Object}   props
 * @param {Object}   props.attributes
 * @param {Function} props.setAttributes
 * @param {Function} props.useGroups Hook returning { groups, customNamespaces } for the picker.
 */
function ButtonLinkPanel({ attributes, setAttributes, useGroups }) {
    const { groups, customNamespaces } = useGroups();
    const url = attributes.url || '';
    const setUrl = (value) => setAttributes({ url: normalizeButtonUrl(value) || undefined });

    return (
        <InspectorControls>
            <PanelBody title={__('Link', 'craftforms')} initialOpen>
                <TextControl
                    __nextHasNoMarginBottom
                    __next40pxDefaultSize
                    label={
                        <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                            {__('Link address', 'craftforms')}
                            <DynamicDataPicker
                                groups={groups}
                                customNamespaces={customNamespaces}
                                onInsert={(token) => setUrl(url + token)}
                            />
                        </span>
                    }
                    value={url}
                    placeholder="https://… {{field.link}}"
                    onChange={(value) => setAttributes({ url: value || undefined })}
                    onBlur={() => url && setUrl(url)}
                    help={__('An address, a tag such as {{field.order_link}}, or both.', 'craftforms')}
                />
                {isMissingLink(url) && (
                    <Notice status="warning" isDismissible={false} className="cf-button-link__warning">
                        {__('This button has no link, so it can’t be clicked in the email.', 'craftforms')}
                    </Notice>
                )}
            </PanelBody>
        </InspectorControls>
    );
}

/**
 * Add the panel to core/button while editing the given post type.
 *
 * @param {string}   postType  craftforms_email.
 * @param {Function} useGroups Hook giving the picker's tag groups.
 */
export default function registerButtonLinkPanel(postType, useGroups) {
    const withButtonLinkPanel = createHigherOrderComponent((BlockEdit) => (props) => {
        if (props.name !== 'core/button' || !props.isSelected || select('core/editor')?.getCurrentPostType() !== postType) {
            return <BlockEdit {...props} />;
        }
        return (
            <>
                <BlockEdit {...props} />
                <ButtonLinkPanel {...props} useGroups={useGroups} />
            </>
        );
    }, 'withButtonLinkPanel');

    addFilter('editor.BlockEdit', `craftforms/button-link-panel/${postType}`, withButtonLinkPanel);
}
