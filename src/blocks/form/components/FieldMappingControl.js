import { Button, SelectControl, TextControl } from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import { useEffect } from '@wordpress/element';

const SRC_ACTIVE = {
    background: 'var(--cf-text, #1e1e1e)', color: 'var(--cf-on-accent, #fff)', border: '1px solid var(--cf-text, #1e1e1e)',
    borderRadius: '3px', padding: '2px 8px', fontSize: '12px', cursor: 'pointer', fontWeight: 600,
};
const SRC_INACTIVE = {
    background: 'var(--cf-surface, #fff)', color: 'var(--cf-text-subtle, #646970)', border: '1px solid var(--cf-border, #dcdcde)',
    borderRadius: '3px', padding: '2px 8px', fontSize: '12px', cursor: 'pointer',
};

/**
 * FieldMappingControl
 *
 * Maps form fields (or static values) to WP user fields.
 *
 * Props:
 *   requiredMappings - [{ wpField, label }] rows that are always shown, pinned at top, non-removable
 *
 * Row data shape:
 *   { formField, wpField, metaKey, staticValue, useStatic }
 */
const FieldMappingControl = ({
    label,
    help,
    value = [],
    formFields = [],
    wpUserFields = [],
    requiredMappings = [],
    metaMode = false,
    targetLabel = null,
    onChange,
}) => {
    // Ensure required rows are present in value on first render
    useEffect(() => {
        if (!requiredMappings.length) return;
        const missing = requiredMappings.filter(
            req => !value.some(m => m.wpField === req.wpField)
        );
        if (!missing.length) return;
        const newRows = missing.map(req => ({
            formField: '', wpField: req.wpField, metaKey: '', staticValue: '', useStatic: false,
        }));
        const optionals = value.filter(m => !requiredMappings.some(r => r.wpField === m.wpField));
        const required = requiredMappings
            .map(req => value.find(m => m.wpField === req.wpField) || newRows.find(r => r.wpField === req.wpField));
        onChange([...required, ...optionals]);
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const isRequired = (row) => requiredMappings.some(r => r.wpField === row.wpField);
    const reqLabel   = (row) => requiredMappings.find(r => r.wpField === row.wpField)?.label || row.wpField;

    const updateRow = (index, patch) => onChange(value.map((r, i) => i === index ? { ...r, ...patch } : r));
    const removeRow = (index) => onChange(value.filter((_, i) => i !== index));
    const addRow    = () => onChange([
        ...value,
        { formField: '', wpField: '', metaKey: '', staticValue: '', useStatic: false },
    ]);

    const formFieldOptions = [
        { label: __('— Select form field —', 'craftforms'), value: '' },
        ...formFields.map(f => ({ label: f.label || f.name, value: f.name })),
    ];

    const wpFieldOptions = [
        { label: __('— Select WP user field —', 'craftforms'), value: '' },
        ...wpUserFields.map(f => ({ label: f.label, value: f.value })),
    ];

    // Display order: required rows first (in requiredMappings order), then optional
    const sortedRows = [
        ...requiredMappings
            .map(req => { const idx = value.findIndex(m => m.wpField === req.wpField); return idx >= 0 ? idx : null; })
            .filter(i => i !== null),
        ...value
            .map((_, i) => i)
            .filter(i => !requiredMappings.some(r => r.wpField === value[i].wpField)),
    ];

    return (
        <div style={{ marginBottom: '16px' }}>
            {label && (
                <label style={{ display: 'block', fontWeight: 600, marginBottom: '8px' }}>
                    {label}
                </label>
            )}

            {sortedRows.map(actualIndex => {
                const row = value[actualIndex];
                const required = isRequired(row);
                const empty = required && (row.useStatic ? !row.staticValue?.trim() : !row.formField);

                return (
                    <div
                        key={`${row.wpField || actualIndex}`}
                        style={{
                            display: 'grid',
                            gridTemplateColumns: '1fr auto 1fr auto',
                            gap: '8px',
                            alignItems: 'flex-end',
                            padding: '12px 12px',
                            marginBottom: '8px',
                            backgroundColor: empty ? '#fff8f0' : '#f9f9f9',
                            borderRadius: '4px',
                            border: `1px solid ${empty ? '#f0a500' : required ? '#d0d5dd' : '#e0e0e0'}`,
                        }}
                    >
                        {/* Source */}
                        <div>
                            <div style={{ display: 'flex', gap: '4px', marginBottom: '8px' }}>
                                <button type="button" style={!row.useStatic ? SRC_ACTIVE : SRC_INACTIVE}
                                    onClick={() => updateRow(actualIndex, { useStatic: false })}>
                                    {__('Form field', 'craftforms')}
                                </button>
                                <button type="button" style={row.useStatic ? SRC_ACTIVE : SRC_INACTIVE}
                                    onClick={() => updateRow(actualIndex, { useStatic: true })}>
                                    {__('Static value', 'craftforms')}
                                </button>
                            </div>
                            {row.useStatic ? (
                                <TextControl
                                    value={row.staticValue || ''}
                                    placeholder={__('Enter static value…', 'craftforms')}
                                    onChange={v => updateRow(actualIndex, { staticValue: v })}
                                    style={{ margin: 0 }}
                                />
                            ) : (
                                <SelectControl
                                    value={row.formField || ''}
                                    options={formFieldOptions}
                                    onChange={v => updateRow(actualIndex, { formField: v })}
                                    style={{ margin: 0 }}
                                />
                            )}
                        </div>

                        {/* Arrow */}
                        <div style={{ paddingBottom: '8px', color: 'var(--cf-text-subtle, #646970)', fontWeight: 700, fontSize: '16px' }}>
                            →
                        </div>

                        {/* Target WP field */}
                        <div>
                            {required ? (
                                <>
                                    <label style={{
                                        display: 'block', fontSize: '12px', fontWeight: 600,
                                        textTransform: 'uppercase', color: 'var(--cf-text-subtle, #646970)', marginBottom: '4px',
                                    }}>
                                        {targetLabel || __('WP User Field', 'craftforms')}
                                    </label>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', height: '30px' }}>
                                        <strong style={{ fontSize: '13px' }}>{reqLabel(row)}</strong>
                                        <span style={{
                                            fontSize: '12px', background: 'var(--cf-danger, #b32d2e)', color: 'var(--cf-on-accent, #fff)',
                                            borderRadius: '3px', padding: '1px 8px', fontWeight: 600,
                                        }}>
                                            {__('Required', 'craftforms')}
                                        </span>
                                    </div>
                                </>
                            ) : metaMode ? (
                                <TextControl
                                    label={targetLabel || __('Meta Key', 'craftforms')}
                                    value={row.metaKey || ''}
                                    placeholder="meta_key_name"
                                    onChange={v => updateRow(actualIndex, { metaKey: v })}
                                    style={{ margin: 0 }}
                                />
                            ) : (
                                <>
                                    <SelectControl
                                        label={targetLabel || __('WP User Field', 'craftforms')}
                                        value={row.wpField || ''}
                                        options={wpFieldOptions}
                                        onChange={v => updateRow(actualIndex, {
                                            wpField: v,
                                            ...(v !== '_custom_meta' ? { metaKey: '' } : {}),
                                        })}
                                        style={{ margin: 0 }}
                                    />
                                    {row.wpField === '_custom_meta' && (
                                        <TextControl
                                            label={__('Meta Key', 'craftforms')}
                                            value={row.metaKey || ''}
                                            placeholder="my_field"
                                            onChange={v => updateRow(actualIndex, { metaKey: v })}
                                            style={{ margin: 0, marginTop: '4px' }}
                                        />
                                    )}
                                </>
                            )}
                        </div>

                        {/* Remove */}
                        <div style={{ paddingBottom: '8px' }}>
                            {!required && (
                                <Button
                                    isDestructive
                                    variant="tertiary"
                                    onClick={() => removeRow(actualIndex)}
                                    aria-label={__('Remove mapping', 'craftforms')}
                                >×</Button>
                            )}
                        </div>
                    </div>
                );
            })}

            {value.length === 0 && requiredMappings.length === 0 && (
                <p style={{ color: 'var(--cf-text-subtle, #646970)', fontSize: '13px', marginBottom: '8px' }}>
                    {__('No mappings added yet. Click "+ Add Mapping" to begin.', 'craftforms')}
                </p>
            )}

            <Button variant="secondary" onClick={addRow} style={{ marginTop: '4px' }}>
                {__('+ Add Mapping', 'craftforms')}
            </Button>

            {help && (
                <p style={{ fontSize: '12px', color: 'var(--cf-text-subtle, #646970)', marginTop: '8px' }}>{help}</p>
            )}
        </div>
    );
};

export default FieldMappingControl;
