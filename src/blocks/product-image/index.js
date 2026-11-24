import { registerBlockType } from '@wordpress/blocks';
import {
    InspectorControls,
    useBlockProps,
    MediaUpload,
    MediaUploadCheck,
} from '@wordpress/block-editor';
import {
    PanelBody,
    Button,
    ToggleControl,
    SelectControl,
    Spinner,
    __experimentalNumberControl as NumberControl,
} from '@wordpress/components';
import { __, _n, sprintf } from '@wordpress/i18n';
import { useState, useEffect } from '@wordpress/element';
import { useSelect } from '@wordpress/data';
import apiFetch from '@wordpress/api-fetch';

import blockMetadata from './block.json';
import { translateBlockMetadata } from '../shared';
import ImageConditionalLogicPanel from './components/ImageConditionalLogicPanel';

// ── Helpers ────────────────────────────────────────────────────────────────

function mapMediaToImage(media) {
    return {
        id: media.id,
        url: media.url || media.source_url || '',
        thumbUrl: media.sizes?.thumbnail?.source_url || media.sizes?.medium?.source_url || media.url || '',
        alt: media.alt_text || media.alt || '',
    };
}

// ── Editor preview ─────────────────────────────────────────────────────────

const EditorPreview = ({ images }) => {
    if (!images || images.length === 0) {
        return (
            <div style={{
                minHeight: '120px',
                background: 'var(--cf-surface-sunken, #f0f0f1)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: '4px',
                gap: '8px',
                color: 'var(--cf-text-subtle, #646970)',
                fontSize: '13px',
            }}>
                <span style={{ fontSize: '28px' }}>🖼</span>
                {__('No images selected', 'craftforms')}
            </div>
        );
    }

    return (
        <div>
            <div style={{
                width: '100%',
                aspectRatio: '1/1',
                overflow: 'hidden',
                borderRadius: '4px',
                background: 'var(--cf-surface-sunken, #f0f0f1)',
                marginBottom: '8px',
            }}>
                <img
                    src={images[0].url}
                    alt={images[0].alt || ''}
                    style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
                />
            </div>
            {images.length > 1 && (
                <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                    {images.map((img, i) => (
                        <div
                            key={img.id || i}
                            style={{
                                width: '48px',
                                height: '48px',
                                border: i === 0 ? '2px solid #007cba' : '2px solid #e0e0e0',
                                borderRadius: '3px',
                                overflow: 'hidden',
                                flexShrink: 0,
                            }}
                        >
                            <img
                                src={img.thumbUrl || img.url}
                                alt={img.alt || ''}
                                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            />
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

// ── Form selector panel ─────────────────────────────────────────────────────

const FormSelectorPanel = ({ connectedForm, setAttributes }) => {
    const [forms, setForms] = useState([]);
    const [isLoading, setIsLoading] = useState(true);

    const { postType, currentPostId } = useSelect((select) => {
        const { getCurrentPostType, getCurrentPostId } = select('core/editor');
        return { postType: getCurrentPostType(), currentPostId: getCurrentPostId() };
    }, []);

    // Auto-connect when inside a craftforms_form CPT
    useEffect(() => {
        if (postType === 'craftforms_form' && currentPostId && !connectedForm) {
            setAttributes({ connectedForm: currentPostId });
        }
    }, [postType, currentPostId, connectedForm]);

    useEffect(() => {
        apiFetch({ path: '/wp/v2/craftforms_form?per_page=100' })
            .then((data) => { setForms(data); setIsLoading(false); })
            .catch(() => { setForms([]); setIsLoading(false); });
    }, []);

    const formOptions = [
        { label: __('— No form —', 'craftforms'), value: '' },
        ...forms.map(f => ({ label: f.title?.rendered || __('(Untitled)', 'craftforms'), value: f.id.toString() })),
    ];

    return (
        <PanelBody title={__('Connected Form', 'craftforms')} initialOpen={false}>
            <p style={{ fontSize: '12px', color: 'var(--cf-text-subtle, #646970)', marginTop: 0 }}>
                {__('Connect a form to enable image conditional logic — images switch as users interact with form fields.', 'craftforms')}
            </p>
            {isLoading ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Spinner />
                    <span style={{ fontSize: '12px' }}>{__('Loading forms…', 'craftforms')}</span>
                </div>
            ) : (
                <SelectControl
                    label={__('Connected form', 'craftforms')}
                    value={connectedForm ? connectedForm.toString() : ''}
                    options={formOptions}
                    onChange={(val) => setAttributes({ connectedForm: val ? parseInt(val, 10) : undefined })}
                    __nextHasNoMarginBottom
                />
            )}
        </PanelBody>
    );
};

// ── Block registration ──────────────────────────────────────────────────────

registerBlockType(blockMetadata.name, {
    ...translateBlockMetadata(blockMetadata),
    // fill="none" set on each shape individually — WP core's
    // `.block-editor-block-icon svg { fill: currentColor }` only targets the
    // <svg> root, but fill is inherited, so a child with no fill of its own
    // renders as a solid currentColor blob instead of an outline.
    icon: {
        src: (
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <rect x="2" y="3" width="20" height="14" rx="2" fill="none" />
                <circle cx="8.5" cy="9.5" r="1.5" fill="none" />
                <polyline points="21 17 16 12 11 17" fill="none" />
                <polyline points="13 17 8 13 3 17" fill="none" />
                <rect x="6" y="19" width="3" height="2" rx="1" fill="none" />
                <rect x="10.5" y="19" width="3" height="2" rx="1" fill="none" />
                <rect x="15" y="19" width="3" height="2" rx="1" fill="none" />
            </svg>
        ),
    },

    edit: ({ attributes, setAttributes }) => {
        const {
            images = [],
            connectedForm,
            imageConditionalLogic = [],
            zoomEnabled,
            thumbnailSize,
            aspectRatio,
        } = attributes;

        const blockProps = useBlockProps();

        return (
            <>
                <InspectorControls>
                    {/* ── Images panel ── */}
                    <PanelBody title={__('Images', 'craftforms')} initialOpen={true}>
                        <p style={{ fontSize: '12px', color: 'var(--cf-text-subtle, #646970)', marginTop: 0 }}>
                            {__('Select one or more images. The first is shown by default; others become thumbnails.', 'craftforms')}
                        </p>

                        <MediaUploadCheck>
                            <MediaUpload
                                multiple="add"
                                gallery={false}
                                onSelect={(mediaItems) => {
                                    const arr = Array.isArray(mediaItems) ? mediaItems : [mediaItems];
                                    setAttributes({ images: arr.map(mapMediaToImage) });
                                }}
                                allowedTypes={['image']}
                                value={images.map(img => img.id).filter(Boolean)}
                                render={({ open }) => (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                        {images.length > 0 && (
                                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '4px' }}>
                                                {images.map((img, i) => (
                                                    <div key={img.id || i} style={{ position: 'relative' }}>
                                                        <img
                                                            src={img.thumbUrl || img.url}
                                                            alt={img.alt}
                                                            style={{ width: '52px', height: '52px', objectFit: 'cover', borderRadius: '3px', border: '1px solid var(--cf-border, #dcdcde)', display: 'block' }}
                                                        />
                                                        <button
                                                            type="button"
                                                            onClick={() => setAttributes({ images: images.filter((_, j) => j !== i) })}
                                                            style={{
                                                                position: 'absolute', top: '-6px', right: '-6px',
                                                                width: '18px', height: '18px', borderRadius: '50%',
                                                                background: 'var(--cf-danger, #b32d2e)', border: 'none', color: 'var(--cf-on-accent, #fff)',
                                                                fontSize: '12px', cursor: 'pointer', display: 'flex',
                                                                alignItems: 'center', justifyContent: 'center', lineHeight: 1, padding: 0,
                                                            }}
                                                            aria-label={__('Remove', 'craftforms')}
                                                        >
                                                            ×
                                                        </button>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                        <Button variant="secondary" onClick={open} style={{ justifyContent: 'center' }}>
                                            {images.length > 0 ? __('Edit / Add Images', 'craftforms') : __('Select Images', 'craftforms')}
                                        </Button>
                                    </div>
                                )}
                            />
                        </MediaUploadCheck>
                    </PanelBody>

                    {/* ── Form connection ── */}
                    <FormSelectorPanel connectedForm={connectedForm} setAttributes={setAttributes} />

                    {/* ── Image conditional logic ── */}
                    <ImageConditionalLogicPanel
                        connectedForm={connectedForm}
                        rules={imageConditionalLogic}
                        onChange={(rules) => setAttributes({ imageConditionalLogic: rules })}
                    />

                    {/* ── Settings ── */}
                    <PanelBody title={__('Settings', 'craftforms')} initialOpen={false}>
                        <ToggleControl
                            label={__('Enable zoom (lightbox on click)', 'craftforms')}
                            checked={!!zoomEnabled}
                            onChange={(val) => setAttributes({ zoomEnabled: val })}
                        />

                        <SelectControl
                            label={__('Aspect ratio', 'craftforms')}
                            value={aspectRatio || '1/1'}
                            options={[
                                { label: '1:1 (Square)',      value: '1/1' },
                                { label: '4:3',               value: '4/3' },
                                { label: '16:9',              value: '16/9' },
                                { label: '3:4 (Portrait)',    value: '3/4' },
                                { label: '2:3 (Portrait)',    value: '2/3' },
                                { label: 'Auto (image native)', value: 'auto' },
                            ]}
                            onChange={(val) => setAttributes({ aspectRatio: val })}
                            __nextHasNoMarginBottom
                        />

                        <div style={{ marginTop: '12px' }}>
                            <NumberControl
                                label={__('Thumbnail size (px)', 'craftforms')}
                                value={thumbnailSize || 64}
                                min={32}
                                max={160}
                                step={4}
                                onChange={(val) => setAttributes({ thumbnailSize: parseInt(val, 10) || 64 })}
                                __nextHasNoMarginBottom
                            />
                        </div>
                    </PanelBody>

                </InspectorControls>

                {/* Editor canvas */}
                <div {...blockProps}>
                    <EditorPreview images={images} />
                    {imageConditionalLogic.length > 0 && (
                        <div style={{ marginTop: '8px', fontSize: '12px', color: 'var(--cf-accent, var(--wp-admin-theme-color, #3858e9))', display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <span>🔀</span>
                            <span>
                                {imageConditionalLogic.length === 1
                                    ? __('1 image rule active', 'craftforms')
                                    : sprintf(
                                        /* translators: %d: number of active image rules */
                                        _n('%d image rule active', '%d image rules active', imageConditionalLogic.length, 'craftforms'),
                                        imageConditionalLogic.length
                                    )
                                }
                            </span>
                        </div>
                    )}
                </div>
            </>
        );
    },

    save: () => null, // server-side rendered
});
