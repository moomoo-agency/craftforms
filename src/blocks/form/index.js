import { registerBlockType } from '@wordpress/blocks';
import { InspectorControls, useBlockProps, useInnerBlocksProps, InnerBlocks } from '@wordpress/block-editor';
import { useSelect, useDispatch } from '@wordpress/data';
import { useMemo, useEffect, useCallback } from '@wordpress/element';
import { __ } from '@wordpress/i18n';

import blockMetadata from './block.json';
import { ReInitButton, translateBlockMetadata } from '../shared';
import { GeneralFormPanel, DebugModeToggle, StyleSettingsPanel } from './components';

// The editor canvas holds a real <form>: a click on its submit button (or Enter in a field,
// which clicks that button) started the browser's own check, so the focus and the block
// selection jumped to the first empty field and the fields turned red. (2.6.7)
const preventEditorSubmit = (event) => {
    if (event.target.closest?.('button, input')?.type === 'submit') event.preventDefault();
};

registerBlockType(blockMetadata.name, {
    ...translateBlockMetadata(blockMetadata),
    edit: ({ attributes, setAttributes, clientId, className }) => {
        const { editPost } = useDispatch('core/editor');

        // Get form meta data from post meta and global variables
        const { formMeta, craftformsFormUuid, postType, currentPostId } = useSelect((select) => {
            const { getEditedPostAttribute, getCurrentPostType, getCurrentPostId } = select('core/editor');
            const postMeta = getEditedPostAttribute('meta');
            
            // Try multiple sources for form data
            let formData = {};
            if (postMeta?._craftforms_form_meta) {
                try {
                    formData = typeof postMeta._craftforms_form_meta === 'string' 
                        ? JSON.parse(postMeta._craftforms_form_meta) 
                        : postMeta._craftforms_form_meta;
                } catch (e) {
                    formData = {};
                }
            }
            
            // Fallback to window.craftformsFormData
            if (!formData.rest_name && window.craftformsFormData?.rest_name) {
                formData.rest_name = window.craftformsFormData.rest_name;
            }
            
            return {
                formMeta: formData,
                craftformsFormUuid: window.craftformsFormUuid || postMeta?._craftforms_form_uuid || '',
                postType: getCurrentPostType(),
                currentPostId: getCurrentPostId()
            };
        }, []);

        // Calculate the craftforms key (rest_name or uuid)
        const craftformsKey = useMemo(() => {
            if (formMeta.rest_name) {
                return formMeta.rest_name;
            } else if (craftformsFormUuid) {
                return craftformsFormUuid;
            } else {
                return '';
            }
        }, [formMeta.rest_name, craftformsFormUuid]);

        // Calculate the submission URL
        const submissionUrl = useMemo(() => {
            // Check for custom form action first
            if (formMeta.customFormAction && formMeta.formAction) {
                return formMeta.formAction;
            }

            if (craftformsKey) {
                const baseUrl = window.craftformsBlocksData?.rest_url || window.location.origin + '/wp-json/';
                return `${baseUrl}craftforms/v1/submit/${craftformsKey}`;
            } else {
                return '';
            }
        }, [craftformsKey, formMeta.customFormAction, formMeta.formAction]);

        // Automatically set ref attribute if current post is a craftforms_form
        // Always update ref to match current post ID (fixes issue with starter templates that may have incorrect ref)
        // Derived values, not edits: marked non-persistent so opening a form (e.g. one just
        // imported or created from a starter) doesn't flag it as having unsaved changes.
        // They are written with the next real save.
        const { __unstableMarkNextChangeAsNotPersistent: markNotPersistent } = useDispatch('core/block-editor');
        useEffect(() => {
            if (postType === 'craftforms_form' && currentPostId && attributes.ref !== currentPostId) {
                markNotPersistent();
                setAttributes({ ref: currentPostId });
            }
        }, [postType, currentPostId, attributes.ref, setAttributes]);

        // Generate a UUID client-side if the form has no rest_name and no UUID yet.
        // Mirrors what the PHP renderer does lazily, so the editor always has a key
        // and the web component can mount without throwing "Form label is required".
        useEffect(() => {
            if (!formMeta.rest_name && !craftformsFormUuid && postType === 'craftforms_form' && currentPostId) {
                const uuid = 'form_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
                editPost({ meta: { _craftforms_form_uuid: uuid } });
            }
        }, [formMeta.rest_name, craftformsFormUuid, postType, currentPostId, editPost]);

        // Generate a per-placement instanceId if not set. Stored as a block attribute
        // so each embedding of the same form gets a unique ID prefix for all field IDs,
        // preventing duplicate id/for/aria-* values when the same form appears twice on a page.
        useEffect(() => {
            if (!attributes.instanceId) {
                markNotPersistent();
                setAttributes({ instanceId: 'cfi_' + Math.random().toString(36).slice(2, 9) });
            }
        }, []);



        const isModern = (className || attributes.className || '').includes('is-style-modern');

        const setStyleVar = useCallback((key, value) => {
            // Also drop the stale 'u002du002d'-prefixed version of this key that older
            // plugin versions saved (Gutenberg escaped '--' and WP stripped backslashes).
            const { ['u002du002d' + key]: _stale, ...prev } = attributes.styleVars || {};
            setAttributes({ styleVars: { ...prev, [key]: value } });
        }, [attributes.styleVars, setAttributes]);

        const cssVarStyle = useMemo(() => {
            const vars = attributes.styleVars || {};
            return Object.fromEntries(
                Object.entries(vars)
                    .filter(([, v]) => v)
                    .map(([k, v]) => ['--' + k, v])
            );
        }, [attributes.styleVars]);

        // IMPORTANT: Call all hooks before conditional rendering
        // This prevents React Hooks order violations
        const blockProps = useInnerBlocksProps(
            useBlockProps({ style: cssVarStyle }),
            { allowedBlocks: true, __experimentalDirectInsert: true }
        );

        return (
            <>
                <InspectorControls>
                    <GeneralFormPanel
                        errorMessagesStyle={attributes.errorMessagesStyle || 'modern'}
                        setErrorMessagesStyle={(value) => setAttributes({ errorMessagesStyle: value })}
                    />
                    <StyleSettingsPanel
                        styleVars={attributes.styleVars || {}}
                        setStyleVar={setStyleVar}
                        isModern={isModern}
                        disableValidState={!!attributes.disableValidState}
                        setDisableValidState={(value) => setAttributes({ disableValidState: value })}
                    />
                    <ReInitButton>
                        <DebugModeToggle
                            debugMode={attributes.debug}
                            setDebugMode={(value) => setAttributes({ debug: value })}
                        />
                    </ReInitButton>
                </InspectorControls>
                <craftforms-form
                    {/* `class`, not className: React 18 writes className on a custom element as "classname". */
                    ...(['wide', 'full'].includes(attributes.align) ? { class: 'align' + attributes.align } : {})}
                    {...(craftformsKey ? { 'data-craftforms-key': craftformsKey } : {})}
                    {...(attributes.debug ? { 'data-debug': '' } : {})}
                >
                    <form
                        {...blockProps}
                        onClickCapture={preventEditorSubmit}
                        onSubmit={(event) => event.preventDefault()}
                    />
                </craftforms-form>
            </>
        );
    },
    save() {
        return <InnerBlocks.Content />;
    }
});