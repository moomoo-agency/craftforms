/**
 * The saved markup of the Repeater Group, current and past. Shared by the block
 * and the Free version's locked stand-in (blocks/shared/locked-pro-blocks.js), so
 * a form with a repeater keeps valid markup on either.
 */
import { useBlockProps, InnerBlocks } from '@wordpress/block-editor';

import blockMetadata from './block.json';

export const deprecated = [
    {
        // v2: useBlockProps.save() leaked wp-container-* and is-layout-* classes
        attributes: blockMetadata.attributes,
        save({ attributes }) {
            const { layout = { type: 'flex', orientation: 'vertical' } } = attributes;
            const isVertical = (layout?.orientation ?? 'vertical') !== 'horizontal';
            const blockProps = useBlockProps.save({
                className: `wp-block-craftforms-repeater-group is-layout-flex${isVertical ? ' is-vertical' : ''}`
            });
            return <div {...blockProps}><InnerBlocks.Content /></div>;
        }
    },
    {
        // v1: null save
        save() {
            return null;
        }
    }
];

export function save({ attributes }) {
    const { layout = { type: 'flex', orientation: 'vertical' } } = attributes;
    const isHorizontal = layout?.orientation === 'horizontal';
    // Spread blockProps to preserve style (spacing/gap settings), then override
    // className to strip the auto-generated WP layout classes (wp-container-*, is-layout-*).
    const blockProps = useBlockProps.save({ className: 'wp-block-craftforms-repeater-group' });

    return (
        <div
            {...blockProps}
            className={`wp-block-craftforms-repeater-group${isHorizontal ? ' is-horizontal' : ''}`}
        >
            <InnerBlocks.Content />
        </div>
    );
}
