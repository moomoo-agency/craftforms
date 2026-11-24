import { useState } from '@wordpress/element';
import { Button, ColorPicker } from '@wordpress/components';
import { __ } from '@wordpress/i18n';

const ColorField = ({ label, value, onChange }) => {
    const [open, setOpen] = useState(false);
    return (
        <div style={{ marginBottom: '8px' }}>
            <div
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}
                onClick={() => setOpen(o => !o)}
            >
                <span style={{ fontSize: '12px', fontWeight: 500, textTransform: 'uppercase', color: 'var(--cf-text, #1e1e1e)' }}>{label}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {value && (
                        <span style={{ display: 'inline-block', width: '16px', height: '16px', borderRadius: '2px', background: value, border: '1px solid rgba(0,0,0,0.15)' }} />
                    )}
                    <Button isSmall variant="tertiary" onClick={e => { e.stopPropagation(); if (value) onChange(''); else setOpen(true); }}>
                        {value ? __('Clear', 'craftforms') : __('Set', 'craftforms')}
                    </Button>
                </div>
            </div>
            {open && (
                <ColorPicker color={value || '#000000'} onChange={onChange} enableAlpha={false} />
            )}
        </div>
    );
};

export default ColorField;
