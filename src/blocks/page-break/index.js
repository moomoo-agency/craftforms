/**
 * Page Break (2.5.7): PDF templates only. Everything after it starts on a new page.
 *
 * The canvas shows a dashed line with a label. The compiled HTML keeps the element
 * with data-cf-page-break, and PDF_Generator::render_page_breaks() swaps the whole
 * element (line and label included) for a Dompdf page break.
 */
import { registerBlockType } from '@wordpress/blocks';
import { useBlockProps } from '@wordpress/block-editor';
import { __ } from '@wordpress/i18n';

import blockMetadata from './block.json';
import { translateBlockMetadata } from '../shared';

registerBlockType(blockMetadata.name, {
    ...translateBlockMetadata(blockMetadata),
    icon: 'editor-insertmore',
    edit: () => {
        const blockProps = useBlockProps({
            'data-cf-page-break': '1',
            style: {
                borderTop: '2px dashed #a7aaad',
                margin: '16px 0',
                height: 0,
                textAlign: 'center',
                lineHeight: 0,
            },
        });
        return (
            <div {...blockProps}>
                <span style={{ background: '#fff', color: '#646970', fontSize: 11, padding: '0 8px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    {__('Page break', 'craftforms')}
                </span>
            </div>
        );
    },
    save: () => <div data-cf-page-break="1" />,
});
