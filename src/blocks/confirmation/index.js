import { registerBlockType, getBlockTypes } from '@wordpress/blocks';
import { useBlockProps, useInnerBlocksProps, InnerBlocks, InspectorControls } from '@wordpress/block-editor';
import { PanelBody, ToggleControl, TextControl, Button, Notice } from '@wordpress/components';
import { useSelect, useDispatch, select as selectStore } from '@wordpress/data';
import { useState, useMemo, useEffect } from '@wordpress/element';
import { store as noticesStore } from '@wordpress/notices';
import { chevronUp, chevronDown } from '@wordpress/icons';
import { __ } from '@wordpress/i18n';

import blockMetadata from './block.json';
import { translateBlockMetadata } from '../shared';
import { describeAfterSubmit, afterSubmitFacts } from '../../shared/after-submit';

const ICON = (
    <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16zm-1.2-5.6-3-3L6.4 12.8l4.4 4.4 7-7-1.4-1.4-5.6 5.6z" />
    </svg>
);

// CraftForms blocks that make sense in a message (no fields: the form is gone by then).
const ALLOWED_CRAFTFORMS = ['craftforms/all-form-data', 'craftforms/qr-barcode'];

registerBlockType(blockMetadata.name, {
    ...translateBlockMetadata(blockMetadata),
    icon: { src: ICON },
    edit({ attributes, setAttributes, clientId }) {
        const { againButton, againLabel } = attributes;
        const [collapsed, setCollapsed] = useState(false);

        // The message replaces the form's own children, so it must sit directly in
        // the form block. It can be picked from the inserter anywhere (inside a Group,
        // Columns or Step too); dropped elsewhere, it moves itself to the form's end.
        const { rootId, formId } = useSelect((select) => {
            const be = select('core/block-editor');
            const form = be.getBlocks().find(b => b.name === 'craftforms/form');
            return {
                rootId: be.getBlockRootClientId(clientId),
                formId: form ? form.clientId : null,
            };
        }, [clientId]);
        const { moveBlockToPosition } = useDispatch('core/block-editor');
        const { createInfoNotice } = useDispatch(noticesStore);
        useEffect(() => {
            if (!formId || rootId === formId) return;
            // Read the live tree: a second run from a stale render would move it twice
            // and list it twice in the form.
            const be = selectStore('core/block-editor');
            const liveRoot = be.getBlockRootClientId(clientId);
            if (liveRoot === null || liveRoot === formId) return;
            moveBlockToPosition(clientId, liveRoot || '', formId, be.getBlockOrder(formId).length);
            createInfoNotice(__('The Confirmation is placed directly in the form, at its end: it replaces the whole form after sending.', 'craftforms'), {
                type: 'snackbar',
                id: 'craftforms-confirmation-moved',
            });
        }, [rootId, formId]); // eslint-disable-line react-hooks/exhaustive-deps
        // Same rule as the form's After Submission panel: a Redirect URL wins.
        const afterSubmit = useSelect((select) => {
            const meta = select('core/editor')?.getEditedPostAttribute('meta')?._craftforms_form_meta;
            return describeAfterSubmit(afterSubmitFacts(select('core/block-editor').getBlocks(), meta && typeof meta === 'object' ? meta : {}));
        }, []);
        const allowedBlocks = useMemo(
            () => getBlockTypes()
                .map(type => type.name)
                .filter(name => !name.startsWith('craftforms/') || ALLOWED_CRAFTFORMS.includes(name)),
            []
        );

        const blockProps = useBlockProps({ className: 'cf-confirmation cf-confirmation--editor cf-struct' + (collapsed ? ' is-collapsed' : '') });
        const innerBlocksProps = useInnerBlocksProps(
            { className: 'cf-confirmation__body' },
            {
                allowedBlocks,
                template: [
                    ['core/heading', { level: 3, content: __('Thank you!', 'craftforms') }],
                    ['core/paragraph', { content: __('We have received your message and will get back to you soon.', 'craftforms') }],
                ],
            }
        );

        return (
            <>
                <InspectorControls>
                    <PanelBody title={__('Confirmation', 'craftforms')}>
                        {afterSubmit.warning ? (
                            <Notice status="warning" isDismissible={false}>{afterSubmit.warning}</Notice>
                        ) : (
                            <p className="cf-confirmation__help">{afterSubmit.text}</p>
                        )}
                        <p className="cf-confirmation__help">
                            {__('Shown in place of the form after it’s sent. Insert answers with {{field.name}} (or {{email.name}}), {{submission.id}} and the other email tags; {{field.name|there}} uses “there” when the answer is empty.', 'craftforms')}
                        </p>
                        <p className="cf-confirmation__help">
                            {__('Show text only for some answers: {{#if service == \'repair\'}} … {{else}} … {{/if}}. Use field names and option values, as in Field Conditions.', 'craftforms')}
                        </p>
                        <ToggleControl
                            __nextHasNoMarginBottom
                            label={__('“Submit another response” button', 'craftforms')}
                            help={__('Brings the form back, empty, for another answer.', 'craftforms')}
                            checked={againButton}
                            onChange={value => setAttributes({ againButton: value })}
                        />
                        {againButton && (
                            <TextControl
                                __next40pxDefaultSize
                                __nextHasNoMarginBottom
                                label={__('Button text', 'craftforms')}
                                placeholder={__('Submit another response', 'craftforms')}
                                value={againLabel}
                                onChange={value => setAttributes({ againLabel: value })}
                            />
                        )}
                    </PanelBody>
                </InspectorControls>
                <section {...blockProps}>
                    <div className="cf-struct__chrome">
                        <header className="cf-struct__tab cf-confirmation__head">
                            <span className="cf-struct__icon" aria-hidden="true">{ICON}</span>
                            <span className="cf-struct__label">{__('Confirmation', 'craftforms')}</span>
                            <span className="cf-struct__meta">{__('Shown in place of the form after it’s sent', 'craftforms')}</span>
                            <Button
                                size="small"
                                icon={collapsed ? chevronDown : chevronUp}
                                label={collapsed ? __('Expand', 'craftforms') : __('Collapse', 'craftforms')}
                                aria-expanded={!collapsed}
                                onClick={() => setCollapsed(!collapsed)}
                            />
                        </header>
                    </div>
                    <div {...innerBlocksProps} />
                    {againButton && (
                        <p className="cf-confirmation__again" aria-hidden="true">
                            <span className="wp-block-craftforms-submit-button is-style-outline">
                                {againLabel || __('Submit another response', 'craftforms')}
                            </span>
                        </p>
                    )}
                </section>
            </>
        );
    },
    save() {
        return <InnerBlocks.Content />;
    },
});
