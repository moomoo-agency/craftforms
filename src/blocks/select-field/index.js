import { registerBlockType } from '@wordpress/blocks';
import { useBlockProps, useInnerBlocksProps, InspectorControls, InnerBlocks } from '@wordpress/block-editor';
import { useEffect } from '@wordpress/element';
import { useSelect, useDispatch } from '@wordpress/data';

import blockMetadata from './block.json';
import { ReInitButton, SelectFieldPanels, translateBlockMetadata, choiceFieldTransformsTo } from '../shared';

const TEMPLATE = [
    ['craftforms/label', { content: 'Label' }],
    ['craftforms/select', {}],
    ['craftforms/form-error', {}]
];

registerBlockType(blockMetadata.name, {
    ...translateBlockMetadata(blockMetadata),
    icon: {
        src: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 44 24"><path fill="currentColor" fillRule="evenodd" d="M40 3H4a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h36a1 1 0 0 0 1-1V4a1 1 0 0 0-1-1ZM4 0a4 4 0 0 0-4 4v16a4 4 0 0 0 4 4h36a4 4 0 0 0 4-4V4a4 4 0 0 0-4-4H4Zm4 11.5c0-.828.38-1.5.848-1.5h11.304c.468 0 .848.672.848 1.5s-.38 1.5-.848 1.5H8.848C8.38 13 8 12.328 8 11.5Zm23.707-1.207L31 9.586L29.586 11l.707.707l2 2l.707.707l.707-.707l2-2l.707-.707L35 9.586l-.707.707L33 11.586l-1.293-1.293Z" clipRule="evenodd"/></svg>
    },
    // Switch between Select / Radio / Checkboxes, keeping options + settings.
    transforms: {
        to: choiceFieldTransformsTo(blockMetadata.name),
    },
    edit({ attributes, setAttributes, clientId }) {
        const blockProps = useBlockProps({
            className: 'wp-block-craftforms-field wp-block-craftforms-select-field form-field'
        });

        const innerBlocksProps = useInnerBlocksProps(blockProps, {
            template: TEMPLATE,
            templateLock: 'all',
            allowedBlocks: ['craftforms/label', 'craftforms/select', 'craftforms/form-error']
        });

        // Get inner blocks to sync attributes to select
        const { innerBlocks } = useSelect(
            (select) => ({
                innerBlocks: select('core/block-editor').getBlocks(clientId)
            }),
            [clientId]
        );

        const { updateBlockAttributes } = useDispatch('core/block-editor');

        // Sync attributes to select child block
        useEffect(() => {
            if (!innerBlocks.length) return;

            const selectBlock = innerBlocks.find(block => block.name === 'craftforms/select');
            if (selectBlock) {
                const updates = {};

                if (attributes.name !== undefined && selectBlock.attributes.name !== attributes.name) {
                    updates.name = attributes.name;
                }
                if (attributes.options !== undefined && JSON.stringify(selectBlock.attributes.options) !== JSON.stringify(attributes.options)) {
                    updates.options = attributes.options;
                }
                if (attributes.defaultValue !== undefined && selectBlock.attributes.defaultValue !== attributes.defaultValue) {
                    updates.defaultValue = attributes.defaultValue;
                }
                if (attributes.required !== undefined && selectBlock.attributes.required !== attributes.required) {
                    updates.required = attributes.required;
                }
                if (attributes.disabled !== undefined && selectBlock.attributes.disabled !== attributes.disabled) {
                    updates.disabled = attributes.disabled;
                }
                if (attributes.multiple !== undefined && selectBlock.attributes.multiple !== attributes.multiple) {
                    updates.multiple = attributes.multiple;
                }
                // Sync dynamic-required expression + custom required message to inner select.
                ['cfRequired', 'requiredMessage', 'placeholder', 'searchable', 'optionsSource', 'fieldSource', 'postSource', 'catalogItems', 'catalogPriceVar', 'catalogPriceSuffix', 'catalogShowFree'].forEach((k) => {
                    if (attributes[k] !== undefined && selectBlock.attributes[k] !== attributes[k]) {
                        updates[k] = attributes[k];
                    }
                });

                if (Object.keys(updates).length > 0) {
                    updateBlockAttributes(selectBlock.clientId, updates);
                }
            }
        }, [
            attributes.name,
            attributes.options,
            attributes.defaultValue,
            attributes.required,
            attributes.disabled,
            attributes.multiple,
            attributes.cfRequired,
            attributes.requiredMessage,
            attributes.placeholder,
            attributes.searchable,
            attributes.optionsSource,
            attributes.fieldSource,
            attributes.postSource,
            attributes.catalogItems,
            attributes.catalogPriceVar,
            attributes.catalogPriceSuffix,
            attributes.catalogShowFree,
            innerBlocks,
            updateBlockAttributes
        ]);

        // Auto-generate field name on first insertion
        // eslint-disable-next-line react-hooks/exhaustive-deps
        useEffect(() => {
            if (!attributes.name) {
                setAttributes({ name: 'field_' + Math.random().toString(36).slice(2, 7) });
            }
        }, []);

        // Sync label content
        useEffect(() => {
            if (!innerBlocks.length) return;

            const labelBlock = innerBlocks.find(block => block.name === 'craftforms/label');
            if (labelBlock && labelBlock.attributes.content !== (attributes.label ?? '')) {
                updateBlockAttributes(labelBlock.clientId, { content: attributes.label ?? '' });
            }
        }, [attributes.label, innerBlocks, updateBlockAttributes]);

        return (
            <>
                <InspectorControls>
                    <SelectFieldPanels
                        attributes={attributes}
                        setAttributes={setAttributes}
                    />
                    <ReInitButton />
                </InspectorControls>
                <div {...innerBlocksProps} />
            </>
        );
    },
    save() {
        return <InnerBlocks.Content />;
    },
    deprecated: [
        {
            attributes: blockMetadata.attributes,
            save() {
                return (
                    <div {...useBlockProps.save()}>
                        <InnerBlocks.Content />
                    </div>
                );
            }
        },
        {
            attributes: blockMetadata.attributes,
            save() {
                return <InnerBlocks.Content />;
            }
        }
    ]
});
