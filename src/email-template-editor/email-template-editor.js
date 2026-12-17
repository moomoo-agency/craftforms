import { registerPlugin } from '@wordpress/plugins';
import registerTemplateCheck from '../shared/check/template-check';
import { PluginDocumentSettingPanel } from '@wordpress/edit-post';
import { TextControl, TextareaControl, SelectControl, BaseControl, ColorPalette, Notice, Button } from '@wordpress/components';
import { useSelect, useDispatch } from '@wordpress/data';
import { useEffect, useState, useRef } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import apiFetch from '@wordpress/api-fetch';
import domReady from '@wordpress/dom-ready';

import HideTitle from './hide-title';
import EmailCompiler from './email-compiler';
import DynamicDataPanel from './DynamicDataPanel';
import LegacyTagMigration from '../shared/legacy-tag-migration';
import { EmailTemplateVariationPicker } from './email-template-variation-picker';
import DynamicDataPicker from '../blocks/shared/components/DynamicDataPicker';
import { getServerTokenGroups, getEmailSystemTokenGroup, getWcOrderTokenGroup, CUSTOM_NAMESPACE_OPTIONS } from '../blocks/shared/utils/dynamic-data-tokens';
import useConnectedFormTokens from '../blocks/shared/utils/use-connected-form-tokens';
import FULL_WIDTH_BUTTON_STYLE from '../shared/full-width-button-style';
import TemplatePreviewModal from '../shared/template-preview-modal';
import useTemplateForm from '../shared/use-template-form';
import Translations from '../form-editor/functionalities/Translations';
import { BlockGapControl, useCanvasBlockGap, BLOCK_GAP_META } from '../shared/block-gap';
import registerButtonLinkPanel from './button-link-panel';
import registerTagLinkFormat from '../shared/tag-link-format';

// Quiet, email-safe backgrounds; any other colour is one click away in the
// palette's custom picker.
const EMAIL_BG_COLORS = [
    { name: __('White', 'craftforms'), color: '#ffffff' },
    { name: __('Off-white', 'craftforms'), color: '#f6f7f7' },
    { name: __('Light gray', 'craftforms'), color: '#f0f0f1' },
    { name: __('Warm white', 'craftforms'), color: '#faf7f2' },
    { name: __('Pale blue', 'craftforms'), color: '#eef4fb' },
];

// Site-wide groups: always available regardless of which (if any) form is
// connected. 'site'/'date' are resolved by Abstract_Submit_Action::
// build_context() at send time (Send_Email_Template_Action). No 'post'/'term'
// here on purpose — at submit time there's no page being viewed, only the
// submission, so "which post" has no well-defined answer. 'catalog.*' is
// folded into the 'Submission/Order' group below (not requested standalone
// here) instead of also showing a separate "Connected item" group — see
// getEmailSystemTokenGroup()/dynamic-data-tokens.js. That group's
// submission.id needs a Save Submission action earlier in the list; order.id
// (Catalog only, never WooCommerce) is auto-injected first for a Catalog-
// connected form, so it needs no manual ordering.
const EMAIL_SITE_WIDE_GROUPS = [
    ...getServerTokenGroups(['site', 'date']),
    getEmailSystemTokenGroup(!!window.craftformsBlocksData?.features),
    getWcOrderTokenGroup(),
].filter(Boolean);
const EMAIL_CUSTOM_NAMESPACES = CUSTOM_NAMESPACE_OPTIONS.submitAction;
const LINKED_FORM_META_KEY = '_craftforms_linked_form_id';

// Buttons: a Link panel that takes tags (the core link box refuses {{…}}).
const useEmailLinkGroups = () => {
    const { formId } = useTemplateForm('email', LINKED_FORM_META_KEY);
    const { groups } = useConnectedFormTokens(formId);
    return { groups: [...groups, ...EMAIL_SITE_WIDE_GROUPS], customNamespaces: EMAIL_CUSTOM_NAMESPACES };
};
registerButtonLinkPanel('craftforms_email', useEmailLinkGroups);
// Text links too: "Link to a tag…" in the text toolbar (2.5.7).
registerTagLinkFormat(useEmailLinkGroups);

/**
 * Headless compile flag, read once at load. The frame name is what the setup wizard
 * actually sets: the block editor rewrites its own URL with replaceState early on, so a
 * query parameter is gone by the time an effect could read it.
 */
const AUTO_COMPILE = (() => {
    try {
        return window.name === 'craftforms-autocompile'
            || new URLSearchParams(window.location.search).get('craftforms-autocompile') === '1';
    } catch (e) {
        return false;
    }
})();

// Initialize global email tags array for autocomplete
window.craftformsEmailTags = window.craftformsEmailTags || [];

const EmailTemplateEditor = () => {
    const [compilationError, setCompilationError] = useState(null);
    const [isCompiling, setIsCompiling] = useState(false);
    const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false);
    const [isStarterModalOpen, setIsStarterModalOpen] = useState(false);
    const previouslySavedRef = useRef(false);

    const { meta, postTitle, postType, postId, isSaving, isAutosaving } = useSelect((select) => {
        const editor = select('core/editor');
        return {
            meta: editor.getEditedPostAttribute('meta') || {},
            postTitle: editor.getEditedPostAttribute('title'),
            postType: editor.getCurrentPostType(),
            postId: editor.getCurrentPostId(),
            isSaving: editor.isSavingPost(),
            isAutosaving: editor.isAutosavingPost()
        };
    }, []);

    // Dispatch functions
    // IMPORTANT: Must be called before any conditional returns (React Rules of Hooks)
    const { editPost } = useDispatch('core/editor');
    const { createNotice } = useDispatch('core/notices');

    // Local/form-specific groups (submitted fields, exposed Smart Variables) for
    // whichever form is connected via the Dynamic Data panel's "Select Form" —
    // same fetch DynamicDataPanel does for its own tag list, kept independent
    // so this component doesn't depend on that panel's internal state.
    // IMPORTANT: Must be called before any conditional returns (React Rules of Hooks)
    // The sending form: chosen in Dynamic Data, else found from forms' submit actions.
    const { formId: templateFormId } = useTemplateForm('email', LINKED_FORM_META_KEY);
    const { groups: connectedFormGroups } = useConnectedFormTokens(templateFormId);
    const emailTokenGroups = [...connectedFormGroups, ...EMAIL_SITE_WIDE_GROUPS];

    // Return null if wrong post type
    if (postType !== 'craftforms_email') {
        return null;
    }

    // Meta is always available (at minimum an empty object from useSelect)
    const safeMeta = meta;
    useCanvasBlockGap(safeMeta[BLOCK_GAP_META] ?? '');

    // Helper: Generate SHA-256 hash
    const generateHash = async (content) => {
        const encoder = new TextEncoder();
        const data = encoder.encode(content);
        const hashBuffer = await crypto.subtle.digest('SHA-256', data);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
        return hashHex;
    };

    /**
     * Compile the editor canvas and store the result. Shared by the save handler and the
     * headless auto-compile below.
     *
     * @return {Promise<boolean>} Whether compiled HTML was stored.
     */
    const compileAndStore = async () => {
        const compiler = new EmailCompiler();
        const result = await compiler.compile();

        if (!result.success) {
            await apiFetch({
                path: `/craftforms/v1/email-templates/${postId}/compile`,
                method: 'POST',
                data: { compilation_error: result.error },
            }).catch(() => {});
            return false;
        }

        const postContent = wp.data.select('core/editor').getEditedPostAttribute('content');
        await apiFetch({
            path: `/craftforms/v1/email-templates/${postId}/compile`,
            method: 'POST',
            data: {
                compiled_html: result.html,
                post_content_hash: await generateHash(postContent),
                bg_color: safeMeta._craftforms_template_bg_color || '#ffffff',
            },
        });
        return true;
    };

    /**
     * Headless compile: a template created outside this editor (by the Getting Started
     * setup wizard) has no compiled HTML, and only this screen can produce it — the
     * compiler reads the rendered canvas. The wizard loads this editor off-screen in a
     * frame named `craftforms-autocompile`; compile once the blocks are on screen, then
     * report back.
     * Nothing is saved: the post content is already stored, this only fills the cache.
     */
    useEffect(() => {
        if (!postId || !AUTO_COMPILE) {
            return;
        }

        let cancelled = false;
        const tell = (ok) => {
            if (window.parent !== window) {
                window.parent.postMessage({ type: 'craftforms-email-compiled', postId, ok }, window.location.origin);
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
            // Let styles and webfonts settle before reading computed styles.
            setTimeout(async () => {
                if (cancelled) return;
                try {
                    tell(await compileAndStore());
                } catch (error) {
                    console.error('[EmailTemplateEditor] Auto-compile failed:', error);
                    tell(false);
                }
            }, 600);
        };

        tick();
        return () => { cancelled = true; };
    }, [postId]);

    // Handle save compilation
    useEffect(() => {
        const handleSave = async () => {
            // Skip if autosaving
            if (isAutosaving) {
                return;
            }

            // Only compile when save starts (isSaving becomes true)
            if (!(isSaving && !previouslySavedRef.current)) {
                if (!isSaving) {
                    // Reset flag when save completes
                    previouslySavedRef.current = false;
                }
            } else {
                previouslySavedRef.current = true;
                setIsCompiling(true);
                setCompilationError(null);

                try {
                    const compiled = await compileAndStore();

                    if (compiled) {
                        createNotice(
                            'success',
                            __('Email template compiled successfully', 'craftforms'),
                            {type: 'snackbar', isDismissible: true}
                        );
                    } else {
                        console.error('[EmailTemplateEditor] Compilation failed');
                        setCompilationError(__('The template could not be compiled.', 'craftforms'));
                        createNotice(
                            'error',
                            __('Email template compilation failed. Template saved but marked as invalid.', 'craftforms'),
                            {isDismissible: true}
                        );
                    }

                } catch (error) {
                    console.error('[EmailTemplateEditor] Compilation error:', error);
                    setCompilationError(error.message);

                    createNotice(
                        'error',
                        __('Failed to compile email template', 'craftforms'),
                        {isDismissible: true}
                    );
                } finally {
                    setIsCompiling(false);
                }
            }
        };

        handleSave();
    }, [isSaving, isAutosaving, postId, createNotice]);

    // Apply background color to editor canvas
    useEffect(() => {
        const bgColor = safeMeta._craftforms_template_bg_color || '#ffffff';

        // Function to inject background color CSS
        const applyBackgroundColor = () => {
            // Target the editor iframe (modern Gutenberg)
            const iframe = document.querySelector('iframe[name="editor-canvas"]');

            if (iframe && iframe.contentDocument) {
                const iframeDoc = iframe.contentDocument;

                // Remove existing style if present
                const existingStyle = iframeDoc.getElementById('craftforms-email-bg-style-iframe');
                if (existingStyle) {
                    existingStyle.remove();
                }

                // Create and inject new style
                const style = iframeDoc.createElement('style');
                style.id = 'craftforms-email-bg-style-iframe';
                style.innerHTML = `
                    body.editor-styles-wrapper {
                        background-color: ${bgColor} !important;
                    }
                `;

                iframeDoc.head.appendChild(style);
            } else {
                // Fallback for non-iframe mode (legacy Gutenberg)
                // Remove existing style if present
                const existingStyle = document.getElementById('craftforms-email-bg-style-parent');
                if (existingStyle) {
                    existingStyle.remove();
                }

                // Create and inject new style into parent document
                const style = document.createElement('style');
                style.id = 'craftforms-email-bg-style-parent';
                style.innerHTML = `
                    body.editor-styles-wrapper,
                    .block-editor-writing-flow {
                        background-color: ${bgColor} !important;
                    }
                `;

                document.head.appendChild(style);
            }
        };

        // Apply immediately
        applyBackgroundColor();

        // Also watch for iframe load (in case it's not ready yet)
        const checkIframe = setInterval(() => {
            const iframe = document.querySelector('iframe[name="editor-canvas"]');
            if (iframe && iframe.contentDocument) {
                applyBackgroundColor();
                clearInterval(checkIframe);
            }
        }, 500);

        // Cleanup
        return () => {
            clearInterval(checkIframe);

            // Remove styles from iframe
            const iframe = document.querySelector('iframe[name="editor-canvas"]');
            if (iframe && iframe.contentDocument) {
                const iframeStyle = iframe.contentDocument.getElementById('craftforms-email-bg-style-iframe');
                if (iframeStyle) {
                    iframeStyle.remove();
                }
            }

            // Remove styles from parent document
            const parentStyle = document.getElementById('craftforms-email-bg-style-parent');
            if (parentStyle) {
                parentStyle.remove();
            }
        };
    }, [safeMeta._craftforms_template_bg_color]);

    // Handle export button click
    const handleExportClick = async () => {
        try {
            const response = await apiFetch({
                path:  `/craftforms/v1/export/email-template/${postId}`,
                parse: false,
            });

            const blob    = await response.blob();
            const blobUrl = URL.createObjectURL(blob);
            const a       = document.createElement('a');
            a.href        = blobUrl;
            a.download    = `email-template-${postId}.crafttemplate.html`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(blobUrl);
        } catch (error) {
            console.error('[EmailTemplateEditor] Export failed:', error);
            createNotice('error', __('Export failed. Please try again.', 'craftforms'), {
                type: 'snackbar',
                isDismissible: true,
            });
        }
    };

    // Handle preview button click — the modal fetches and renders the preview.
    const handlePreviewClick = () => setIsPreviewModalOpen(true);

    return (
        <>
            <HideTitle />

            {/* Show compilation error notice */}
            {compilationError && (
                <Notice status="error" isDismissible={false}>
                    <strong>{__('Compilation Error:', 'craftforms')}</strong> {compilationError}
                </Notice>
            )}

            {/* Show compiling indicator */}
            {isCompiling && (
                <Notice status="info" isDismissible={false}>
                    {__('Compiling email template...', 'craftforms')}
                </Notice>
            )}

            <PluginDocumentSettingPanel
                name="craftforms-email-settings-settings"
                title={__('Email settings', 'craftforms')}
                className="craftforms-email-settings-panel"
            >
                <TextControl
                    label={
                        <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                            {__('Email Subject', 'craftforms')}
                            <DynamicDataPicker
                                groups={emailTokenGroups}
                                customNamespaces={EMAIL_CUSTOM_NAMESPACES}
                                onInsert={(token) => editPost({ meta: { ...meta, _craftforms_template_subject: (safeMeta._craftforms_template_subject || '') + token } })}
                            />
                        </span>
                    }
                    value={safeMeta._craftforms_template_subject || ''}
                    onChange={(value) => {
                        editPost({
                            meta: { ...meta, _craftforms_template_subject: value }
                        });
                    }}
                    placeholder={__('e.g., New Form Submission', 'craftforms')}
                    help={__('You can use tags like {{field.name}} or {{site.name}}.', 'craftforms')}
                />

                <TextControl
                    label={
                        <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                            {__('Email Recipient', 'craftforms')}
                            <DynamicDataPicker
                                groups={emailTokenGroups}
                                customNamespaces={EMAIL_CUSTOM_NAMESPACES}
                                onInsert={(token) => editPost({ meta: { ...meta, _craftforms_template_recipient: (safeMeta._craftforms_template_recipient || '') + token } })}
                            />
                        </span>
                    }
                    type="text"
                    value={safeMeta._craftforms_template_recipient || ''}
                    onChange={(value) => {
                        editPost({
                            meta: { ...meta, _craftforms_template_recipient: value }
                        });
                    }}
                    placeholder={__('e.g., admin@example.com', 'craftforms')}
                    help={__('One address or several, separated by commas or semicolons. Tags work too, for example: office@example.com, {{site.admin_email}}', 'craftforms')}
                />

                <TextControl
                    label={
                        <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                            {__('Reply To', 'craftforms')}
                            <DynamicDataPicker
                                groups={emailTokenGroups}
                                customNamespaces={EMAIL_CUSTOM_NAMESPACES}
                                onInsert={(token) => editPost({ meta: { ...meta, _craftforms_template_reply_to: (safeMeta._craftforms_template_reply_to || '') + token } })}
                            />
                        </span>
                    }
                    value={safeMeta._craftforms_template_reply_to || ''}
                    onChange={(value) => {
                        editPost({
                            meta: { ...meta, _craftforms_template_reply_to: value }
                        });
                    }}
                    placeholder={__('e.g., {{field.email}}', 'craftforms')}
                    help={__('Where a reply goes. On an email to you, use the visitor’s email field ({{field.email}}), so pressing Reply answers them. Leave empty on emails to the visitor.', 'craftforms')}
                />
            </PluginDocumentSettingPanel>

            <Translations kind="email" />

            <PluginDocumentSettingPanel
                name="craftforms-general-settings"
                title={__('General', 'craftforms')}
                className="craftforms-general-panel"
            >
                <TextareaControl
                    label={__('Description', 'craftforms')}
                    value={safeMeta._craftforms_template_description || ''}
                    onChange={(value) => {
                        editPost({
                            meta: { ...meta, _craftforms_template_description: value }
                        });
                    }}
                    help={__('A brief description of this email template', 'craftforms')}
                    rows={3}
                />
            </PluginDocumentSettingPanel>

            <PluginDocumentSettingPanel
                name="craftforms-styles-settings"
                title={__('Styles', 'craftforms')}
                className="craftforms-styles-panel"
            >
                <BaseControl label={__('Background Color', 'craftforms')} __nextHasNoMarginBottom>
                    <ColorPalette
                        colors={EMAIL_BG_COLORS}
                        value={safeMeta._craftforms_template_bg_color || '#ffffff'}
                        onChange={(value) => {
                            editPost({
                                meta: { ...meta, _craftforms_template_bg_color: value || '#ffffff' }
                            });
                        }}
                        clearable={false}
                        aria-label={__('Background Color', 'craftforms')}
                    />
                </BaseControl>

                <div style={{ marginTop: 16 }}>
                    <BlockGapControl
                        value={safeMeta[BLOCK_GAP_META] ?? ''}
                        onChange={(value) => editPost({ meta: { ...meta, [BLOCK_GAP_META]: value } })}
                    />
                </div>
            </PluginDocumentSettingPanel>

            <PluginDocumentSettingPanel
                name="craftforms-email-starters"
                title={__('Starter Templates', 'craftforms')}
                className="craftforms-email-starters-panel"
            >
                <Button
                    variant="secondary"
                    onClick={() => setIsStarterModalOpen(true)}
                    style={FULL_WIDTH_BUTTON_STYLE}
                >
                    {__('Choose email template', 'craftforms')}
                </Button>
            </PluginDocumentSettingPanel>

            <PluginDocumentSettingPanel
                name="craftforms-email-template-panel"
                title={__('Email Template Preview', 'craftforms')}
                className="craftforms-email-template-panel"
            >
                <Button
                    variant="secondary"
                    onClick={handlePreviewClick}
                    style={FULL_WIDTH_BUTTON_STYLE}
                >
                    {__('Open the preview', 'craftforms')}
                </Button>
            </PluginDocumentSettingPanel>

            <PluginDocumentSettingPanel
                name="craftforms-dynamic-data"
                title={__('Dynamic Data', 'craftforms')}
                className="craftforms-dynamic-data-panel"
            >
                <DynamicDataPanel />
            </PluginDocumentSettingPanel>

            <PluginDocumentSettingPanel
                name="craftforms-email-template-export"
                title={__('Export', 'craftforms')}
                className="craftforms-email-template-export-panel"
            >
                <Button
                    variant="secondary"
                    onClick={handleExportClick}
                    style={FULL_WIDTH_BUTTON_STYLE}
                >
                    {__('Export Template', 'craftforms')}
                </Button>
            </PluginDocumentSettingPanel>

            {/* Starter Templates Modal (sidebar-triggered) */}
            {isStarterModalOpen && (
                <EmailTemplateVariationPicker
                    isOpen={isStarterModalOpen}
                    onClose={() => setIsStarterModalOpen(false)}
                />
            )}

            {/* Preview Modal */}
            {isPreviewModalOpen && (
                <TemplatePreviewModal
                    kind="email"
                    postId={postId}
                    metaKey={LINKED_FORM_META_KEY}
                    title={__('Email Template Preview', 'craftforms')}
                    onClose={() => setIsPreviewModalOpen(false)}
                />
            )}
        </>
    );
};

// Register the plugin after DOM is ready and React is initialized
domReady(() => {
    registerPlugin('craftforms-email-template-editor', {
        render: EmailTemplateEditor,
        icon: null
    });

    // Check form (2.6.1): top bar icon + sidebar.
    registerTemplateCheck('email');

    registerPlugin('craftforms-email-starter-picker', {
        render: EmailTemplateVariationPicker,
        icon: null
    });

    // Old {{email.*}} tags still render; offer a one-click rename to the current names.
    registerPlugin('craftforms-email-legacy-tags', {
        render: () => <LegacyTagMigration metaKeys={['_craftforms_template_subject', '_craftforms_template_recipient', '_craftforms_template_reply_to']} />,
        icon: null
    });
});
