/**
 * "Help popup" inspector panel: content for the "?" button rendered next to a
 * field label (label-block.php). The value lives on the craftforms/label block
 * only; the panel shows on the Label block and on any field wrapper whose child
 * is a Label, and both edit that one attribute, so there is nothing to sync.
 */
import { addFilter } from '@wordpress/hooks';
import { createHigherOrderComponent } from '@wordpress/compose';
import { InspectorControls } from '@wordpress/block-editor';
import { PanelBody, TextareaControl } from '@wordpress/components';
import { useSelect, useDispatch } from '@wordpress/data';
import { __ } from '@wordpress/i18n';

const HelpPopupPanel = ({ value, onChange }) => (
    <InspectorControls>
        <PanelBody title={__('Help popup', 'craftforms')} initialOpen={!!value}>
            <TextareaControl
                label={__('Content', 'craftforms')}
                value={value || ''}
                onChange={onChange}
                rows={5}
                help={__('Shows a ? next to the label that opens this text in a popup. Basic HTML is allowed: links, bold, lists, images. Leave empty for no ? button.', 'craftforms')}
            />
        </PanelBody>
    </InspectorControls>
);

const FieldHelpPopupPanel = ({ clientId }) => {
    const label = useSelect(
        (select) => select('core/block-editor').getBlocks(clientId).find(b => b.name === 'craftforms/label'),
        [clientId]
    );
    const { updateBlockAttributes } = useDispatch('core/block-editor');

    if (!label) {
        return null;
    }

    return (
        <HelpPopupPanel
            value={label.attributes.help}
            onChange={(help) => updateBlockAttributes(label.clientId, { help })}
        />
    );
};

const withHelpPopupPanel = createHigherOrderComponent((BlockEdit) => (props) => {
    const { name, isSelected, attributes, setAttributes, clientId } = props;
    let panel = null;

    if (isSelected && name === 'craftforms/label') {
        panel = <HelpPopupPanel value={attributes.help} onChange={(help) => setAttributes({ help })} />;
    } else if (isSelected && name.startsWith('craftforms/') && name.endsWith('-field')) {
        panel = <FieldHelpPopupPanel clientId={clientId} />;
    }

    return (
        <>
            <BlockEdit {...props} />
            {panel}
        </>
    );
}, 'withHelpPopupPanel');

addFilter('editor.BlockEdit', 'craftforms/help-popup-panel', withHelpPopupPanel);
