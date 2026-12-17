import { registerPlugin } from '@wordpress/plugins';
import registerTemplateCheck from '../shared/check/template-check';
import { PluginDocumentSettingPanel } from '@wordpress/edit-post';
import { pdfFont, pdfFontOptions, pdfFontCssUrl } from './pdf-fonts';
import { SelectControl, TextControl, TextareaControl, Notice, Button, Flex, FlexItem } from '@wordpress/components';
import { useSelect, useDispatch } from '@wordpress/data';
import { useEffect, useState, useRef } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import apiFetch from '@wordpress/api-fetch';
import domReady from '@wordpress/dom-ready';

import PdfCompiler from './pdf-compiler';

/**
 * Headless compile flag, read once at load. The frame name is what the setup wizard
 * sets: the block editor rewrites its own URL with replaceState early on, so a query
 * parameter is gone by the time an effect could read it.
 */
const AUTO_COMPILE = (() => {
    try {
        return window.name === 'craftforms-autocompile'
            || new URLSearchParams(window.location.search).get('craftforms-autocompile') === '1';
    } catch (e) {
        return false;
    }
})();
import DynamicDataPanel from '../email-template-editor/DynamicDataPanel';
import LegacyTagMigration from '../shared/legacy-tag-migration';
import { PdfStarterModal } from './pdf-starter-modal';
import FULL_WIDTH_BUTTON_STYLE from '../shared/full-width-button-style';
import TemplatePreviewModal from '../shared/template-preview-modal';
import Translations from '../form-editor/functionalities/Translations';
import { BlockGapControl, useCanvasBlockGap, BLOCK_GAP_META } from '../shared/block-gap';
import registerTagLinkFormat from '../shared/tag-link-format';
import useTemplateForm from '../shared/use-template-form';
import useConnectedFormTokens from '../blocks/shared/utils/use-connected-form-tokens';
import { getServerTokenGroups, getEmailSystemTokenGroup, getWcOrderTokenGroup, CUSTOM_NAMESPACE_OPTIONS } from '../blocks/shared/utils/dynamic-data-tokens';

// Text links to a tag ({{quote.order_link}}): "Link to a tag…" in the text toolbar
// (2.5.7). The core link box refuses anything that isn't an address.
const PDF_SITE_WIDE_GROUPS = [
    ...getServerTokenGroups(['site', 'date']),
    getEmailSystemTokenGroup(!!window.craftformsBlocksData?.features),
    getWcOrderTokenGroup(),
].filter(Boolean);
registerTagLinkFormat(() => {
    const { formId } = useTemplateForm('pdf', '_craftforms_pdf_linked_form_id');
    const { groups } = useConnectedFormTokens(formId);
    return { groups: [...groups, ...PDF_SITE_WIDE_GROUPS], customNamespaces: CUSTOM_NAMESPACE_OPTIONS.submitAction };
});

const POST_TYPE = 'craftforms_pdf';

// Page sizes in millimetres [width, height] (portrait).
const PAGE_SIZES = {
    a3: [297, 420],
    a4: [210, 297],
    a5: [148, 210],
    letter: [215.9, 279.4],
    legal: [215.9, 355.6],
};

const mmToPx = (mm) => Math.round((mm * 96) / 25.4);

const PdfTemplateEditor = () => {
    const [compilationError, setCompilationError] = useState(null);
    const [isCompiling, setIsCompiling] = useState(false);
    const [isPreviewOpen, setIsPreviewOpen] = useState(false);
    const [isStarterModalOpen, setIsStarterModalOpen] = useState(false);
    const previouslySavedRef = useRef(false);

    const { meta, postType, postId, isSaving, isAutosaving } = useSelect((select) => {
        const editor = select('core/editor');
        return {
            meta: editor.getEditedPostAttribute('meta') || {},
            postType: editor.getCurrentPostType(),
            postId: editor.getCurrentPostId(),
            isSaving: editor.isSavingPost(),
            isAutosaving: editor.isAutosavingPost(),
        };
    }, []);

    const { editPost } = useDispatch('core/editor');
    const { createNotice } = useDispatch('core/notices');

    if (postType !== POST_TYPE) {
        return null;
    }

    const safeMeta = meta;
    useCanvasBlockGap(safeMeta[BLOCK_GAP_META] ?? '');
    const setMeta = (patch) => editPost({ meta: { ...meta, ...patch } });

    // Resolved page geometry (mm), orientation-aware.
    const size = safeMeta._craftforms_pdf_page_size || 'a4';
    const orientation = safeMeta._craftforms_pdf_orientation || 'portrait';
    const customW = parseFloat(safeMeta._craftforms_pdf_custom_w) || 0;
    const customH = parseFloat(safeMeta._craftforms_pdf_custom_h) || 0;
    const marginT = parseFloat(safeMeta._craftforms_pdf_margin_top ?? 15);
    const marginR = parseFloat(safeMeta._craftforms_pdf_margin_right ?? 15);
    const marginB = parseFloat(safeMeta._craftforms_pdf_margin_bottom ?? 15);
    const marginL = parseFloat(safeMeta._craftforms_pdf_margin_left ?? 15);
    // Document font ('' = the theme's). Set on the canvas root, so the compiler
    // captures it like a theme font and inlines it on the top-level blocks.
    const fontSlug = safeMeta._craftforms_pdf_font || '';
    const font = pdfFont(fontSlug);

    const generateHash = async (content) => {
        const data = new TextEncoder().encode(content);
        const hashBuffer = await crypto.subtle.digest('SHA-256', data);
        return Array.from(new Uint8Array(hashBuffer)).map((b) => b.toString(16).padStart(2, '0')).join('');
    };

    /**
     * Compile the canvas and store the result. Shared by the save handler and the
     * headless auto-compile below.
     *
     * @return {Promise<boolean>} Whether compiled HTML was stored.
     */
    const compileAndStore = async () => {
        const result = await new PdfCompiler().compile();

        if (!result.success) {
            await apiFetch({
                path: `/craftforms/v1/pdf-templates/${postId}/compile`,
                method: 'POST',
                data: { compilation_error: result.error },
            }).catch(() => {});
            return false;
        }

        const postContent = wp.data.select('core/editor').getEditedPostAttribute('content');
        await apiFetch({
            path: `/craftforms/v1/pdf-templates/${postId}/compile`,
            method: 'POST',
            data: { compiled_html: result.html, post_content_hash: await generateHash(postContent) },
        });
        return true;
    };

    /**
     * Headless compile: a template the setup wizard created has no compiled HTML, and
     * only this screen can produce it — the compiler reads the rendered canvas. The
     * wizard loads this editor off-screen in a frame named `craftforms-autocompile`;
     * compile once the blocks are on screen, then report back. Nothing is saved.
     */
    useEffect(() => {
        // Also when a template was never compiled (imported from a file, created by
        // code): only this screen can compile it, so do it on open — nothing is saved.
        if (!postId || !(AUTO_COMPILE || window.craftformsPdfStarters?.needsCompile)) {
            return undefined;
        }

        let cancelled = false;
        const tell = (ok) => {
            if (window.parent !== window) {
                window.parent.postMessage({ type: 'craftforms-pdf-compiled', postId, ok }, window.location.origin);
            }
        };

        const canvasReady = () => {
            if (!wp.data.select('core/block-editor')?.getBlockCount()) return false;
            const iframe = document.querySelector('iframe[name="editor-canvas"]');
            const doc = iframe ? iframe.contentDocument : document;
            const root = doc?.querySelector('.is-root-container, .block-editor-writing-flow');
            return !!root && root.childElementCount > 0;
        };

        const started = Date.now();
        const tick = async () => {
            if (cancelled) return;
            if (!canvasReady()) {
                if (Date.now() - started > 20000) {
                    tell(false);
                    return;
                }
                setTimeout(tick, 300);
                return;
            }
            setTimeout(async () => {
                if (cancelled) return;
                try {
                    tell(await compileAndStore());
                } catch (error) {
                    console.error('[PdfTemplateEditor] Auto-compile failed:', error);
                    tell(false);
                }
            }, 600);
        };

        tick();
        return () => { cancelled = true; };
    }, [postId]);

    // Compile on save → POST table-safe HTML to the PDF compile endpoint.
    useEffect(() => {
        const handleSave = async () => {
            if (isAutosaving) return;

            if (!(isSaving && !previouslySavedRef.current)) {
                if (!isSaving) previouslySavedRef.current = false;
                return;
            }

            previouslySavedRef.current = true;
            setIsCompiling(true);
            setCompilationError(null);

            try {
                if (await compileAndStore()) {
                    createNotice('success', __('PDF template compiled successfully', 'craftforms'), { type: 'snackbar', isDismissible: true });
                } else {
                    setCompilationError(__('The template could not be compiled.', 'craftforms'));
                    createNotice('error', __('PDF compilation failed. Template saved but marked invalid.', 'craftforms'), { isDismissible: true });
                }
            } catch (error) {
                setCompilationError(error.message);
                createNotice('error', __('Failed to compile PDF template', 'craftforms'), { isDismissible: true });
            } finally {
                setIsCompiling(false);
            }
        };

        handleSave();
    }, [isSaving, isAutosaving, postId, createNotice]);

    // Page-fit canvas: size the editor content column to the printable width and
    // draw a faint guide line at every page boundary so overflow onto page 2/3
    // is visible ("does it fit A4?").
    useEffect(() => {
        let [w, h] = PAGE_SIZES[size] || PAGE_SIZES.a4;
        if (size === 'custom' && customW > 0 && customH > 0) {
            // Custom: landscape = longer side is the width; portrait = as typed.
            // Mirrors Dompdf_Renderer::custom_page_dimensions().
            w = customW;
            h = customH;
            if (orientation === 'landscape') {
                [w, h] = [Math.max(customW, customH), Math.min(customW, customH)];
            }
        } else if (orientation === 'landscape') {
            [w, h] = [h, w];
        }

        const contentW = Math.max(10, w - marginL - marginR);
        const pageContentH = Math.max(10, h - marginT - marginB);
        const guidePx = mmToPx(pageContentH);

        const cssText = `
            body.editor-styles-wrapper { background: #e8e8ea !important; }
            .is-root-container {
                width: ${mmToPx(contentW)}px !important;
                max-width: ${mmToPx(contentW)}px !important;
                margin: 24px auto !important;
                background-color: #fff;
                box-shadow: 0 1px 8px rgba(0,0,0,0.18);
                box-sizing: border-box;
                background-image: repeating-linear-gradient(
                    to bottom,
                    transparent 0,
                    transparent ${guidePx - 1}px,
                    rgba(214,54,56,0.45) ${guidePx - 1}px,
                    rgba(214,54,56,0.45) ${guidePx}px
                );
                ${font ? `font-family: ${font.stack} !important;` : ''}
            }`;
        const fontCss = pdfFontCssUrl(font);
        const FONT_LINK_ID = 'craftforms-pdf-font';

        const STYLE_ID = 'craftforms-pdf-page-canvas';

        const apply = () => {
            const iframe = document.querySelector('iframe[name="editor-canvas"]');
            const doc = iframe && iframe.contentDocument ? iframe.contentDocument : null;
            if (doc) {
                let style = doc.getElementById(STYLE_ID);
                if (!style) {
                    style = doc.createElement('style');
                    style.id = STYLE_ID;
                    doc.head.appendChild(style);
                }
                style.innerHTML = cssText;
                let link = doc.getElementById(FONT_LINK_ID);
                if (fontCss) {
                    if (!link) {
                        link = doc.createElement('link');
                        link.id = FONT_LINK_ID;
                        link.rel = 'stylesheet';
                        doc.head.appendChild(link);
                    }
                    if (link.getAttribute('href') !== fontCss) link.setAttribute('href', fontCss);
                } else if (link) {
                    link.remove();
                }
            } else {
                let style = document.getElementById(STYLE_ID);
                if (!style) {
                    style = document.createElement('style');
                    style.id = STYLE_ID;
                    document.head.appendChild(style);
                }
                style.innerHTML = cssText;
            }
        };

        apply();
        const interval = setInterval(apply, 600);
        return () => {
            clearInterval(interval);
            const iframe = document.querySelector('iframe[name="editor-canvas"]');
            const doc = iframe && iframe.contentDocument ? iframe.contentDocument : null;
            doc?.getElementById(STYLE_ID)?.remove();
            doc?.getElementById(FONT_LINK_ID)?.remove();
            document.getElementById(STYLE_ID)?.remove();
        };
    }, [size, orientation, customW, customH, marginT, marginR, marginB, marginL, fontSlug]);

    // The modal fetches and renders the preview (optionally with sample or submission data).
    const handlePreview = () => setIsPreviewOpen(true);

    const marginField = (label, key, value) => (
        <FlexItem>
            <TextControl
                label={label}
                type="number"
                min={0}
                value={value}
                onChange={(v) => setMeta({ [key]: v === '' ? 0 : parseFloat(v) })}
            />
        </FlexItem>
    );

    return (
        <>
            {compilationError && (
                <Notice status="error" isDismissible={false}>
                    <strong>{__('Compilation Error:', 'craftforms')}</strong> {compilationError}
                </Notice>
            )}
            {isCompiling && (
                <Notice status="info" isDismissible={false}>
                    {__('Compiling PDF template...', 'craftforms')}
                </Notice>
            )}

            <PluginDocumentSettingPanel
                name="craftforms-pdf-page"
                title={__('Page', 'craftforms')}
                className="craftforms-pdf-page-panel"
            >
                <SelectControl
                    label={__('Page size', 'craftforms')}
                    value={size}
                    options={[
                        { label: 'A4', value: 'a4' },
                        { label: 'A3', value: 'a3' },
                        { label: 'A5', value: 'a5' },
                        { label: __('Letter', 'craftforms'), value: 'letter' },
                        { label: __('Legal', 'craftforms'), value: 'legal' },
                        { label: __('Custom', 'craftforms'), value: 'custom' },
                    ]}
                    onChange={(v) => setMeta({ _craftforms_pdf_page_size: v })}
                />
                <SelectControl
                    label={__('Orientation', 'craftforms')}
                    value={orientation}
                    options={[
                        { label: __('Portrait', 'craftforms'), value: 'portrait' },
                        { label: __('Landscape', 'craftforms'), value: 'landscape' },
                    ]}
                    onChange={(v) => setMeta({ _craftforms_pdf_orientation: v })}
                />

                {size === 'custom' && (
                    <Flex>
                        <FlexItem>
                            <TextControl
                                label={__('Width (mm)', 'craftforms')}
                                type="number"
                                min={0}
                                value={customW || ''}
                                onChange={(v) => setMeta({ _craftforms_pdf_custom_w: v === '' ? 0 : parseFloat(v) })}
                            />
                        </FlexItem>
                        <FlexItem>
                            <TextControl
                                label={__('Height (mm)', 'craftforms')}
                                type="number"
                                min={0}
                                value={customH || ''}
                                onChange={(v) => setMeta({ _craftforms_pdf_custom_h: v === '' ? 0 : parseFloat(v) })}
                            />
                        </FlexItem>
                    </Flex>
                )}

                <SelectControl
                    label={__('Font', 'craftforms')}
                    value={fontSlug}
                    options={pdfFontOptions()}
                    onChange={(v) => setMeta({ _craftforms_pdf_font: v })}
                    help={__('For the whole document. Text you give its own font keeps it. Fonts like Inter or Lora are downloaded once from Google Fonts when the first PDF is made.', 'craftforms')}
                />

                <p style={{ margin: '12px 0 4px', fontWeight: 500 }}>{__('Margins (mm)', 'craftforms')}</p>
                <Flex wrap>
                    {marginField(__('Top', 'craftforms'), '_craftforms_pdf_margin_top', marginT)}
                    {marginField(__('Right', 'craftforms'), '_craftforms_pdf_margin_right', marginR)}
                    {marginField(__('Bottom', 'craftforms'), '_craftforms_pdf_margin_bottom', marginB)}
                    {marginField(__('Left', 'craftforms'), '_craftforms_pdf_margin_left', marginL)}
                </Flex>

                <div style={{ marginTop: 16 }}>
                    <BlockGapControl
                        value={safeMeta[BLOCK_GAP_META] ?? ''}
                        onChange={(value) => editPost({ meta: { ...meta, [BLOCK_GAP_META]: value } })}
                    />
                </div>

                <p style={{ marginTop: '12px', fontSize: '12px', color: '#666', fontStyle: 'italic' }}>
                    {__('The red guide line in the editor marks each page break.', 'craftforms')}
                </p>
            </PluginDocumentSettingPanel>

            <Translations kind="pdf" />

            <PluginDocumentSettingPanel
                name="craftforms-pdf-general"
                title={__('General', 'craftforms')}
                className="craftforms-pdf-general-panel"
            >
                <TextareaControl
                    label={__('Description', 'craftforms')}
                    value={safeMeta._craftforms_pdf_description || ''}
                    onChange={(v) => setMeta({ _craftforms_pdf_description: v })}
                    help={__('A brief description of this PDF template', 'craftforms')}
                    rows={3}
                />
            </PluginDocumentSettingPanel>

            <PluginDocumentSettingPanel
                name="craftforms-pdf-starters"
                title={__('Starter Templates', 'craftforms')}
                className="craftforms-pdf-starters-panel"
            >
                <Button
                    variant="secondary"
                    onClick={() => setIsStarterModalOpen(true)}
                    style={FULL_WIDTH_BUTTON_STYLE}
                >
                    {__('Choose PDF template', 'craftforms')}
                </Button>
            </PluginDocumentSettingPanel>

            <PluginDocumentSettingPanel
                name="craftforms-pdf-preview"
                title={__('Preview', 'craftforms')}
                className="craftforms-pdf-preview-panel"
            >
                <Button variant="secondary" onClick={handlePreview} style={FULL_WIDTH_BUTTON_STYLE}>
                    {__('Open the preview', 'craftforms')}
                </Button>
            </PluginDocumentSettingPanel>

            <PluginDocumentSettingPanel
                name="craftforms-pdf-dynamic-data"
                title={__('Dynamic Data', 'craftforms')}
                className="craftforms-pdf-dynamic-data-panel"
            >
                <DynamicDataPanel metaKey="_craftforms_pdf_linked_form_id" />
            </PluginDocumentSettingPanel>

            {isStarterModalOpen && (
                <PdfStarterModal
                    isOpen={isStarterModalOpen}
                    onClose={() => setIsStarterModalOpen(false)}
                />
            )}

            {isPreviewOpen && (
                <TemplatePreviewModal
                    kind="pdf"
                    postId={postId}
                    metaKey="_craftforms_pdf_linked_form_id"
                    title={__('PDF Template Preview', 'craftforms')}
                    onClose={() => setIsPreviewOpen(false)}
                />
            )}
        </>
    );
};

domReady(() => {
    registerPlugin('craftforms-pdf-template-editor', {
        render: PdfTemplateEditor,
        icon: null,
    });

    // Auto-show the starter picker on an empty PDF template.
    // Check form (2.6.1): top bar icon + sidebar.
    registerTemplateCheck('pdf');

    registerPlugin('craftforms-pdf-starter-picker', {
        render: PdfStarterModal,
        icon: null,
    });

    // Old {{email.*}} tags still render in PDFs; offer a one-click rename.
    registerPlugin('craftforms-pdf-legacy-tags', {
        render: () => <LegacyTagMigration />,
        icon: null,
    });
});
