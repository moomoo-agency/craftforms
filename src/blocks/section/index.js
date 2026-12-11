import { registerBlockType } from '@wordpress/blocks';
import { useBlockProps, useInnerBlocksProps, InnerBlocks, InspectorControls, RichText } from '@wordpress/block-editor';
import { PanelBody, TextControl } from '@wordpress/components';
import { useSelect } from '@wordpress/data';
import { useEffect } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';

import blockMetadata from './block.json';
import { sectionNameFor } from './naming';
import { translateBlockMetadata } from '../shared';
import sanitizeFieldName from '../../helpers/sanitizeFieldName';

/**
 * Section: a <fieldset> around any blocks, with an optional heading (<legend>).
 * Its name ("section_1"…) is how Field Conditions show or hide the whole section;
 * the fields inside a hidden section aren't sent and aren't required.
 * Rendered by PHP (Section_Block).
 */
const ICON = <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M3.5 7.5v12a1 1 0 0 0 1 1h15a1 1 0 0 0 1-1v-12" /><path d="M3.5 7.5h3M13.5 7.5h7" /><path d="M7.5 7.5h5" strokeWidth="2.4" /><path d="M7 12h10M7 16h7" /></svg>;

/**
 * Every section of the form in document order, as { clientId, name }: the earlier of
 * two sections with the same name keeps it, the later one (a copy) takes a new one.
 */
const sectionsInOrder = (blocks, out = []) => {
    blocks.forEach((block) => {
        if (block.name === 'craftforms/section') {
            out.push({ clientId: block.clientId, name: block.attributes.name || '' });
        }
        sectionsInOrder(block.innerBlocks || [], out);
    });
    return out;
};


registerBlockType(blockMetadata.name, {
    ...translateBlockMetadata(blockMetadata),
    icon: { src: ICON },
    edit({ attributes, setAttributes, clientId }) {
        const { name, legend } = attributes;
        // Names of the sections before this one, and of all the others.
        const { earlier, taken } = useSelect((select) => {
            const all = sectionsInOrder(select('core/block-editor').getBlocks());
            const own = all.findIndex((sec) => sec.clientId === clientId);
            return {
                earlier: all.slice(0, Math.max(own, 0)).map((sec) => sec.name).join('|'),
                taken: all.filter((sec) => sec.clientId !== clientId).map((sec) => sec.name).join('|'),
            };
        }, [clientId]);

        // A new section, or a copy of an earlier one (same name), takes the next free name.
        // The earlier section keeps its name, so the rules that target it keep working.
        useEffect(() => {
            const wanted = sectionNameFor(name, earlier.split('|'), taken.split('|'));
            if (wanted !== name) {
                setAttributes({ name: wanted });
            }
        }, [name, earlier, taken]); // eslint-disable-line react-hooks/exhaustive-deps

        const blockProps = useBlockProps({ className: 'cf-section' });
        const innerBlocksProps = useInnerBlocksProps(
            { className: 'cf-section__body' },
            { renderAppender: InnerBlocks.ButtonBlockAppender, templateLock: false }
        );

        return (
            <>
                <InspectorControls>
                    <PanelBody title={__('Section', 'craftforms')} initialOpen>
                        <TextControl
                            label={__('Heading', 'craftforms')}
                            value={legend || ''}
                            onChange={(value) => setAttributes({ legend: value })}
                            help={__('Shown above the section’s fields. Leave empty for none.', 'craftforms')}
                            __nextHasNoMarginBottom
                        />
                        <TextControl
                            label={__('Section name', 'craftforms')}
                            value={name || ''}
                            onChange={(value) => setAttributes({ name: sanitizeFieldName(value, { typing: true }) })}
                            help={__('How Field Conditions find this section: choose it under Target Fields to show or hide all its fields at once.', 'craftforms')}
                            __nextHasNoMarginBottom
                        />
                    </PanelBody>
                </InspectorControls>
                <fieldset {...blockProps}>
                    <RichText
                        tagName="legend"
                        className="cf-section__legend"
                        value={legend}
                        onChange={(value) => setAttributes({ legend: value })}
                        /* translators: %s: section name, e.g. section_1 */
                        placeholder={sprintf(__('Section heading (optional) · %s', 'craftforms'), name || '')}
                        allowedFormats={[]}
                        withoutInteractiveFormatting
                    />
                    <div {...innerBlocksProps} />
                </fieldset>
            </>
        );
    },
    save() {
        return <InnerBlocks.Content />;
    },
});
