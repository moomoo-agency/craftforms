import { registerBlockType } from '@wordpress/blocks';
import { InspectorControls, useBlockProps } from '@wordpress/block-editor';
import { PanelBody, SelectControl, ToggleControl, Notice } from '@wordpress/components';
import { __ } from '@wordpress/i18n';

import blockMetadata from './block.json';
import { translateBlockMetadata } from '../shared';

// Clipboard-with-checklist: reads as "every field on the form, gathered in one
// place." Every shape carries its own fill="none" — WP core's
// `.block-editor-block-icon svg { fill: currentColor }` rule only targets the
// <svg> root, but fill is inherited, so child shapes without an explicit
// fill of their own render as solid currentColor blobs instead of outlines.
const ICON = (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <rect x="5" y="4" width="14" height="17" rx="1.5" fill="none" />
        <rect x="9" y="2.25" width="6" height="3.25" rx="1" fill="none" />
        <path d="M7.75 10.75l1 1 1.75-2" fill="none" />
        <line x1="12.25" y1="10.5" x2="16.25" y2="10.5" fill="none" />
        <path d="M7.75 15.25l1 1 1.75-2" fill="none" />
        <line x1="12.25" y1="15" x2="16.25" y2="15" fill="none" />
    </svg>
);

const TOKEN_BY_FORMAT = {
    table: '{{all_fields.table}}',
    list: '{{all_fields.list}}',
    paragraphs: '{{all_fields.paragraphs}}',
};

registerBlockType(blockMetadata.name, {
    ...translateBlockMetadata(blockMetadata),
    icon: { src: ICON },

    edit: ({ attributes, setAttributes }) => {
        const { format, groupBySteps } = attributes;
        const token = TOKEN_BY_FORMAT[format || 'table'].replace('}}', groupBySteps ? '_by_step}}' : '}}');
        const blockProps = useBlockProps();

        return (
            <>
                <InspectorControls>
                    <PanelBody title={__('All Form Data', 'craftforms')} initialOpen={true}>
                        <p style={{ fontSize: '12px', color: 'var(--cf-text-subtle, #646970)', marginTop: 0 }}>
                            {__('Inserts every submitted field at once, instead of one {{field}} token per row. Fields left empty — including conditionally hidden ones — are skipped, so nothing renders as a blank row.', 'craftforms')}
                        </p>
                        <SelectControl
                            label={__('Display as', 'craftforms')}
                            value={format || 'table'}
                            options={[
                                { label: __('Table', 'craftforms'), value: 'table' },
                                { label: __('Bulleted list', 'craftforms'), value: 'list' },
                                { label: __('Paragraphs', 'craftforms'), value: 'paragraphs' },
                            ]}
                            onChange={(value) => setAttributes({ format: value })}
                            __nextHasNoMarginBottom
                        />
                        <ToggleControl
                            __nextHasNoMarginBottom
                            label={__('Group by step', 'craftforms')}
                            help={__('For multi-step forms: the answers under each step’s title. Steps the visitor skipped are left out. Forms without steps show the plain list.', 'craftforms')}
                            checked={!!groupBySteps}
                            onChange={(value) => setAttributes({ groupBySteps: value })}
                        />
                        <Notice status="info" isDismissible={false} style={{ marginTop: '12px' }}>
                            {__('For Email and PDF templates only — the token below is what actually gets sent/generated. It won\'t resolve inside a regular form.', 'craftforms')}
                        </Notice>
                    </PanelBody>
                </InspectorControls>

                {/*
                    IMPORTANT: this canvas element must contain NOTHING but the
                    literal token text. The email/PDF template compiler snapshots
                    this exact DOM at save time (it does not use save()/PHP render),
                    so any extra wrapper markup here (e.g. a real <table>) would be
                    baked verbatim into the sent email/generated PDF instead of the
                    server-resolved field data. A single plain element with only the
                    token as its text also sidesteps HTML parsers foster-parenting a
                    bare text node out of a <tbody>/<ul> before the compiler runs.
                */}
                <p {...blockProps}>{token}</p>
            </>
        );
    },

    save: () => null, // dynamic — see PHP class docblock for why it barely matters here
});
