/**
 * Block-level "Show if": a condition on a whole block (heading, paragraph,
 * image, table, group…) in the places that resolve {{#if}} sections — inside
 * a form's InfoBlock or Confirmation, and in email and PDF templates.
 *
 * Stored as the `cfShowIf` attribute { conditions, conditionLogic, expr }.
 * The block is wrapped in {{#if expr}} … {{/if}}:
 *  - InfoBlock / Confirmation: on the server when the block renders
 *    (includes/class-block-show-if.php, only inside those blocks);
 *  - email / PDF: by the template compiler, from the canvas' data-cf-show-if
 *    attribute (EmailCompiler::wrapShowIf()).
 */
import { addFilter } from '@wordpress/hooks';
import { createHigherOrderComponent } from '@wordpress/compose';
import { InspectorControls } from '@wordpress/block-editor';
import { PanelBody, Button } from '@wordpress/components';
import { useSelect } from '@wordpress/data';
import { useState } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';

import { ShowIfConditionModal, isConditionalContext, useConditionSources } from './show-if-format';
import { conditionsText } from '../steps/utils';

// The blocks that hold the template: a condition on them would hide everything.
const CONTAINERS = ['craftforms/infoblock', 'craftforms/confirmation', 'craftforms/form'];

addFilter('blocks.registerBlockType', 'craftforms/show-if-attribute', (settings, name) => {
    if (CONTAINERS.includes(name) || settings.attributes?.cfShowIf) {
        return settings;
    }
    return {
        ...settings,
        attributes: { ...settings.attributes, cfShowIf: { type: 'object' } },
    };
});

function ShowIfPanel({ attributes, setAttributes }) {
    const [open, setOpen] = useState(false);
    const { fields } = useConditionSources();
    const rule = attributes.cfShowIf;

    return (
        <InspectorControls>
            <PanelBody title={__('Show if', 'craftforms')} initialOpen={!!rule}>
                <p className="cf-show-if__intro">
                    {rule
                        ? sprintf(
                            /* translators: %s: conditions, e.g. Service is “Repair” */
                            __('Shown only when %s.', 'craftforms'),
                            conditionsText(rule, fields)
                        )
                        : __('Show this block only for some answers, e.g. only when Service is “Repair”.', 'craftforms')}
                </p>
                <div className="cf-show-if__actions">
                    <Button variant="secondary" size="compact" onClick={() => setOpen(true)}>
                        {rule ? __('Edit condition', 'craftforms') : __('Add condition', 'craftforms')}
                    </Button>
                    {rule && (
                        <Button variant="link" isDestructive onClick={() => setAttributes({ cfShowIf: undefined })}>
                            {__('Always show', 'craftforms')}
                        </Button>
                    )}
                </div>
            </PanelBody>
            {open && (
                <ShowIfConditionModal
                    title={__('Show this block only if…', 'craftforms')}
                    rule={rule ? { conditions: rule.conditions, conditionLogic: rule.conditionLogic } : null}
                    saveLabel={__('Save condition', 'craftforms')}
                    onSave={(value) => {
                        setAttributes({ cfShowIf: value });
                        setOpen(false);
                    }}
                    onClose={() => setOpen(false)}
                    onRemove={rule ? () => { setAttributes({ cfShowIf: undefined }); setOpen(false); } : undefined}
                    removeLabel={__('Always show', 'craftforms')}
                />
            )}
        </InspectorControls>
    );
}

const withShowIfPanel = createHigherOrderComponent((BlockEdit) => (props) => {
    const offered = useSelect(
        () => !CONTAINERS.includes(props.name) && props.isSelected && isConditionalContext(),
        [props.isSelected, props.name]
    );
    return (
        <>
            <BlockEdit {...props} />
            {offered && <ShowIfPanel {...props} />}
        </>
    );
}, 'withShowIfPanel');

addFilter('editor.BlockEdit', 'craftforms/show-if-panel', withShowIfPanel);

// On the canvas: a dashed outline + "Shown if …" badge, and the expression the
// email/PDF compiler turns into {{#if}} markers.
const withShowIfMarker = createHigherOrderComponent((BlockListBlock) => (props) => {
    const rule = props.attributes?.cfShowIf;
    const { fields } = useConditionSources();
    if (!rule?.expr) {
        return <BlockListBlock {...props} />;
    }
    const label = sprintf(
        /* translators: %s: conditions */
        __('Shown if %s', 'craftforms'),
        conditionsText(rule, fields)
    );
    const wrapperProps = {
        ...(props.wrapperProps || {}),
        'data-cf-show-if': rule.expr,
        'data-cf-show-if-label': label,
    };
    return <BlockListBlock {...props} className={[props.className, 'has-cf-show-if'].filter(Boolean).join(' ')} wrapperProps={wrapperProps} />;
}, 'withShowIfMarker');

addFilter('editor.BlockListBlock', 'craftforms/show-if-marker', withShowIfMarker);
