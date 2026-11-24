import { registerBlockType } from '@wordpress/blocks';
import { useBlockProps } from '@wordpress/block-editor';
import { __ } from '@wordpress/i18n';

import blockMetadata from './block.json';
import { translateBlockMetadata } from '../shared';

// Editor preview only — the pad is interactive on the front end (craftforms-signature.js).
registerBlockType(blockMetadata.name, {
    ...translateBlockMetadata(blockMetadata),
    edit({ attributes }) {
        const blockProps = useBlockProps({
            className: 'craftforms-signature is-preview',
            style: { '--cf-signature-height': `${attributes.height || 180}px` },
        });
        return (
            <div {...blockProps}>
                <div className="craftforms-signature__pad">
                    <span className="craftforms-signature__hint">{attributes.placeholder || __('Sign here', 'craftforms')}</span>
                </div>
                <button type="button" className="craftforms-signature__clear" disabled>
                    {attributes.clearLabel || __('Clear', 'craftforms')}
                </button>
            </div>
        );
    },
    save() {
        return null; // rendered with PHP
    },
});
