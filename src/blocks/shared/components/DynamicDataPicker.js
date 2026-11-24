import { useState, useRef } from '@wordpress/element';
import { Button, Popover, TextControl, SelectControl, Icon } from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import { captureFieldTarget, insertIntoField } from '../../../shared/insert-token';

/**
 * Small DB-icon button that opens a namespace-grouped dropdown of {{token}}
 * strings, click-to-insert. The token goes in at the caret of the text field
 * the picker labels (it remembers the caret on mousedown, before focus moves
 * to the button); with no such field it falls back to onInsert (append).
 * Usable next to any plain TextControl/TextareaControl —
 * that panel stays Inspector-sidebar-only for label blocks; this is for
 * everywhere else (field validation/default value, email subject, submit
 * action settings). See kb/craftforms/ROADMAP.md "Dynamic Data picker".
 *
 * @param {Array<{key:string,label:string,tokens:Array<{label:string,value:string}>}>} groups
 * @param {(token:string) => void} onInsert
 * @param {Array<{label:string,value:string}>} [customNamespaces] Enables a
 *   "custom key" composer for namespaces with no fixed key list (meta.*, query.*).
 */

// Dashicons are always enqueued in wp-admin — no import needed for these.
const GROUP_ICONS = {
    field: 'edit',
    error: 'warning',
    form: 'welcome-write-blog',
    post: 'admin-post',
    term: 'category',
    catalog: 'archive',
    site: 'admin-site-alt3',
    user: 'admin-users',
    date: 'calendar-alt',
    email: 'email',
    fields: 'edit',
    smartvars: 'admin-generic',
    system: 'admin-tools',
    acf: 'database',
    mb: 'database',
    acpt: 'database',
};
const DEFAULT_ICON = 'tag';

/** A typed meta/query key can only ever become a valid {{ns.key}} token if it
 * has no whitespace (breaks the mustache into two tokens) and no stray braces
 * (breaks the delimiter itself) — sanitize on every keystroke rather than
 * validating after the fact. */
const sanitizeCustomKey = (raw) => raw.replace(/\s+/g, '_').replace(/[{}]/g, '');

const DynamicDataPicker = ({ groups = [], onInsert, customNamespaces = [], icon = 'database', label }) => {
    const pickerLabel = label || __('Insert dynamic data', 'craftforms');
    const [isOpen, setIsOpen] = useState(false);
    const [search, setSearch] = useState('');
    const [customNs, setCustomNs] = useState(customNamespaces[0]?.value || '');
    const [customKey, setCustomKey] = useState('');
    const target = useRef(null);

    const insert = (token) => {
        if (!target.current || !insertIntoField(target.current, token)) {
            onInsert(token);
        }
        target.current = null;
        setIsOpen(false);
    };

    const insertCustom = () => {
        if (!customNs || !customKey.trim()) return;
        insert(`{{${customNs}.${customKey.trim()}}}`);
        setCustomKey('');
    };

    const hasMetaNamespace = customNamespaces.some((n) => n.value === 'meta');

    const totalTokens = groups.reduce((sum, g) => sum + g.tokens.length, 0);
    const showSearch = totalTokens > 8;

    const q = search.trim().toLowerCase();
    const visibleGroups = q
        ? groups
            .map((g) => ({
                ...g,
                tokens: g.tokens.filter(
                    (t) => t.label.toLowerCase().includes(q) || t.value.toLowerCase().includes(q)
                ),
            }))
            .filter((g) => g.tokens.length > 0)
        : groups;

    return (
        <span style={{ position: 'relative', display: 'inline-block' }}>
            <Button
                icon={icon}
                isSmall
                variant="tertiary"
                label={pickerLabel}
                aria-expanded={isOpen}
                onMouseDown={(e) => { if (!isOpen) { target.current = captureFieldTarget(e.currentTarget); } }}
                onKeyDown={(e) => { if (!isOpen && (e.key === 'Enter' || e.key === ' ')) { target.current = captureFieldTarget(e.currentTarget); } }}
                onClick={() => setIsOpen((v) => !v)}
                style={{ minWidth: '24px', padding: '0 2px' }}
            />
            {isOpen && (
                <Popover onClose={() => setIsOpen(false)} placement="bottom-start">
                    <div
                        className="cf-dynamic-data-picker"
                        style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '12px',
                            padding: '12px',
                            width: '300px',
                            maxHeight: '380px',
                            overflowY: 'auto',
                        }}
                    >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <Icon icon={icon} size={14} style={{ color: 'var(--cf-accent, var(--wp-admin-theme-color, #3858e9))' }} />
                            <p style={{ fontSize: '12px', fontWeight: 600, color: 'var(--cf-text, #1e1e1e)', margin: 0 }}>
                                {pickerLabel}
                            </p>
                        </div>

                        {showSearch && (
                            <TextControl
                                __nextHasNoMarginBottom
                                value={search}
                                placeholder={__('Search tokens…', 'craftforms')}
                                onChange={setSearch}
                            />
                        )}

                        {q && visibleGroups.length === 0 && (
                            <p style={{ fontSize: '12px', color: 'var(--cf-text-subtle, #646970)', margin: 0 }}>
                                {__('No tokens match your search.', 'craftforms')}
                            </p>
                        )}

                        {visibleGroups.map((group) => (
                            <div
                                key={group.key}
                                style={{
                                    background: 'var(--cf-surface-subtle, #f6f7f7)',
                                    border: '1px solid var(--cf-border, #dcdcde)',
                                    borderRadius: '6px',
                                    padding: '8px 12px',
                                }}
                            >
                                <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginBottom: '8px' }}>
                                    <span
                                        className={`dashicons dashicons-${GROUP_ICONS[group.key] || DEFAULT_ICON}`}
                                        style={{ fontSize: '13px', width: '13px', height: '13px', color: 'var(--cf-text-subtle, #646970)' }}
                                    />
                                    <p style={{ fontSize: '12px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.02em', color: 'var(--cf-text-subtle, #646970)', margin: 0 }}>
                                        {group.label}
                                    </p>
                                    <span style={{ fontSize: '12px', color: 'var(--cf-text-subtle, #646970)' }}>
                                        {group.tokens.length}
                                    </span>
                                </div>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                                    {group.tokens.length === 0 ? (
                                        <span style={{ fontSize: '12px', color: 'var(--cf-text-subtle, #646970)', fontStyle: 'italic' }}>
                                            {__('None available', 'craftforms')}
                                        </span>
                                    ) : group.tokens.map((t) => (
                                        <button
                                            type="button"
                                            key={t.value}
                                            onClick={() => insert(t.value)}
                                            className="cf-dynamic-data-token"
                                            style={{
                                                fontSize: '12px',
                                                fontFamily: 'monospace',
                                                padding: '4px 8px',
                                                borderRadius: '12px',
                                                border: '1px solid var(--cf-accent-border, #c3cdf8)',
                                                background: 'var(--cf-surface, #fff)',
                                                color: 'var(--cf-accent, var(--wp-admin-theme-color, #3858e9))',
                                                cursor: 'pointer',
                                                transition: 'background-color 0.1s ease, border-color 0.1s ease',
                                            }}
                                            onMouseEnter={(e) => {
                                                e.currentTarget.style.background = '#e8f0fe';
                                                e.currentTarget.style.borderColor = '#3858e9';
                                            }}
                                            onMouseLeave={(e) => {
                                                e.currentTarget.style.background = '#fff';
                                                e.currentTarget.style.borderColor = '#b8d0fc';
                                            }}
                                            title={t.hint ? `${t.value} — ${t.hint}` : t.value}
                                        >
                                            {t.label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        ))}

                        {customNamespaces.length > 0 && (
                            <div style={{ borderTop: '1px solid var(--cf-border, #dcdcde)', paddingTop: '12px' }}>
                                <p style={{ fontSize: '12px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.02em', color: 'var(--cf-text-subtle, #646970)', margin: '0 0 8px' }}>
                                    {__('Custom key', 'craftforms')}
                                </p>
                                <div style={{ display: 'flex', gap: '4px', alignItems: 'flex-end' }}>
                                    <SelectControl
                                        __nextHasNoMarginBottom
                                        value={customNs}
                                        options={customNamespaces}
                                        onChange={setCustomNs}
                                    />
                                    <TextControl
                                        __nextHasNoMarginBottom
                                        value={customKey}
                                        placeholder={__('key', 'craftforms')}
                                        onChange={(value) => setCustomKey(sanitizeCustomKey(value))}
                                        className="cf-mono"
                                    />
                                    <Button variant="secondary" size="small" onClick={insertCustom}>
                                        {__('Insert', 'craftforms')}
                                    </Button>
                                </div>
                                {hasMetaNamespace && (
                                    <p style={{ fontSize: '12px', color: 'var(--cf-text-subtle, #646970)', margin: '8px 0 0' }}>
                                        {__('meta.* keys must be allow-listed via the craftforms_merge_meta_keys filter, or they resolve to nothing.', 'craftforms')}
                                    </p>
                                )}
                            </div>
                        )}
                    </div>
                </Popover>
            )}
        </span>
    );
};

/**
 * Wraps a plain-text label with a DB-icon DynamicDataPicker, right-aligned —
 * the standard label shape for a TextControl that should accept merge tags
 * (e.g. Default Value, an option's Value). Inserts at the field's caret,
 * appending only when the field can't be found.
 *
 * @param {string} label
 * @param {string} value
 * @param {(value:string) => void} onChange
 * @param {Object} [pickerProps] Extra props forwarded to DynamicDataPicker (groups, customNamespaces, …).
 */
export const fieldLabelWithPicker = (label, value, onChange, pickerProps = {}) => (
    <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
        {label}
        <DynamicDataPicker
            {...pickerProps}
            onInsert={(token) => onChange((value || '') + token)}
        />
    </span>
);

export default DynamicDataPicker;
