import { registerBlockType, createBlock, cloneBlock } from '@wordpress/blocks';
import { useBlockProps, useInnerBlocksProps, InnerBlocks, InspectorControls, BlockControls } from '@wordpress/block-editor';
import { PanelBody, ToggleControl, TextControl, ToolbarGroup, ToolbarButton, Button, SelectControl, ExternalLink } from '@wordpress/components';
import { useSelect, useDispatch } from '@wordpress/data';
import { useState, useMemo } from '@wordpress/element';
import { plus } from '@wordpress/icons';
import { __, sprintf } from '@wordpress/i18n';

import blockMetadata from './block.json';
import { translateBlockMetadata, useFormFieldsInDocument } from '../shared';
import { STEPS_ICON, setStepsCollapsed, buildStepGraph } from './utils';
import StepMapStrip from './StepMapStrip';
import StepMapModal from './StepMapModal';
import LockedFeature from '../../form-editor/components/LockedFeature';
import { showLockedFeatures } from '../../shared/locked-features';

const SHARE_PANEL = 'craftforms-form-editor/craftforms-share-link';

/**
 * Conversational forms are made for a page of their own: the state of the form's
 * full-screen link (Form tab), with a button that opens that panel.
 */
function FullScreenLinkRow() {
    const data = window.craftformsBlocksData?.share;
    const { saved, status, panelOpen } = useSelect((select) => {
        const editor = select('core/editor');
        return {
            saved: editor.getCurrentPostAttribute('meta')?._craftforms_share || {},
            status: editor.getEditedPostAttribute('status'),
            panelOpen: editor.isEditorPanelOpened?.(SHARE_PANEL),
        };
    }, []);
    const { openGeneralSidebar } = useDispatch('core/edit-post');
    const { toggleEditorPanelOpened } = useDispatch('core/editor');
    if (!data) return null;
    const live = saved.enabled && status === 'publish' && saved.slug;
    const url = live ? data.base + saved.slug + '/' : '';
    const openPanel = () => {
        openGeneralSidebar('edit-post/document');
        if (!panelOpen) toggleEditorPanelOpened?.(SHARE_PANEL);
        window.setTimeout(() => {
            const title = [...document.querySelectorAll('.components-panel__body-title')]
                .find(el => el.textContent.trim() === __('Full-screen link', 'craftforms'));
            title?.scrollIntoView({ block: 'start', behavior: 'smooth' });
        }, 150);
    };
    return (
        <div className="cf-steps__share">
            <span className="cf-steps__share-label">{__('Full-screen page', 'craftforms')}</span>
            {live
                ? <ExternalLink href={url}>{url.replace(/^https?:\/\//, '')}</ExternalLink>
                : <span className="cf-steps__share-off">{__('Off', 'craftforms')}</span>}
            <Button variant="link" onClick={openPanel}>
                {live ? __('Settings', 'craftforms') : __('Set up', 'craftforms')}
            </Button>
        </div>
    );
}

const STRIP_KEY = 'craftforms-steps-strip';

function readStripPref() {
    try {
        return window.localStorage.getItem(STRIP_KEY) !== 'off';
    } catch (e) {
        return true;
    }
}

registerBlockType(blockMetadata.name, {
    ...translateBlockMetadata(blockMetadata),
    icon: { src: STEPS_ICON },
    transforms: {
        from: [
            {
                // Select the fields of an existing form → "Steps": they become Step 1.
                type: 'block',
                isMultiBlock: true,
                blocks: ['*'],
                __experimentalConvert(blocks) {
                    if (blocks.some(b => b.name === 'craftforms/steps' || b.name === 'craftforms/step')) {
                        return undefined;
                    }
                    return createBlock('craftforms/steps', {}, [
                        createBlock(
                            'craftforms/step',
                            { title: __('Step 1', 'craftforms') },
                            blocks.map(b => cloneBlock(b))
                        ),
                    ]);
                },
            },
        ],
    },
    edit({ attributes, setAttributes, clientId }) {
        const { layout = 'classic', autoAdvance, requireValid, showTitles, scrollToTop, nextLabel, backLabel } = attributes;
        const isPro = !!window.craftformsBlocksData?.features;
        const conversational = layout === 'conversational';
        const { steps, selectedIndex, hasConfirmation } = useSelect((select) => {
            const be = select('core/block-editor');
            const list = be.getBlocks(clientId);
            const selected = be.getSelectedBlockClientId();
            let index = -1;
            if (selected) {
                const chain = [selected, ...be.getBlockParents(selected)];
                index = list.findIndex(s => chain.includes(s.clientId));
            }
            const formId = be.getBlockRootClientId(clientId);
            const hasConfirmation = be.getBlocks(formId).some(b => b.name === 'craftforms/confirmation');
            return { steps: list, selectedIndex: index, hasConfirmation };
        }, [clientId]);
        // The map ends where the visitor ends: the Confirmation message when the form has one.
        const endLabel = hasConfirmation ? __('Confirmation', 'craftforms') : __('Submit', 'craftforms');
        const stepCount = steps.length;
        const { insertBlock, selectBlock } = useDispatch('core/block-editor');
        const fields = useFormFieldsInDocument();
        const fieldsKey = fields.map(f => `${f.name}:${f.label}`).join('|');
        const graph = useMemo(() => buildStepGraph(steps, fields), [steps, fieldsKey]);
        const [showStrip, setShowStrip] = useState(readStripPref);
        const [mapOpen, setMapOpen] = useState(false);

        const toggleStrip = () => {
            const next = !showStrip;
            setShowStrip(next);
            try {
                window.localStorage.setItem(STRIP_KEY, next ? 'on' : 'off');
            } catch (e) {
                // Private mode: the choice just isn't remembered.
            }
        };

        const addStep = () => {
            insertBlock(
                createBlock('craftforms/step', {
                    /* translators: %d: step number */
                    title: sprintf(__('Step %d', 'craftforms'), stepCount + 1),
                }),
                stepCount,
                clientId
            );
        };

        const blockProps = useBlockProps({ className: 'cf-steps-editor' + (showStrip && stepCount ? ' has-strip' : '') });
        const { children, ...innerBlocksProps } = useInnerBlocksProps(
            { className: 'cf-steps cf-steps--editor' },
            {
                allowedBlocks: ['craftforms/step'],
                template: [
                    ['craftforms/step', { title: __('Step 1', 'craftforms') }],
                    ['craftforms/step', { title: __('Step 2', 'craftforms') }],
                ],
                renderAppender: false,
            }
        );

        return (
            <>
                <BlockControls>
                    <ToolbarGroup>
                        <ToolbarButton onClick={() => setStepsCollapsed(clientId, true)}>
                            {__('Collapse all', 'craftforms')}
                        </ToolbarButton>
                        <ToolbarButton onClick={() => setStepsCollapsed(clientId, false)}>
                            {__('Expand all', 'craftforms')}
                        </ToolbarButton>
                    </ToolbarGroup>
                    <ToolbarGroup>
                        <ToolbarButton onClick={() => setMapOpen(true)}>
                            {__('Step map', 'craftforms')}
                        </ToolbarButton>
                        <ToolbarButton isPressed={showStrip} onClick={toggleStrip}>
                            {__('Map strip', 'craftforms')}
                        </ToolbarButton>
                    </ToolbarGroup>
                    <ToolbarGroup>
                        <ToolbarButton icon={plus} onClick={addStep}>
                            {__('Add step', 'craftforms')}
                        </ToolbarButton>
                    </ToolbarGroup>
                </BlockControls>
                <InspectorControls>
                    <PanelBody title={__('Steps', 'craftforms')}>
                        {isPro ? (
<>
                            <SelectControl
                                __next40pxDefaultSize
                                __nextHasNoMarginBottom
                                label={__('Layout', 'craftforms')}
                                value={layout}
                                options={[
                                    { label: __('Classic', 'craftforms'), value: 'classic' },
                                    { label: __('Conversational (one question per screen)', 'craftforms'), value: 'conversational' },
                                ]}
                                onChange={value => setAttributes({ layout: value })}
                                help={conversational
                                    ? __('One step per screen, large and centred. Clicking a choice moves on; with the keyboard, letter keys pick a choice and Ctrl/⌘ + Enter moves on (the same in every field). Best for lead forms, quizzes and surveys; a configurator with a live price is usually clearer as Classic.', 'craftforms')
                                    : __('Steps show one after another inside the page.', 'craftforms')}
                            />
                            {conversational && <FullScreenLinkRow />}
                            </>
                        ) : showLockedFeatures() && (
                            <LockedFeature
                                value={__('Conversational layout: one question per screen, with keyboard shortcuts to answer and continue.', 'craftforms')}
                                existing={conversational ? {
                                    text: __('This form uses the conversational layout. It shows as classic steps on the Free version.', 'craftforms'),
                                } : null}
                            />
                        )}
                        {conversational && isPro ? (
                            <p className="cf-steps__note">
                                {__('Each step is checked before moving on (always on in the conversational layout).', 'craftforms')}
                            </p>
                        ) : (
                            <ToggleControl
                                __nextHasNoMarginBottom
                                label={__('Require a valid step to continue', 'craftforms')}
                                help={requireValid
                                    ? __('Next checks the fields of the current step. Visitors can’t move on, or submit, while a step has errors.', 'craftforms')
                                    : __('Visitors move freely between steps. Fields are checked when the form is submitted.', 'craftforms')}
                                checked={requireValid}
                                onChange={value => setAttributes({ requireValid: value })}
                            />
                        )}
                        {!(conversational && isPro) && (
                            <ToggleControl
                                __nextHasNoMarginBottom
                                label={__('Move on after a single choice', 'craftforms')}
                                help={__('When a step’s only question is a single choice, clicking an answer goes to the next step. An answer chosen with the keyboard waits for Next.', 'craftforms')}
                                checked={!!autoAdvance}
                                onChange={value => setAttributes({ autoAdvance: value })}
                            />
                        )}
                        <ToggleControl
                            __nextHasNoMarginBottom
                            label={__('Show step titles', 'craftforms')}
                            checked={showTitles}
                            onChange={value => setAttributes({ showTitles: value })}
                        />
                        <ToggleControl
                            __nextHasNoMarginBottom
                            label={__('Scroll to the top of the form on step change', 'craftforms')}
                            checked={scrollToTop}
                            onChange={value => setAttributes({ scrollToTop: value })}
                        />
                        <TextControl
                            __next40pxDefaultSize
                            __nextHasNoMarginBottom
                            label={__('Next button text', 'craftforms')}
                            placeholder={conversational && isPro ? __('OK', 'craftforms') : __('Next', 'craftforms')}
                            value={nextLabel}
                            onChange={value => setAttributes({ nextLabel: value })}
                        />
                        <TextControl
                            __next40pxDefaultSize
                            __nextHasNoMarginBottom
                            label={__('Back button text', 'craftforms')}
                            placeholder={__('Back', 'craftforms')}
                            value={backLabel}
                            onChange={value => setAttributes({ backLabel: value })}
                            help={__('Each step can override these texts.', 'craftforms')}
                        />
                    </PanelBody>
                </InspectorControls>
                <div {...blockProps}>
                    {showStrip && stepCount > 0 && (
                        <StepMapStrip
                            graph={graph}
                            selectedIndex={selectedIndex}
                            onSelect={i => selectBlock(steps[i].clientId)}
                            onOpenMap={() => setMapOpen(true)}
                            endLabel={endLabel}
                        />
                    )}
                    <div {...innerBlocksProps}>
                        {children}
                        <Button
                            className="cf-steps__add"
                            variant="secondary"
                            icon={plus}
                            onClick={addStep}
                        >
                            {__('Add step', 'craftforms')}
                        </Button>
                    </div>
                </div>
                {mapOpen && (
                    <StepMapModal
                        steps={steps}
                        fields={fields}
                        endLabel={endLabel}
                        onClose={() => setMapOpen(false)}
                        onSelectStep={(i) => {
                            setMapOpen(false);
                            selectBlock(steps[i].clientId);
                        }}
                    />
                )}
            </>
        );
    },
    save() {
        return <InnerBlocks.Content />;
    },
});
