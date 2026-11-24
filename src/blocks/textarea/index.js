import { registerBlockType } from '@wordpress/blocks';
import { useBlockProps, InspectorControls } from '@wordpress/block-editor';

import blockMetadata from './block.json';
import { ReInitButton, TextAreaPanels, translateBlockMetadata } from '../shared';

registerBlockType(blockMetadata.name, {
    ...translateBlockMetadata(blockMetadata),
    icon: {
        src: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 15 16"><path fill="currentColor" d="M12.5 2h-10v4.5h-1V2c0-.55.45-1 1-1h10c.55 0 1 .45 1 1v4.5h-1V2Zm-10 12h10V9.5h1V14c0 .55-.45 1-1 1h-10c-.55 0-1-.45-1-1V9.5h1V14Z"/><path fill="currentColor" d="M10.5 5h-6c-.28 0-.5-.22-.5-.5s.22-.5.5-.5h6c.28 0 .5.22.5.5s-.22.5-.5.5Z"/><path fill="currentColor" d="M7.5 12c-.28 0-.5-.22-.5-.5v-7c0-.28.22-.5.5-.5s.5.22.5.5v7c0 .28-.22.5-.5.5ZM2 10c-1.1 0-2-.9-2-2s.9-2 2-2s2 .9 2 2s-.9 2-2 2Zm0-3c-.55 0-1 .45-1 1s.45 1 1 1s1-.45 1-1s-.45-1-1-1Zm11 3c-1.1 0-2-.9-2-2s.9-2 2-2s2 .9 2 2s-.9 2-2 2Zm0-3c-.55 0-1 .45-1 1s.45 1 1 1s1-.45 1-1s-.45-1-1-1Z"/></svg>
    },
    edit({ attributes, setAttributes }) {
        const blockProps = useBlockProps();
        const htmlAttrs = ['placeholder', 'required', 'minlength', 'maxlength', 'rows', 'cols', 'disabled', 'readOnly', 'autoComplete'];
        // Block attributes use HTML spelling; React wants camelCase DOM props.
        const domProp = { minlength: 'minLength', maxlength: 'maxLength' };
        const newAttributes = {};
        for (const key of htmlAttrs) {
            if (attributes[key] !== undefined && attributes[key] !== '') newAttributes[domProp[key] || key] = attributes[key];
        }

        return (
            <>
                <InspectorControls>
                    <TextAreaPanels
                        attributes={attributes}
                        setAttributes={setAttributes}
                    />
                    <ReInitButton />
                </InspectorControls>
                <textarea
                    {...newAttributes}
                    {...blockProps}
                    name={attributes.name || ''}
                    value={attributes.value ?? ''}
                    onChange={() => {}}
                />
            </>
        );
    },
    save() {
        return null; // rendered with PHP
    }
});
