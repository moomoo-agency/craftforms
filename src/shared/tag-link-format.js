/**
 * "Link to a tag…" in the text toolbar of the email and PDF template editors (2.5.7).
 *
 * The block editor's link box accepts only real addresses: {{quote.order_link}} was
 * refused with "Please enter a valid URL" and only offered "Create page". This button
 * takes an address, a tag or both (https://example.com/?ref={{field.code}}) and puts
 * it on the selected text as a normal link, so the email and PDF compilers fill it in
 * like any other link.
 */
import { registerFormatType, applyFormat, removeFormat, getActiveFormat, insert, create, useAnchor } from '@wordpress/rich-text';
import { RichTextToolbarButton } from '@wordpress/block-editor';
import { Popover, TextControl, Button, Flex } from '@wordpress/components';
import { useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';

import DynamicDataPicker from '../blocks/shared/components/DynamicDataPicker';
import { normalizeButtonUrl } from '../email-template-editor/button-link-url';

const NAME = 'craftforms/tag-link';

/**
 * The value with the address put on its selection, or, with nothing selected, the
 * address inserted as linked text.
 *
 * @param {Object} value RichText value.
 * @param {string} url   Address, tag or both.
 * @return {Object} The new value.
 */
export function linkValue(value, url) {
    const format = { type: 'core/link', attributes: { url } };
    if (value.start === value.end) {
        const text = create({ text: url });
        return insert(value, applyFormat(text, format, 0, url.length));
    }
    return applyFormat(value, format);
}

/**
 * Register the button. Each template editor loads its own bundle, so it is registered
 * once per screen.
 *
 * @param {Function} useGroups Hook giving { groups, customNamespaces } for the tag picker.
 */
export default function registerTagLinkFormat(useGroups) {
    function TagLinkButton({ isActive, value, onChange, contentRef }) {
        const [open, setOpen] = useState(false);
        const [url, setUrl] = useState('');
        const { groups, customNamespaces } = useGroups();
        const anchor = useAnchor({ editableContentElement: contentRef.current, settings: { tagName: 'a', className: null } });

        const current = getActiveFormat(value, 'core/link')?.attributes?.url || '';

        const openPopover = () => {
            setUrl(current);
            setOpen(true);
        };
        const apply = () => {
            const clean = normalizeButtonUrl(url);
            if (clean !== '') {
                onChange(linkValue(value, clean));
            }
            setOpen(false);
        };
        const remove = () => {
            onChange(removeFormat(value, 'core/link'));
            setOpen(false);
        };

        return (
            <>
                <RichTextToolbarButton
                    icon="admin-links"
                    title={__('Link to a tag…', 'craftforms')}
                    onClick={openPopover}
                    isActive={isActive || !!current}
                />
                {open && (
                    <Popover anchor={anchor} placement="bottom" onClose={() => setOpen(false)} className="cf-tag-link-popover">
                        <div style={{ padding: 12, width: 320 }}>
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
                                placeholder="{{quote.order_link}}"
                                onChange={setUrl}
                                onKeyDown={(event) => {
                                    if (event.key === 'Enter') {
                                        event.preventDefault();
                                        apply();
                                    }
                                }}
                                help={__('An address, a tag such as {{quote.order_link}}, or both.', 'craftforms')}
                            />
                            <Flex justify="flex-end" style={{ marginTop: 12 }}>
                                {current && (
                                    <Button variant="tertiary" isDestructive onClick={remove}>
                                        {__('Remove link', 'craftforms')}
                                    </Button>
                                )}
                                <Button variant="primary" onClick={apply} disabled={normalizeButtonUrl(url) === ''}>
                                    {__('Apply', 'craftforms')}
                                </Button>
                            </Flex>
                        </div>
                    </Popover>
                )}
            </>
        );
    }

    registerFormatType(NAME, {
        title: __('Link to a tag', 'craftforms'),
        tagName: 'span',
        className: 'cf-tag-link',
        edit: TagLinkButton,
    });
}
