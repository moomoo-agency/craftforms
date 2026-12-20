import { __ } from '@wordpress/i18n';
import { registerBlockType } from '@wordpress/blocks';
import { useBlockProps, InspectorControls } from '@wordpress/block-editor';

import blockMetadata from './block.json';
import { ReInitButton, SubmitButtonPanels, translateBlockMetadata } from '../shared';

// Width setting: same class as the PHP render (Submit_Button_Block::width_class()).
const widthClass = (width) => ([25, 50, 75, 100].includes(width) ? `has-custom-width cf-button-width-${width}` : '');

registerBlockType(blockMetadata.name, {
    ...translateBlockMetadata(blockMetadata),
    icon: {
        src: <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path fill="currentColor" d="m18.1 15.3c-.1.1-.3.2-.4.3l-2.4.4 1.7 3.6c.2.4 0 .8-.4 1l-2.8 1.3c-.1.1-.2.1-.3.1-.3 0-.6-.2-.7-.4l-1.6-3.6-1.9 1.5c-.1.1-.3.2-.5.2-.4 0-.8-.3-.8-.8v-11.4c0-.5.3-.8.8-.8.2 0 .4.1.5.2l8.7 7.4c.3.2.4.7.1 1m-12.1-3.3h-2v-8h16v8h-1.6l2.2 1.9c.8-.3 1.3-1 1.3-1.9v-8c0-1.1-.9-2-2-2h-15.9c-1.1 0-2 .9-2 2v8c0 1.1.9 2 2 2h2z"/></svg>
    },
    edit({ attributes, setAttributes, context }) {
        // Mirrors the PHP render: the Unstyled skin hands the button to the theme.
        const isInherit = (context?.['craftforms/formClassName'] || '').includes('is-style-inherit');
        const classes = [isInherit ? 'wp-element-button' : '', widthClass(attributes.width)].filter(Boolean).join(' ');
        const blockProps = useBlockProps(classes ? { className: classes } : {});
        return (
            <>
                <InspectorControls>
                    <SubmitButtonPanels
                        attributes={attributes}
                        setAttributes={setAttributes}
                    />
                    <ReInitButton />
                </InspectorControls>
                <button
                    {...blockProps}
                    type="submit"
                >
                    {attributes['label'] || __('Submit', 'craftforms')}
                </button>
            </>
        );
    },
    save() {
        return null; // rendered with PHP
    }
});