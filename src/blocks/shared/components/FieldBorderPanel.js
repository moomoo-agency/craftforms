import { PanelBody, SelectControl, __experimentalNumberControl as NumberControl } from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import ColorField from './ColorField';

/**
 * "Field Container Border" for choice fields (radio, checkboxes). A look
 * setting, so the block renders it on its Styles tab.
 */
const FieldBorderPanel = ({ attributes, setAttributes }) => (
    <>
            <PanelBody title={__('Field Container Border', 'craftforms')} initialOpen={false}>
                <p style={{ fontSize: '12px', color: 'var(--cf-text-subtle, #646970)', marginTop: 0 }}>
                    {__('Adds a border around the whole field (label + choices).', 'craftforms')}
                </p>
                <div style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
                    <NumberControl
                        label={__('Width (px)', 'craftforms')}
                        value={attributes.fieldBorderWidth > 0 ? attributes.fieldBorderWidth : ''}
                        placeholder="0"
                        onChange={(v) => setAttributes({ fieldBorderWidth: parseInt(v, 10) || 0 })}
                        min={0}
                        max={20}
                    />
                    <NumberControl
                        label={__('Radius (px)', 'craftforms')}
                        value={attributes.fieldBorderRadius > 0 ? attributes.fieldBorderRadius : ''}
                        placeholder="0"
                        onChange={(v) => setAttributes({ fieldBorderRadius: parseInt(v, 10) || 0 })}
                        min={0}
                        max={100}
                    />
                </div>
                <SelectControl
                    label={__('Style', 'craftforms')}
                    value={attributes.fieldBorderStyle || 'solid'}
                    options={[
                        { label: __('Solid',  'craftforms'), value: 'solid'  },
                        { label: __('Dashed', 'craftforms'), value: 'dashed' },
                        { label: __('Dotted', 'craftforms'), value: 'dotted' },
                    ]}
                    onChange={(v) => setAttributes({ fieldBorderStyle: v })}
                />
                <ColorField
                    label={__('Color', 'craftforms')}
                    value={attributes.fieldBorderColor}
                    onChange={(v) => setAttributes({ fieldBorderColor: v })}
                />
            </PanelBody>
    </>
);

export default FieldBorderPanel;
