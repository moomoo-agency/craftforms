import { __ } from '@wordpress/i18n';
import { registerBlockType } from '@wordpress/blocks';
import { useBlockProps, InspectorControls } from '@wordpress/block-editor';

import blockMetadata from './block.json';
import { ReInitButton, SelectPanels, translateBlockMetadata } from '../shared';

/** Options in a row with the same Group, as one part each (as the PHP render groups them). */
const groupOptions = (options = []) => options.reduce((parts, option) => {
    const group = String(option.group || '').trim();
    const last = parts[parts.length - 1];
    if (last && last.group === group) {
        last.options.push(option);
    } else {
        parts.push({ group, options: [option] });
    }
    return parts;
}, []);

registerBlockType(blockMetadata.name, {
    ...translateBlockMetadata(blockMetadata),
    icon: {
        src: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 44 24"><path fill="currentColor" fillRule="evenodd" d="M40 3H4a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h36a1 1 0 0 0 1-1V4a1 1 0 0 0-1-1ZM4 0a4 4 0 0 0-4 4v16a4 4 0 0 0 4 4h36a4 4 0 0 0 4-4V4a4 4 0 0 0-4-4H4Zm4 11.5c0-.828.38-1.5.848-1.5h11.304c.468 0 .848.672.848 1.5s-.38 1.5-.848 1.5H8.848C8.38 13 8 12.328 8 11.5Zm23.707-1.207L31 9.586L29.586 11l.707.707l2 2l.707.707l.707-.707l2-2l.707-.707L35 9.586l-.707.707L33 11.586l-1.293-1.293Z" clipRule="evenodd"/></svg>
    },
    edit({ attributes, setAttributes }) {
        const htmlAttrs = {};
        if (attributes.required) htmlAttrs.required = true;
        if (attributes.disabled) htmlAttrs.disabled = true;
        if (attributes.multiple) htmlAttrs.multiple = true;

        const blockProps = useBlockProps(htmlAttrs);

        return (
            <>
                <InspectorControls>
                    <SelectPanels
                        attributes={attributes}
                        setAttributes={setAttributes}
                    />
                    <ReInitButton />
                </InspectorControls>
                <select {...blockProps} name={attributes.name || ''}>
                    {!attributes.defaultValue && (
                        <option value="">{attributes.placeholder || __('— Select —', 'craftforms')}</option>
                    )}
                    {groupOptions(attributes.options).map((part, i) => (part.group
                        ? (
                            <optgroup key={i} label={part.group}>
                                {part.options.map((option, index) => <option key={index} value={option.value}>{option.label}</option>)}
                            </optgroup>
                        )
                        : part.options.map((option, index) => <option key={`${i}-${index}`} value={option.value}>{option.label}</option>)
                    ))}
                </select>
            </>
        );
    },
    save() {
        return null; // rendered with PHP
    }
});

