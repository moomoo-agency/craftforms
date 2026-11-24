import { __ } from '@wordpress/i18n';
import { registerBlockType } from '@wordpress/blocks';
import { useBlockProps, RichText } from '@wordpress/block-editor';
import { useDispatch, select } from '@wordpress/data';
import { useRef } from '@wordpress/element';

import blockMetadata from './block.json';
import { translateBlockMetadata, DynamicLabelTokenPanel } from '../shared';

/**
 * Find the nearest parent option block (checkbox-option / radio-option) of the
 * given client id. The choice-label always lives directly inside an option block.
 */
const getParentOptionBlock = (clientId) => {
    const blockEditor = select('core/block-editor');
    if (!blockEditor || !clientId) return null;
    const parentIds = blockEditor.getBlockParents(clientId);
    // Nearest parent is last in the ancestor list.
    for (let i = parentIds.length - 1; i >= 0; i--) {
        const parent = blockEditor.getBlock(parentIds[i]);
        if (parent && (parent.name === 'craftforms/checkbox-option' || parent.name === 'craftforms/radio-option')) {
            return parent;
        }
    }
    return null;
};

registerBlockType(blockMetadata.name, {
    ...translateBlockMetadata(blockMetadata),
    icon: {
        src: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="currentColor" d="M3 5h18v2H3V5zm0 6h12v2H3v-2zm0 6h18v2H3v-2z"/></svg>
    },
    edit({ attributes, setAttributes, clientId }) {
        const blockProps = useBlockProps({ className: 'cf-choice-label' });
        const { updateBlockAttributes } = useDispatch('core/block-editor');
        const prevValueRef = useRef(attributes.content);

        const handleChange = (value) => {
            if (value === prevValueRef.current) return;
            prevValueRef.current = value;
            setAttributes({ content: value });

            // Mirror the PLAIN-TEXT version up to the parent option's `label`
            // attribute so the field's options[] (used for validation, catalog
            // matching, conditional logic, submission readability) stays correct.
            // The rich HTML lives only here, in body HTML (synced-pattern-safe).
            const optionBlock = getParentOptionBlock(clientId);
            if (optionBlock) {
                const plain = (value || '').replace(/<[^>]*>/g, '');
                if (optionBlock.attributes.label !== plain) {
                    updateBlockAttributes(optionBlock.clientId, { label: plain });
                }
            }
        };

        return (
            <>
                <DynamicLabelTokenPanel
                    onInsert={(token) => handleChange((attributes.content || '') + token)}
                    notice={__('Tokens change only the displayed label; the option value and logic use the stored value.', 'craftforms')}
                />
                <RichText
                    {...blockProps}
                    tagName="span"
                    value={attributes.content}
                    onChange={handleChange}
                    placeholder={__('Option label…', 'craftforms')}
                    allowedFormats={['core/bold', 'core/italic', 'core/link']}
                />
            </>
        );
    },
    save({ attributes }) {
        const blockProps = useBlockProps.save({ className: 'cf-choice-label' });
        return <RichText.Content {...blockProps} tagName="span" value={attributes.content} />;
    }
});
