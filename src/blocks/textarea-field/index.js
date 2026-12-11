import { registerBlockType } from '@wordpress/blocks';
import { useBlockProps, useInnerBlocksProps, InspectorControls, InnerBlocks } from '@wordpress/block-editor';
import { useEffect, useRef } from '@wordpress/element';
import { useSelect, useDispatch } from '@wordpress/data';

import blockMetadata from './block.json';
import { ReInitButton, TextAreaFieldPanels, translateBlockMetadata, collectAdoptableAttributes } from '../shared';

// Attributes this wrapper pushes down into craftforms/textarea. Listed once so the
// upward heal below and the downward sync can never disagree about the set.
const SYNCED_ATTRIBUTES = [
    'placeholder', 'required', 'disabled', 'readOnly', 'rows', 'cols',
    'minlength', 'maxlength', 'autoComplete', 'value', 'resize', 'richText', 'richToolbar'
];

const TEMPLATE = [
    ['craftforms/label', { content: 'Label' }],
    ['craftforms/textarea', {}],
    ['craftforms/form-error', {}]
];

registerBlockType(blockMetadata.name, {
    ...translateBlockMetadata(blockMetadata),
    icon: {
        src: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 15 16"><path fill="currentColor" d="M12.5 2h-10v4.5h-1V2c0-.55.45-1 1-1h10c.55 0 1 .45 1 1v4.5h-1V2Zm-10 12h10V9.5h1V14c0 .55-.45 1-1 1h-10c-.55 0-1-.45-1-1V9.5h1V14Z"/><path fill="currentColor" d="M10.5 5h-6c-.28 0-.5-.22-.5-.5s.22-.5.5-.5h6c.28 0 .5.22.5.5s-.22.5-.5.5Z"/><path fill="currentColor" d="M7.5 12c-.28 0-.5-.22-.5-.5v-7c0-.28.22-.5.5-.5s.5.22.5.5v7c0 .28-.22.5-.5.5ZM2 10c-1.1 0-2-.9-2-2s.9-2 2-2s2 .9 2 2s-.9 2-2 2Zm0-3c-.55 0-1 .45-1 1s.45 1 1 1s1-.45 1-1s-.45-1-1-1Zm11 3c-1.1 0-2-.9-2-2s.9-2 2-2s2 .9 2 2s-.9 2-2 2Zm0-3c-.55 0-1 .45-1 1s.45 1 1 1s1-.45 1-1s-.45-1-1-1Z"/></svg>
    },
    edit({ attributes, setAttributes, clientId }) {
        const blockProps = useBlockProps({
            className: 'wp-block-craftforms-field wp-block-craftforms-textarea-field form-field'
        });

        const innerBlocksProps = useInnerBlocksProps(blockProps, {
            template: TEMPLATE,
            templateLock: 'all',
            allowedBlocks: ['craftforms/label', 'craftforms/textarea', 'craftforms/form-error']
        });

        // Get inner blocks to sync attributes to textarea
        const { innerBlocks } = useSelect(
            (select) => ({
                innerBlocks: select('core/block-editor').getBlocks(clientId)
            }),
            [clientId]
        );

        const { updateBlockAttributes } = useDispatch('core/block-editor');

        // Sync name attribute to textarea child block
        useEffect(() => {
            if (!attributes.name || !innerBlocks.length) return;

            const textareaBlock = innerBlocks.find(block => block.name === 'craftforms/textarea');
            if (textareaBlock && textareaBlock.attributes.name !== attributes.name) {
                updateBlockAttributes(textareaBlock.clientId, { name: attributes.name });
            }
        }, [attributes.name, innerBlocks, updateBlockAttributes]);

        // Adopt inner-only values upward once, BEFORE the first downward sync — see
        // collectAdoptableAttributes(). Declared ahead of that effect so it runs first
        // in the same commit, and it flips the gate even when there is nothing to heal,
        // so the downward sync is never blocked for good.
        const healedRef = useRef(false);
        useEffect(() => {
            if (healedRef.current || !innerBlocks.length) return;

            const textareaBlock = innerBlocks.find(block => block.name === 'craftforms/textarea');
            if (!textareaBlock) return;

            healedRef.current = true;

            const adopt = collectAdoptableAttributes(
                'craftforms/textarea-field',
                'craftforms/textarea',
                SYNCED_ATTRIBUTES,
                attributes,
                textareaBlock.attributes
            );
            if (Object.keys(adopt).length > 0) {
                setAttributes(adopt);
            }
            // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [innerBlocks]);

        // Sync other relevant attributes to textarea
        useEffect(() => {
            // Hold off until the heal above has had its look at the inner block;
            // otherwise this would push the wrapper's defaults down first and there
            // would be nothing left to adopt.
            if (!innerBlocks.length || !healedRef.current) return;

            const textareaBlock = innerBlocks.find(block => block.name === 'craftforms/textarea');
            if (textareaBlock) {
                const updates = {};

                if (attributes.placeholder !== undefined && textareaBlock.attributes.placeholder !== attributes.placeholder) {
                    updates.placeholder = attributes.placeholder;
                }
                if (attributes.required !== undefined && textareaBlock.attributes.required !== attributes.required) {
                    updates.required = attributes.required;
                }
                if (attributes.disabled !== undefined && textareaBlock.attributes.disabled !== attributes.disabled) {
                    updates.disabled = attributes.disabled;
                }
                if (attributes.readOnly !== undefined && textareaBlock.attributes.readOnly !== attributes.readOnly) {
                    updates.readOnly = attributes.readOnly;
                }
                if (attributes.minlength !== undefined && textareaBlock.attributes.minlength !== attributes.minlength) {
                    updates.minlength = attributes.minlength;
                }
                if (attributes.maxlength !== undefined && textareaBlock.attributes.maxlength !== attributes.maxlength) {
                    updates.maxlength = attributes.maxlength;
                }
                if (attributes.rows !== undefined && textareaBlock.attributes.rows !== attributes.rows) {
                    updates.rows = attributes.rows;
                }
                if (attributes.cols !== undefined && textareaBlock.attributes.cols !== attributes.cols) {
                    updates.cols = attributes.cols;
                }
                if (attributes.autoComplete !== undefined && textareaBlock.attributes.autoComplete !== attributes.autoComplete) {
                    updates.autoComplete = attributes.autoComplete;
                }
                if (attributes.value !== undefined && textareaBlock.attributes.value !== attributes.value) {
                    updates.value = attributes.value;
                }
                if (attributes.resize !== undefined && textareaBlock.attributes.resize !== attributes.resize) {
                    updates.resize = attributes.resize;
                }
                ['richText', 'richToolbar'].forEach((k) => {
                    if (attributes[k] !== undefined && textareaBlock.attributes[k] !== attributes[k]) {
                        updates[k] = attributes[k];
                    }
                });
                // Sync custom validation messages to the inner textarea (the DOM emitter).
                ['requiredMessage', 'minlengthMessage', 'maxlengthMessage'].forEach((k) => {
                    if (attributes[k] !== undefined && textareaBlock.attributes[k] !== attributes[k]) {
                        updates[k] = attributes[k];
                    }
                });

                if (Object.keys(updates).length > 0) {
                    updateBlockAttributes(textareaBlock.clientId, updates);
                }
            }
        }, [
            attributes.placeholder,
            attributes.required,
            attributes.disabled,
            attributes.readOnly,
            attributes.minlength,
            attributes.maxlength,
            attributes.rows,
            attributes.cols,
            attributes.autoComplete,
            attributes.value,
            attributes.resize,
            attributes.richText,
            attributes.richToolbar,
            attributes.requiredMessage,
            attributes.minlengthMessage,
            attributes.maxlengthMessage,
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

        // Sync form-error content when field name changes
        useEffect(() => {
            if (!innerBlocks.length || !attributes.name) return;

            const errorBlock = innerBlocks.find(block => block.name === 'craftforms/form-error');
            if (errorBlock) {
                const templatePattern = /^\{\{field\.\w+\}\}$/;
                const currentContent = errorBlock.attributes.content || '';
                const expectedContent = `{{field.${attributes.name}}}`;

                // Only update if content is still in template format and differs
                if (templatePattern.test(currentContent) && currentContent !== expectedContent) {
                    updateBlockAttributes(errorBlock.clientId, { content: expectedContent });
                }
            }
        }, [attributes.name, innerBlocks, updateBlockAttributes]);

        return (
            <>
                <InspectorControls>
                    <TextAreaFieldPanels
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
    }
});
