import { registerBlockType } from '@wordpress/blocks';
import { useBlockProps, useInnerBlocksProps, InspectorControls, InnerBlocks } from '@wordpress/block-editor';
import { PanelBody, TextControl, ToggleControl, RangeControl, ColorPalette, BaseControl } from '@wordpress/components';
import { useEffect } from '@wordpress/element';
import { useSelect, useDispatch } from '@wordpress/data';
import { __ } from '@wordpress/i18n';

import blockMetadata from './block.json';
import { ReInitButton, translateBlockMetadata, ProPlaceholder, featureEnabled } from '../shared';
import sanitizeFieldName from '../../helpers/sanitizeFieldName';

// Wrapper attributes pushed down into craftforms/signature (the pad renders them).
const SYNCED = ['required', 'requiredMessage', 'height', 'penColor', 'placeholder', 'clearLabel'];

const TEMPLATE = [
    ['craftforms/label', { content: 'Signature' }],
    ['craftforms/signature', {}],
    ['craftforms/form-error', {}],
];

const PEN_COLORS = [
    { name: __('Black', 'craftforms'), color: '#1e1e1e' },
    { name: __('Blue', 'craftforms'), color: '#1d3f8f' },
];

function SignatureFieldEdit({ attributes, setAttributes, clientId }) {
    const blockProps = useBlockProps({ className: 'wp-block-craftforms-field wp-block-craftforms-signature-field form-field' });
    const innerBlocksProps = useInnerBlocksProps(blockProps, {
        template: TEMPLATE,
        templateLock: 'all',
        allowedBlocks: ['craftforms/label', 'craftforms/signature', 'craftforms/form-error'],
    });

    const innerBlocks = useSelect((select) => select('core/block-editor').getBlocks(clientId), [clientId]);
    const { updateBlockAttributes } = useDispatch('core/block-editor');

    useEffect(() => {
        if (!attributes.name) {
            setAttributes({ name: 'signature_' + Math.random().toString(36).slice(2, 6) });
        }
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    // Keep the pad, label and error block in step with the wrapper.
    useEffect(() => {
        if (!innerBlocks.length) return;
        const pad = innerBlocks.find(b => b.name === 'craftforms/signature');
        if (pad) {
            const updates = {};
            if (attributes.name && pad.attributes.name !== attributes.name) updates.name = attributes.name;
            SYNCED.forEach(k => {
                if (attributes[k] !== undefined && pad.attributes[k] !== attributes[k]) updates[k] = attributes[k];
            });
            if (Object.keys(updates).length) updateBlockAttributes(pad.clientId, updates);
        }
        const label = innerBlocks.find(b => b.name === 'craftforms/label');
        if (label && label.attributes.content !== (attributes.label ?? '')) {
            updateBlockAttributes(label.clientId, { content: attributes.label ?? '' });
        }
        const error = innerBlocks.find(b => b.name === 'craftforms/form-error');
        if (error && attributes.name) {
            const current = error.attributes.content || '';
            const expected = `{{field.${attributes.name}}}`;
            if ((current === '' || /^\{\{field\.\w+\}\}$/.test(current)) && current !== expected) {
                updateBlockAttributes(error.clientId, { content: expected });
            }
        }
    }, [attributes, innerBlocks, updateBlockAttributes]);

    return (
        <>
            <InspectorControls>
                <PanelBody title={__('General', 'craftforms')} initialOpen>
                    <TextControl
                        label={__('Label', 'craftforms')}
                        value={attributes.label || ''}
                        onChange={(label) => setAttributes({ label })}
                        __nextHasNoMarginBottom
                    />
                    <TextControl
                        label={__('Field Name', 'craftforms')}
                        value={attributes.name || ''}
                        onChange={(value) => setAttributes({ name: sanitizeFieldName(value, { typing: true }) })}
                        help={attributes.name ? `{{field.${attributes.name}.image_url}} — ${__('use as the image source in a PDF or email template.', 'craftforms')}` : ''}
                        __nextHasNoMarginBottom
                    />
                    <ToggleControl
                        label={__('Required', 'craftforms')}
                        checked={!!attributes.required}
                        onChange={(required) => setAttributes({ required })}
                        __nextHasNoMarginBottom
                    />
                    {attributes.required && (
                        <TextControl
                            label={__('“Required” message', 'craftforms')}
                            value={attributes.requiredMessage || ''}
                            placeholder={__('Please sign before submitting.', 'craftforms')}
                            onChange={(requiredMessage) => setAttributes({ requiredMessage })}
                            __nextHasNoMarginBottom
                        />
                    )}
                </PanelBody>
                <PanelBody title={__('Pad', 'craftforms')} initialOpen={false}>
                    <RangeControl
                        label={__('Height (px)', 'craftforms')}
                        value={attributes.height || 180}
                        onChange={(height) => setAttributes({ height })}
                        min={80}
                        max={600}
                        __nextHasNoMarginBottom
                    />
                    <BaseControl label={__('Pen color', 'craftforms')} __nextHasNoMarginBottom>
                        <ColorPalette
                            colors={PEN_COLORS}
                            value={attributes.penColor || '#1e1e1e'}
                            onChange={(penColor) => setAttributes({ penColor: penColor || '#1e1e1e' })}
                        />
                    </BaseControl>
                    <TextControl
                        label={__('Hint inside the pad', 'craftforms')}
                        value={attributes.placeholder || ''}
                        placeholder={__('Sign here', 'craftforms')}
                        onChange={(placeholder) => setAttributes({ placeholder })}
                        __nextHasNoMarginBottom
                    />
                    <TextControl
                        label={__('Clear button text', 'craftforms')}
                        value={attributes.clearLabel || ''}
                        placeholder={__('Clear', 'craftforms')}
                        onChange={(clearLabel) => setAttributes({ clearLabel })}
                        __nextHasNoMarginBottom
                    />
                    <p className="components-base-control__help">
                        {__('Captures an image of the signature. It is not a qualified electronic signature (eIDAS / ESIGN identity verification).', 'craftforms')}
                    </p>
                </PanelBody>
                <ReInitButton />
            </InspectorControls>
            <div {...innerBlocksProps} />
        </>
    );
}

registerBlockType(blockMetadata.name, {
    ...translateBlockMetadata(blockMetadata),
    icon: {
        src: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="currentColor" d="M3 17.5c2.2-3.3 3.8-5 4.9-5 1.7 0 .4 4.4 2 4.4 1.2 0 2.4-3.4 3.6-3.4 1 0 .8 2.3 2 2.3.8 0 1.6-.7 2.5-1.8l1.1.9c-1.2 1.5-2.4 2.4-3.6 2.4-2 0-2.1-2-2.3-2.1-.5.5-1.7 3.2-3.3 3.2-2.6 0-1.5-4-2-4-.5 0-1.6 1.2-3.7 4.1L3 17.5ZM3 20h18v1.5H3V20Z"/></svg>
    },
    edit(props) {
        // A signature is saved as an image file; a host with no file storage on the
        // plan withholds 'generated_images' and the server then renders nothing.
        if (!featureEnabled('generated_images')) {
            return (
                <ProPlaceholder
                    feature="generated_images"
                    title={__('Signature', 'craftforms')}
                    label={props.attributes.label}
                />
            );
        }
        return <SignatureFieldEdit {...props} />;
    },
    save() {
        return <InnerBlocks.Content />;
    },
});
