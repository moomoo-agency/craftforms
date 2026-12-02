import { registerBlockType } from '@wordpress/blocks';
import { InspectorControls, useBlockProps, useInnerBlocksProps, InnerBlocks } from '@wordpress/block-editor';
import { __, _x } from '@wordpress/i18n';
import { useSelect } from '@wordpress/data';
import { Placeholder } from '@wordpress/components';

import blockMetadata from './block.json';
import { InfoblockPanels, translateBlockMetadata } from '../shared';

registerBlockType(blockMetadata.name, {
    ...translateBlockMetadata(blockMetadata),
    icon: {
        src: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="currentColor" d="M3 6h18v12H3zM2 4a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h20a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1zm11 5h6v2h-6zm5 4h-5v2h5zM6 13h1v3h2v-5H6zm3-5H7v2h2z"/></svg>
    },
    edit: ({ attributes, setAttributes, clientId }) => {
        const blockProps = useBlockProps({ className: 'cf-struct cf-infoblock--editor' });

        // Get all registered blocks except InfoBlock itself to prevent nesting
        const allowedBlocks = useSelect((select) => {
            const { getBlockTypes } = select('core/blocks');
            return getBlockTypes()
                .map(block => block.name)
                .filter(name => name !== 'craftforms/infoblock');
        }, []);

        // A new InfoBlock starts with an empty paragraph to type into, and the + button is always
        // there. Before, an empty InfoBlock had no appender and the inserter put blocks after it,
        // so there was no way to add text without dragging a block in (found recording T1, 2026-12).
        const innerBlocksProps = useInnerBlocksProps({ className: 'cf-infoblock__body', style: { minHeight: '50px' } }, {
            template: [['core/paragraph', { placeholder: __('Type here. Show answers with tags like {{form.price}}.', 'craftforms') }]],
            renderAppender: InnerBlocks.ButtonBlockAppender,
            allowedBlocks: allowedBlocks,
            __experimentalDirectInsert: true
        });

        return (
            <>
                <InspectorControls>
                    <InfoblockPanels
                        attributes={attributes}
                        setAttributes={setAttributes}
                    />
                </InspectorControls>
                <div {...blockProps}>
                    {/* Editor-only chrome, same language as Confirmation and Step. */}
                    <div className="cf-struct__chrome">
                        <div className="cf-struct__tab">
                            <span className="cf-struct__label">{_x('InfoBlock', 'block title', 'craftforms')}</span>
                            <span className="cf-struct__meta">{__('Updates live with the visitor’s answers', 'craftforms')}</span>
                        </div>
                    </div>
                    <div {...innerBlocksProps} />
                </div>
            </>
        );
    },
    save: () => {
        return <InnerBlocks.Content/>;
    }
});
