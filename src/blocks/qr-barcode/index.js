/**
 * CraftForms QR Code / Barcode block (PDF templates only).
 *
 * The block stores a *value* (which may contain merge tags such as
 * {{pdf.number}} or {{order.token}}), a symbology and styling options.
 * In the editor we draw a throwaway preview with bwip-js so the author can see
 * roughly what they will get. The authoritative image is generated SERVER-SIDE
 * at PDF render time (see PDF_Generator::render_barcodes) once merge tags are
 * resolved — that is the only way each generated document can carry a unique
 * code (e.g. a per-attendee ticket QR).
 *
 * How it survives the PDF compile pass:
 *  - edit() renders a marker <div data-cf-barcode> carrying the data in
 *    `data-cf-*` attributes (these names avoid the compiler's strip-list).
 *  - The preview <svg data-cf-preview> is removed by PdfCompiler so only the
 *    bare marker reaches the compiled HTML. The server fills it in.
 */
import { registerBlockType } from '@wordpress/blocks';
import { useBlockProps, InspectorControls, BlockControls, AlignmentToolbar } from '@wordpress/block-editor';
import {
    PanelBody,
    SelectControl,
    TextareaControl,
    RangeControl,
    BaseControl,
    ColorPalette,
    __experimentalText as Text,
} from '@wordpress/components';
import { useState, useEffect } from '@wordpress/element';
import { __ } from '@wordpress/i18n';

import blockMetadata from './block.json';

const SYMBOLOGIES = [
    { label: __('QR Code', 'craftforms'), value: 'qrcode' },
    { label: __('Code 128', 'craftforms'), value: 'c128' },
    { label: __('EAN-13', 'craftforms'), value: 'ean13' },
    { label: __('UPC-A', 'craftforms'), value: 'upca' },
];

// Scanners need strong contrast, so the swatches stay to black, white and a
// near-black; any other colour is still reachable through the custom picker.
const QR_COLORS = [
    { name: __('Black', 'craftforms'), color: '#000000' },
    { name: __('Dark gray', 'craftforms'), color: '#1d2327' },
    { name: __('White', 'craftforms'), color: '#ffffff' },
];

// bwip-js barcode identifiers, keyed by our symbology slug.
const BCID = { qrcode: 'qrcode', c128: 'code128', ean13: 'ean13', upca: 'upca' };

const IS_LINEAR = (sym) => sym === 'c128' || sym === 'ean13' || sym === 'upca';

// Sample values used purely for the editor preview when the real value
// contains unresolved merge tags (bwip-js can't encode "{{...}}", and EAN/UPC
// require strictly-numeric input).
const SAMPLE = {
    qrcode: 'https://example.com/sample',
    c128: 'SAMPLE-12345',
    ean13: '5901234123457',
    upca: '036000291452',
};

const hasMergeTag = (str) => /\{\{[^}]+\}\}/.test(str || '');

/**
 * Build the value used for the editor preview only.
 */
function previewValue(symbology, value) {
    const v = (value || '').trim();
    if (v === '' || hasMergeTag(v)) {
        return SAMPLE[symbology] || SAMPLE.qrcode;
    }
    return v;
}

function Edit({ attributes, setAttributes }) {
    const { value, symbology, size, barHeight, ecLevel, color, bgColor, align } = attributes;
    const [previewSvg, setPreviewSvg] = useState('');
    const [previewError, setPreviewError] = useState('');

    // Generate the throwaway preview with bwip-js (dynamically imported so the
    // ~0.5MB library is code-split out of the shared blocks bundle).
    useEffect(() => {
        let cancelled = false;
        const text = previewValue(symbology, value);

        import('bwip-js/browser')
            .then((mod) => {
                const toSVG = mod.toSVG || (mod.default && mod.default.toSVG);
                if (!toSVG) {
                    throw new Error('bwip-js unavailable');
                }
                const opts = {
                    bcid: BCID[symbology] || 'qrcode',
                    text,
                    scale: 3,
                    backgroundcolor: (bgColor || '#ffffff').replace('#', ''),
                    barcolor: (color || '#000000').replace('#', ''),
                };
                if (symbology === 'qrcode') {
                    opts.eclevel = ecLevel || 'M';
                } else {
                    opts.height = 10;
                    opts.includetext = true;
                    opts.textcolor = (color || '#000000').replace('#', '');
                }
                const svg = toSVG(opts);
                if (!cancelled) {
                    setPreviewSvg(svg);
                    setPreviewError('');
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setPreviewSvg('');
                    setPreviewError(err.message || 'Preview failed');
                }
            });

        return () => {
            cancelled = true;
        };
    }, [symbology, value, ecLevel, color, bgColor]);

    const isLinear = IS_LINEAR(symbology);
    const boxW = size;
    const boxH = isLinear ? barHeight : size;

    // Alignment via margins so it survives the flex→table compile pass reliably.
    const wrapperMargin =
        align === 'center' ? '0 auto' : align === 'right' ? '0 0 0 auto' : '0';

    // The marker div: data-cf-* attributes are read server-side after merge-tag
    // resolution. data-cf-value keeps the raw value (merge tags intact). We strip
    // double quotes so the attribute can't be broken by a resolved value.
    const blockProps = useBlockProps({
        'data-cf-barcode': '1',
        'data-cf-type': symbology,
        'data-cf-value': (value || '').replace(/"/g, ''),
        'data-cf-ec': ecLevel || 'M',
        'data-cf-color': (color || '#000000').replace('#', ''),
        'data-cf-bg': (bgColor || '#ffffff').replace('#', ''),
        'data-cf-w': boxW,
        'data-cf-h': boxH,
        style: {
            display: 'block',
            width: `${boxW}px`,
            height: `${boxH}px`,
            margin: wrapperMargin,
            overflow: 'hidden',
        },
    });

    return (
        <>
            <BlockControls>
                <AlignmentToolbar
                    value={align}
                    onChange={(next) => setAttributes({ align: next || 'left' })}
                />
            </BlockControls>

            <InspectorControls>
                <PanelBody title={__('Code', 'craftforms')} initialOpen={true}>
                    <SelectControl
                        label={__('Type', 'craftforms')}
                        value={symbology}
                        options={SYMBOLOGIES}
                        onChange={(v) => setAttributes({ symbology: v })}
                    />
                    <TextareaControl
                        label={__('Value', 'craftforms')}
                        value={value}
                        onChange={(v) => setAttributes({ value: v })}
                        rows={2}
                        help={__(
                            'Encoded into the code when the PDF is generated. Use tags like {{pdf.number}}, {{order.token}} or {{field.email}}. EAN-13 and UPC-A need a number of the right length.',
                            'craftforms'
                        )}
                    />
                    {symbology === 'qrcode' && (
                        <SelectControl
                            label={__('Error correction', 'craftforms')}
                            value={ecLevel}
                            options={[
                                { label: __('Low (7%)', 'craftforms'), value: 'L' },
                                { label: __('Medium (15%)', 'craftforms'), value: 'M' },
                                { label: __('Quartile (25%)', 'craftforms'), value: 'Q' },
                                { label: __('High (30%)', 'craftforms'), value: 'H' },
                            ]}
                            onChange={(v) => setAttributes({ ecLevel: v })}
                        />
                    )}
                </PanelBody>

                <PanelBody title={__('Size & color', 'craftforms')} initialOpen={false}>
                    <RangeControl
                        label={isLinear ? __('Width (px)', 'craftforms') : __('Size (px)', 'craftforms')}
                        value={size}
                        onChange={(v) => setAttributes({ size: v || 160 })}
                        min={40}
                        max={600}
                        step={4}
                    />
                    {isLinear && (
                        <RangeControl
                            label={__('Height (px)', 'craftforms')}
                            value={barHeight}
                            onChange={(v) => setAttributes({ barHeight: v || 60 })}
                            min={20}
                            max={300}
                            step={4}
                        />
                    )}
                    <div style={{ marginTop: '16px' }}>
                    <BaseControl label={__('Foreground', 'craftforms')} __nextHasNoMarginBottom>
                        <ColorPalette
                            colors={QR_COLORS}
                            value={color}
                            onChange={(value) => setAttributes({ color: value || '#000000' })}
                            clearable={false}
                            aria-label={__('Foreground', 'craftforms')}
                        />
                    </BaseControl>
                    </div>
                    <div style={{ marginTop: '16px' }}>
                    <BaseControl label={__('Background', 'craftforms')} __nextHasNoMarginBottom>
                        <ColorPalette
                            colors={QR_COLORS}
                            value={bgColor}
                            onChange={(value) => setAttributes({ bgColor: value || '#ffffff' })}
                            clearable={false}
                            aria-label={__('Background', 'craftforms')}
                        />
                    </BaseControl>
                    </div>
                </PanelBody>
            </InspectorControls>

            <div {...blockProps}>
                {previewError ? (
                    <Text variant="muted" data-cf-preview="1">
                        {__('Preview unavailable:', 'craftforms')} {previewError}
                    </Text>
                ) : previewSvg ? (
                    <span
                        data-cf-preview="1"
                        style={{ display: 'block', width: '100%', height: '100%' }}
                        // eslint-disable-next-line react/no-danger
                        dangerouslySetInnerHTML={{ __html: previewSvg }}
                    />
                ) : (
                    <span data-cf-preview="1">{__('Generating preview…', 'craftforms')}</span>
                )}
            </div>
        </>
    );
}

registerBlockType(blockMetadata.name, {
    ...blockMetadata,
    edit: Edit,
    // Dynamic block: the PDF compiler captures the editor DOM (the marker div),
    // not save() output, and the server generates the real image. Returning null
    // keeps the block valid without persisting a stale preview.
    save: () => null,
});
