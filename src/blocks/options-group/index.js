import { registerBlockType } from '@wordpress/blocks';
import { useBlockProps, useInnerBlocksProps, InnerBlocks } from '@wordpress/block-editor';
import { useSelect } from '@wordpress/data';
import { useMemo } from '@wordpress/element';

import blockMetadata from './block.json';
import { translateBlockMetadata } from '../shared';
import useChoiceFilterPreview from '../shared/components/useChoiceFilterPreview';
import { getChoiceFilterConfig } from '../shared/utils/choice-filter-config';

const FILTERABLE_PARENTS = ['craftforms/radio-field', 'craftforms/checkboxes-field'];

const deprecated = [
    {
        // Old markup: hardcoded is-layout-flex (+ is-vertical when vertical).
        // Layout is now driven by WordPress' own layout block support.
        attributes: blockMetadata.attributes,
        save({ attributes }) {
            const { layout = { type: 'flex', orientation: 'vertical' } } = attributes;
            const isVertical = (layout?.orientation ?? 'vertical') !== 'horizontal';
            const blockProps = useBlockProps.save({
                className: `craftforms-options-group is-layout-flex${isVertical ? ' is-vertical' : ''}`
            });

            return (
                <div {...blockProps}>
                    <InnerBlocks.Content />
                </div>
            );
        }
    },
    {
        attributes: blockMetadata.attributes,
        save() {
            const blockProps = useBlockProps.save({
                className: 'craftforms-options-group'
            });

            return (
                <div {...blockProps}>
                    <InnerBlocks.Content />
                </div>
            );
        }
    }
];

registerBlockType(blockMetadata.name, {
    ...translateBlockMetadata(blockMetadata),
    icon: {
        src: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="currentColor" d="M4 6h16v2H4V6zm0 5h16v2H4v-2zm0 5h16v2H4v-2z"/></svg>
    },
    deprecated,
    edit({ attributes, clientId }) {
        const { layout = blockMetadata.supports.layout.default } = attributes;

        // Filter & Search lives on the parent field; preview its toolbar here so it
        // sits right above the options, where the frontend renders it.
        const { choiceFilter, optionBlocks } = useSelect((select) => {
            const store = select('core/block-editor');
            const parentId = store.getBlockRootClientId(clientId);
            const isFilterable = parentId && FILTERABLE_PARENTS.includes(store.getBlockName(parentId));
            return {
                choiceFilter: isFilterable ? store.getBlockAttributes(parentId)?.choiceFilter : undefined,
                optionBlocks: store.getBlocks(clientId),
            };
        }, [clientId]);
        const filter = useMemo(() => getChoiceFilterConfig({ choiceFilter }), [choiceFilter]);
        const { toolbar, after } = useChoiceFilterPreview(filter, optionBlocks);

        const blockProps = useBlockProps({ className: 'craftforms-options-group' });
        const innerBlocksProps = useInnerBlocksProps(blockProps, {
            allowedBlocks: ['craftforms/checkbox-option', 'craftforms/radio-option'],
            templateLock: false,
            layout,
        });

        // Layout (display/orientation/wrap/grid) comes from WordPress' layout block
        // support — do not hardcode it here, or it overrides the user's Layout panel.
        if (!toolbar) {
            return <div { ...innerBlocksProps } />;
        }
        return (
            <>
                { toolbar }
                <div { ...innerBlocksProps } />
                { after }
            </>
        );
    },
    save() {
        const blockProps = useBlockProps.save({
            className: 'craftforms-options-group'
        });

        return (
            <div {...blockProps}>
                <InnerBlocks.Content />
            </div>
        );
    }
});
