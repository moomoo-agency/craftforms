import { registerBlockType, createBlock } from '@wordpress/blocks';
import { useBlockProps, useInnerBlocksProps, InnerBlocks, InspectorControls, PlainText } from '@wordpress/block-editor';
import { PanelBody, TextControl, Button } from '@wordpress/components';
import { useSelect, useDispatch } from '@wordpress/data';
import { useState, useEffect, useMemo } from '@wordpress/element';
import { plus, chevronUp, chevronDown } from '@wordpress/icons';
import { __, _n, sprintf } from '@wordpress/i18n';

import blockMetadata from './block.json';
import { translateBlockMetadata, useFormFieldsInDocument } from '../shared';
import { STEPS_ICON, COLLAPSE_EVENT, newStepId, countFields, stepTitle, stepTargets, reachableSteps, conditionsText } from '../steps/utils';
import { StepLogicPanel } from '../shared/pro-slots';

registerBlockType(blockMetadata.name, {
    ...translateBlockMetadata(blockMetadata),
    icon: { src: STEPS_ICON },
    edit({ attributes, setAttributes, clientId, context }) {
        const { stepId, title, progressLabel, nextLabel, backLabel, rules = [], defaultGoTo = '' } = attributes;

        const { parentId, index, count, siblings, fieldCount, idClash, hasSelectedInner } = useSelect((select) => {
            const be = select('core/block-editor');
            const parent = be.getBlockRootClientId(clientId);
            const order = be.getBlockOrder(parent);
            const ownIndex = order.indexOf(clientId);
            return {
                parentId: parent,
                index: ownIndex,
                count: order.length,
                siblings: be.getBlocks(parent),
                fieldCount: countFields(be.getBlocks(clientId)),
                // A duplicated step copies its id; the later copy takes a new one.
                idClash: !!stepId && order.slice(0, ownIndex).some(id => be.getBlockAttributes(id)?.stepId === stepId),
                hasSelectedInner: be.hasSelectedInnerBlock(clientId, true),
            };
        }, [clientId, stepId]);

        useEffect(() => {
            if (!stepId || idClash) {
                setAttributes({ stepId: newStepId() });
            }
        }, [stepId, idClash]);

        const [collapsed, setCollapsed] = useState(false);
        useEffect(() => {
            const onCollapse = (e) => {
                if (e.detail?.stepsClientId === parentId) setCollapsed(!!e.detail.collapsed);
            };
            window.addEventListener(COLLAPSE_EVENT, onCollapse);
            return () => window.removeEventListener(COLLAPSE_EVENT, onCollapse);
        }, [parentId]);
        // Selecting a block inside (e.g. from List View) opens its step.
        useEffect(() => {
            if (hasSelectedInner && collapsed) setCollapsed(false);
        }, [hasSelectedInner]);

        const { insertBlock } = useDispatch('core/block-editor');
        const addStepAfter = () => {
            insertBlock(
                createBlock('craftforms/step', {
                    /* translators: %d: step number */
                    title: sprintf(__('Step %d', 'craftforms'), index + 2),
                }),
                index + 1,
                parentId
            );
        };

        const isFirst = index === 0;
        const isLast = index === count - 1;
        const showTitles = context['craftforms/stepsShowTitles'] !== false;
        const conversational = context['craftforms/stepsLayout'] === 'conversational' && !!window.craftformsBlocksData?.features;
        const defaultNext = conversational ? __('OK', 'craftforms') : __('Next', 'craftforms');
        const nextText = nextLabel || context['craftforms/stepsNextLabel'] || defaultNext;
        const backText = backLabel || context['craftforms/stepsBackLabel'] || __('Back', 'craftforms');
        const isInherit = (context['craftforms/formClassName'] || '').includes('is-style-inherit');
        const btnClass = 'wp-block-craftforms-submit-button' + (isInherit ? ' wp-element-button' : '');

        const fields = useFormFieldsInDocument();
        const proLogic = !!window.craftformsBlocksData?.features;
        const hasLogic = rules.length > 0 || defaultGoTo !== '';
        const reachable = useMemo(() => (proLogic ? reachableSteps(siblings) : null), [siblings, proLogic]);
        const isUnreachable = reachable && index > 0 && !reachable.has(index);

        const targetText = (target) => (target === 'submit'
            ? __('Submit', 'craftforms')
            : `${target + 1}. ${stepTitle(siblings[target], target)}`);
        const targets = stepTargets(siblings, index);
        const ruleTargetText = (rule) => {
            if (rule.goTo === 'submit') return targetText('submit');
            const i = siblings.findIndex(s => s.attributes.stepId === rule.goTo);
            return i === -1 ? __('(deleted step)', 'craftforms') : targetText(i);
        };
        const otherwise = targets[targets.length - 1];

        let leadsTo;
        if (hasLogic && proLogic) {
            leadsTo = rules.length
                /* translators: %d: number of jump rules */
                ? sprintf(_n('%d rule', '%d rules', rules.length, 'craftforms'), rules.length)
                : sprintf(__('Then → %s', 'craftforms'), targetText(otherwise));
        } else if (isLast) {
            leadsTo = __('Ends with Submit', 'craftforms');
        } else {
            /* translators: %s: title of the next step */
            leadsTo = sprintf(__('Then → %s', 'craftforms'), targetText(index + 1));
        }

        const blockProps = useBlockProps({
            className: 'cf-step cf-step--editor cf-struct' + (collapsed ? ' is-collapsed' : '') + (isUnreachable ? ' is-unreachable' : ''),
        });
        const innerBlocksProps = useInnerBlocksProps(
            { className: 'cf-step__body' },
            {
                templateLock: false,
                renderAppender: fieldCount === 0 ? InnerBlocks.ButtonBlockAppender : undefined,
            }
        );

        return (
            <>
                <InspectorControls>
                    <PanelBody title={__('Step', 'craftforms')}>
                        <TextControl
                            __next40pxDefaultSize
                            __nextHasNoMarginBottom
                            label={__('Title', 'craftforms')}
                            value={title}
                            onChange={value => setAttributes({ title: value })}
                            help={showTitles ? '' : __('Step titles are hidden on the form (Steps settings). The title still names the step in the progress bar.', 'craftforms')}
                        />
                        <TextControl
                            __next40pxDefaultSize
                            __nextHasNoMarginBottom
                            label={__('Progress label', 'craftforms')}
                            placeholder={title}
                            value={progressLabel}
                            onChange={value => setAttributes({ progressLabel: value })}
                            help={__('Short name shown in the progress bar. Leave empty to use the title.', 'craftforms')}
                        />
                        <TextControl
                            __next40pxDefaultSize
                            __nextHasNoMarginBottom
                            label={__('Next button text', 'craftforms')}
                            placeholder={context['craftforms/stepsNextLabel'] || defaultNext}
                            value={nextLabel}
                            onChange={value => setAttributes({ nextLabel: value })}
                        />
                        <TextControl
                            __next40pxDefaultSize
                            __nextHasNoMarginBottom
                            label={__('Back button text', 'craftforms')}
                            placeholder={context['craftforms/stepsBackLabel'] || __('Back', 'craftforms')}
                            value={backLabel}
                            onChange={value => setAttributes({ backLabel: value })}
                        />
                    </PanelBody>
                    <StepLogicPanel
                        attributes={attributes}
                        setAttributes={setAttributes}
                        steps={siblings}
                        index={index}
                    />
                </InspectorControls>
                <section {...blockProps}>
                    {/* Editor-only chrome: an opaque tab above the step, never the form's colours. */}
                    <div className="cf-struct__chrome">
                        <header className="cf-struct__tab cf-step__head">
                            <span className="cf-struct__label">{sprintf(__('Step %d', 'craftforms'), index + 1)}</span>
                            {!showTitles && (
                                <PlainText
                                    className="cf-step__title-input"
                                    value={title}
                                    onChange={value => setAttributes({ title: value.replace(/\n/g, ' ') })}
                                    placeholder={sprintf(__('Step %d title', 'craftforms'), index + 1)}
                                    aria-label={__('Step title', 'craftforms')}
                                />
                            )}
                            <span className="cf-struct__meta cf-step__meta">
                                {sprintf(
                                    /* translators: %d: number of fields in the step */
                                    _n('%d field', '%d fields', fieldCount, 'craftforms'),
                                    fieldCount
                                )}
                                <span className="cf-step__leads">{leadsTo}</span>
                                {isUnreachable && (
                                    <span className="cf-step__warning">{__('No step leads here', 'craftforms')}</span>
                                )}
                            </span>
                            <Button
                                size="small"
                                icon={plus}
                                label={__('Add step after', 'craftforms')}
                                onClick={addStepAfter}
                            />
                            <Button
                                size="small"
                                icon={collapsed ? chevronDown : chevronUp}
                                label={collapsed ? __('Expand step', 'craftforms') : __('Collapse step', 'craftforms')}
                                aria-expanded={!collapsed}
                                onClick={() => setCollapsed(!collapsed)}
                            />
                        </header>
                    </div>
                    {/* Jump rules: editor chrome attached under the tab, inside the frame. */}
                    {hasLogic && proLogic && (
                        <ul className="cf-step__logic">
                            {rules.map((rule, i) => (
                                <li key={rule.id || i}>
                                    {sprintf(
                                        /* translators: 1: conditions, 2: target step */
                                        __('If %1$s → %2$s', 'craftforms'),
                                        conditionsText(rule, fields),
                                        ruleTargetText(rule)
                                    )}
                                </li>
                            ))}
                            {rules.length > 0 && (
                                /* translators: %s: target step */
                                <li>{sprintf(__('Otherwise → %s', 'craftforms'), targetText(otherwise))}</li>
                            )}
                        </ul>
                    )}
                    {/* The title as visitors see it, in the form's own type. */}
                    {showTitles && (
                        <PlainText
                            className="cf-step__title cf-step__title-input cf-step__title-input--body"
                            value={title}
                            onChange={value => setAttributes({ title: value.replace(/\n/g, ' ') })}
                            placeholder={sprintf(__('Step %d title', 'craftforms'), index + 1)}
                            aria-label={__('Step title', 'craftforms')}
                        />
                    )}
                    <div {...innerBlocksProps} />
                    <div className="cf-step__nav" aria-hidden="true">
                        {!isFirst && (
                            <span className={btnClass + ' is-style-outline cf-step__back'}>{backText}</span>
                        )}
                        {(proLogic && hasLogic ? targets.some(t => t !== 'submit') : !isLast) && (
                            <span className={btnClass + ' is-style-fill cf-step__next'}>{nextText}</span>
                        )}
                    </div>
                </section>
            </>
        );
    },
    save() {
        return <InnerBlocks.Content />;
    },
});
