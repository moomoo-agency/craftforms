import { registerBlockType } from '@wordpress/blocks';
import {
    useBlockProps,
    InspectorControls,
    __experimentalColorGradientSettingsDropdown as ColorGradientSettingsDropdown,
    __experimentalUseMultipleOriginColorsAndGradients as useMultipleOriginColorsAndGradients,
} from '@wordpress/block-editor';
import { PanelBody, ToggleControl, TextControl, Notice } from '@wordpress/components';
import { useSelect } from '@wordpress/data';
import { __, sprintf } from '@wordpress/i18n';

import blockMetadata from './block.json';
import { translateBlockMetadata } from '../shared';
import { STEPS_ICON } from '../steps/utils';

/** Titles of the steps in the form that holds this block. */
function useFormSteps(clientId) {
    return useSelect((select) => {
        const be = select('core/block-editor');
        const formId = be.getBlockParentsByBlockName(clientId, 'craftforms/form', true)[0];
        if (!formId) return [];
        const find = (blocks) => {
            for (const b of blocks) {
                if (b.name === 'craftforms/steps') return b;
                const inner = find(b.innerBlocks || []);
                if (inner) return inner;
            }
            return null;
        };
        const steps = find(be.getBlocks(formId));
        return steps
            ? steps.innerBlocks.map((s, i) => s.attributes.progressLabel || s.attributes.title || sprintf(__('Step %d', 'craftforms'), i + 1))
            : [];
    }, [clientId]);
}

function styleOf(className = '') {
    const m = className.match(/is-style-(steps|bar|labels|text)/);
    return m ? m[1] : 'steps';
}

registerBlockType(blockMetadata.name, {
    ...translateBlockMetadata(blockMetadata),
    icon: { src: STEPS_ICON },
    edit({ attributes, setAttributes, clientId }) {
        const { showLabels, showCount, clickable, countText, accentColor } = attributes;
        const colorSettings = useMultipleOriginColorsAndGradients();
        const labels = useFormSteps(clientId);
        const style = styleOf(attributes.className);
        const blockProps = useBlockProps({
            className: 'cf-progress' + (/is-style-/.test(attributes.className || '') ? '' : ' is-style-steps'),
            style: accentColor ? { '--cf-progress-accent': accentColor } : undefined,
        });
        const total = labels.length || 3;
        const shown = labels.length ? labels : [1, 2, 3].map(n => sprintf(__('Step %d', 'craftforms'), n));
        const current = Math.min(1, total - 1); // preview the second step, so all three states show
        const count = (countText || __('Step {current} of {total}', 'craftforms'))
            .replace('{current}', current + 1)
            .replace('{total}', total);

        return (
            <>
                <InspectorControls>
                    <PanelBody title={__('Progress', 'craftforms')}>
                        {(style === 'steps' || style === 'bar') && (
                            <ToggleControl
                                __nextHasNoMarginBottom
                                label={__('Show step labels', 'craftforms')}
                                checked={showLabels}
                                onChange={value => setAttributes({ showLabels: value })}
                            />
                        )}
                        {style === 'bar' && (
                            <ToggleControl
                                __nextHasNoMarginBottom
                                label={__('Show step count', 'craftforms')}
                                checked={showCount}
                                onChange={value => setAttributes({ showCount: value })}
                            />
                        )}
                        {(style === 'steps' || style === 'labels') && (
                            <ToggleControl
                                __nextHasNoMarginBottom
                                label={__('Let visitors click a step to go to it', 'craftforms')}
                                help={__('Steps already visited. Moving forward still checks every step in between.', 'craftforms')}
                                checked={clickable}
                                onChange={value => setAttributes({ clickable: value })}
                            />
                        )}
                        {(style === 'bar' || style === 'text') && (
                            <TextControl
                                __next40pxDefaultSize
                                __nextHasNoMarginBottom
                                label={__('Count text', 'craftforms')}
                                placeholder={__('Step {current} of {total}', 'craftforms')}
                                value={countText}
                                onChange={value => setAttributes({ countText: value })}
                                help={__('{current}, {total} and {label} are replaced.', 'craftforms')}
                            />
                        )}
                    </PanelBody>
                </InspectorControls>
                {/* Styles → Color, next to Text and Background: the done/current part. */}
                <InspectorControls group="color">
                    <ColorGradientSettingsDropdown
                        __experimentalIsRenderedInSidebar
                        panelId={clientId}
                        settings={[{
                            label: __('Accent', 'craftforms'),
                            colorValue: accentColor || undefined,
                            onColorChange: value => setAttributes({ accentColor: value || '' }),
                            resetAllFilter: () => ({ accentColor: '' }),
                            clearable: true,
                            isShownByDefault: true,
                        }]}
                        {...colorSettings}
                    />
                </InspectorControls>
                <div {...blockProps}>
                    {!labels.length && (
                        <Notice status="warning" isDismissible={false}>
                            {__('Add a Steps block to this form — the progress follows its steps.', 'craftforms')}
                        </Notice>
                    )}
                    {(style === 'steps' || style === 'labels') && (
                        <ol className="cf-progress__list">
                            {shown.map((label, i) => (
                                <li
                                    key={i}
                                    className={'cf-progress__item ' + (i < current ? 'is-done' : i === current ? 'is-current' : 'is-upcoming')}
                                >
                                    <span className="cf-progress__step">
                                        {style === 'steps' && <span className="cf-progress__dot">{i + 1}</span>}
                                        {(style === 'labels' || showLabels) && <span className="cf-progress__label">{label}</span>}
                                    </span>
                                </li>
                            ))}
                        </ol>
                    )}
                    {style === 'bar' && (
                        <>
                            {(showCount || showLabels) && (
                                <div className="cf-progress__meta">
                                    {showCount && <span className="cf-progress__count">{count.replace('{label}', shown[current])}</span>}
                                    {showLabels && <span className="cf-progress__label">{shown[current]}</span>}
                                </div>
                            )}
                            <div className="cf-progress__bar">
                                <span className="cf-progress__fill" style={{ width: `${Math.round(((current + 1) / total) * 100)}%` }} />
                            </div>
                        </>
                    )}
                    {style === 'text' && (
                        <p className="cf-progress__count">{count.replace('{label}', shown[current])}</p>
                    )}
                </div>
            </>
        );
    },
    save() {
        return null; // rendered with PHP, filled in by the form's step runtime
    },
});
