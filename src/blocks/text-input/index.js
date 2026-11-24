import { registerBlockType } from '@wordpress/blocks';
import { useBlockProps, InspectorControls } from '@wordpress/block-editor';

import blockMetadata from './block.json';
import { ReInitButton, TextInputPanels, translateBlockMetadata } from '../shared';
import { WEBP_FLAGS } from '../../webcomponents/shared/phone-data';

// Editor preview of the phone field: the default country's flag inside the input
// (the real picker is <craftforms-phone> on the front end). Automatic → a globe.
const phonePreviewStyle = (attributes) => {
    const iso = String(attributes.phoneDefaultCountry || '').toLowerCase();
    const base = window.craftformsBlocksData?.flagsUrl || '';
    const globe = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%236b7280' stroke-width='1.6'%3E%3Ccircle cx='12' cy='12' r='9'/%3E%3Cpath d='M3 12h18M12 3c2.5 3 2.5 15 0 18M12 3c-2.5 3-2.5 15 0 18'/%3E%3C/svg%3E";
    const url = iso && base ? base + iso + (WEBP_FLAGS.includes(iso) ? '.webp' : '.svg') : globe;
    return {
        backgroundImage: `url("${url}")`,
        backgroundRepeat: 'no-repeat',
        backgroundPosition: '0.75em center',
        backgroundSize: iso ? '20px 15px' : '16px 16px',
        paddingInlineStart: '3em',
    };
};

registerBlockType(blockMetadata.name, {
    ...translateBlockMetadata(blockMetadata),
    icon: {
        src: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 15 15"><path fill="currentColor" fillRule="evenodd" d="M6.5 1a.5.5 0 0 0 0 1c.627 0 .957.2 1.156.478C7.878 2.79 8 3.288 8 4v7c0 .712-.122 1.21-.344 1.522c-.199.278-.53.478-1.156.478a.5.5 0 0 0 0 1c.873 0 1.543-.3 1.97-.897l.03-.044l.03.044c.427.597 1.097.897 1.97.897a.5.5 0 0 0 0-1c-.627 0-.957-.2-1.156-.478C9.122 12.21 9 11.712 9 11V4c0-.712.122-1.21.344-1.522C9.543 2.2 9.874 2 10.5 2a.5.5 0 0 0 0-1c-.873 0-1.543.3-1.97.897l-.03.044l-.03-.044C8.042 1.3 7.372 1 6.5 1ZM14 5h-3V4h3a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-3v-1h3V5ZM6 4v1H1v5h5v1H1a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h5Z" clipRule="evenodd"/></svg>
    },
    edit({ attributes, setAttributes }) {
        const blockProps = useBlockProps();
        const isHidden = attributes.type === 'hidden';
        const htmlAttrs = ['type', 'placeholder', 'required', 'minlength', 'maxlength', 'pattern', 'min', 'max', 'step', 'disabled', 'readOnly', 'autoComplete', 'list'];
        const newAttributes = {};
        for (const key of htmlAttrs) {
            if (attributes[key] !== undefined && attributes[key] !== '') newAttributes[key] = attributes[key];
        }

        const inspector = (
            <InspectorControls>
                <TextInputPanels
                    attributes={attributes}
                    setAttributes={setAttributes}
                />
                <ReInitButton />
            </InspectorControls>
        );

        // Hidden inputs are invisible by nature; show a clear greyed placeholder in the editor
        // so the field is still selectable and obviously present.
        if (isHidden) {
            const message = attributes.name
                ? `Hidden: ${attributes.name}`
                : 'Hidden field';
            return (
                <>
                    {inspector}
                    <span
                        {...blockProps}
                        className={[blockProps.className, 'cf-input-hidden'].filter(Boolean).join(' ')}
                        data-message={message}
                    />
                </>
            );
        }

        return (
            <>
                {inspector}
                <input
                    {...newAttributes}
                    {...blockProps}
                    style={attributes.type === 'tel' && attributes.phoneCountryPicker
                        ? { ...(blockProps.style || {}), ...phonePreviewStyle(attributes) }
                        : blockProps.style}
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
