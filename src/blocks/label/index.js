import { __ } from '@wordpress/i18n';
import { registerBlockType } from '@wordpress/blocks';
import { useBlockProps, RichText } from '@wordpress/block-editor';
import { useDispatch } from '@wordpress/data';
import { useRef } from '@wordpress/element';
import { getCompositeParentBlock } from '../shared/utils/composite-parent-detection';

import blockMetadata from './block.json';
import { translateBlockMetadata, DynamicLabelTokenPanel } from '../shared';

registerBlockType(blockMetadata.name, {
    ...translateBlockMetadata(blockMetadata),
    icon: {
        src: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path fill="currentColor" d="M12.5 4.9c-1.4 0-2.5.8-2.6.9l1.2 1.6s.7-.5 1.4-.5c1.4 0 1.5 1.2 1.5 1.6c-.4-.1-1.1-.3-2-.1c-1.4.3-2.8 2-2.1 3.9c.7 1.8 3.1 2.1 4.1.6v1h2V8.6c0-2.7-1.9-3.7-3.5-3.7zm-1 6.5C11.4 9.5 13 9.5 14 9.6v1c0 1.2-2.3 2.3-2.5.8zM6.9 14H9L5.8 2H3.1L0 14h2.1l1-4h2.7l1.1 4zM3.6 8l.8-3.2l.9 3.2H3.6z"/></svg>
    },
    edit({ attributes, setAttributes, context }) {
        const TagName = attributes.tagName || 'label';
        const fieldName = context['craftforms/fieldName'];
        const labelId = (TagName === 'span' && fieldName) ? `${fieldName}-label` : undefined;
        const blockProps = useBlockProps({ id: labelId });
        const isRequired = context['craftforms/fieldRequired'] || attributes.showRequiredIndicator;
        const { updateBlockAttributes } = useDispatch('core/block-editor');
        const prevValueRef = useRef(attributes.content);

        const handleContentChange = (value) => {
            if (value === prevValueRef.current) return;
            prevValueRef.current = value;

            const compositeParent = getCompositeParentBlock();
            if (compositeParent) {
                updateBlockAttributes(compositeParent.clientId, { label: value });
                setAttributes({ content: value });
            } else {
                setAttributes({ content: value });
            }
        };

        return (
            <>
                <DynamicLabelTokenPanel
                    onInsert={(token) => handleContentChange((attributes.content || '') + token)}
                />
                <TagName {...blockProps}>
                    <RichText
                        tagName="span"
                        value={attributes.content}
                        onChange={handleContentChange}
                        placeholder={__('Enter label text...', 'craftforms')}
                        allowedFormats={['core/bold', 'core/italic', 'core/link']}
                    />
                    {isRequired && attributes.content && <span aria-hidden="true" style={{ color: 'var(--cf-danger, #b32d2e)', marginLeft: '2px' }}>*</span>}
                    {attributes.help && (
                        <span className="cf-help-toggle" aria-hidden="true" title={__('Help popup', 'craftforms')}>?</span>
                    )}
                </TagName>
            </>
        );
    },
    save() {
        return null; // Dynamic server-side rendering
    }
});