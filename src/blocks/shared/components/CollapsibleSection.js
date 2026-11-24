import { useState } from '@wordpress/element';
import { useInstanceId } from '@wordpress/compose';
import { Button } from '@wordpress/components';
import { chevronUp, chevronDown } from '@wordpress/icons';

/**
 * CollapsibleSection — a lightweight, independently collapsible sub-section
 * for use inside a PanelBody. Keeps tall controls (like the options list)
 * collapsed by default so the Inspector stays compact.
 *
 * @param {string}  title       Section header text
 * @param {boolean} initialOpen Whether the section is expanded on mount (default: collapsed)
 * @param {Node}    children    Section content, shown only while expanded
 */
const CollapsibleSection = ({ title, initialOpen = false, children }) => {
    const [open, setOpen] = useState(initialOpen);
    const regionId = `craftforms-collapsible-section-${useInstanceId(CollapsibleSection)}`;

    return (
        <div style={{
            marginBottom: '12px',
            border: '1px solid var(--cf-border, #dcdcde)',
            borderRadius: '4px',
            overflow: 'hidden',
        }}>
            <Button
                onClick={() => setOpen((o) => !o)}
                icon={open ? chevronUp : chevronDown}
                style={{
                    width: '100%',
                    justifyContent: 'space-between',
                    padding: '8px 12px',
                    height: 'auto',
                    fontWeight: 600,
                    flexDirection: 'row-reverse',
                }}
                aria-expanded={open}
                aria-controls={regionId}
            >
                <span style={{ flex: 1, textAlign: 'left' }}>{title}</span>
            </Button>
            {open && (
                <div id={regionId} style={{ padding: '12px', borderTop: '1px solid var(--cf-border, #dcdcde)' }}>
                    {children}
                </div>
            )}
        </div>
    );
};

export default CollapsibleSection;
