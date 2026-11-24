import { Button, SelectControl, TextControl, Spinner } from '@wordpress/components';
import { useEffect, useRef } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';
import DynamicDataPicker from '../../../shared/components/DynamicDataPicker';
import { useRemote, addQueryArgs } from './controls';

// Same look as FieldMappingControl's source toggle, so both mapping UIs read alike.
const SRC_ACTIVE = {
    background: 'var(--cf-text, #1e1e1e)', color: 'var(--cf-on-accent, #fff)', border: '1px solid var(--cf-text, #1e1e1e)',
    borderRadius: '3px', padding: '2px 8px', fontSize: '12px', cursor: 'pointer', fontWeight: 600,
};
const SRC_INACTIVE = {
    background: 'var(--cf-surface, #fff)', color: 'var(--cf-text-subtle, #646970)', border: '1px solid var(--cf-border, #dcdcde)',
    borderRadius: '3px', padding: '2px 8px', fontSize: '12px', cursor: 'pointer',
};

const SOURCES = [
    { key: 'field', label: __('Form field', 'craftforms') },
    { key: 'static', label: __('Static', 'craftforms') },
    { key: 'template', label: __('Merge tag', 'craftforms') },
];

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Common provider keys whose form-field counterpart doesn't share their spelling.
const SYNONYMS = {
    fname: ['firstname', 'first', 'name', 'givenname', 'yourname', 'fullname', 'clientname', 'customername'],
    firstname: ['fname', 'first', 'name', 'givenname', 'yourname', 'fullname', 'clientname', 'customername'],
    lname: ['lastname', 'last', 'surname', 'familyname'],
    lastname: ['lname', 'last', 'surname', 'familyname'],
    phone: ['phonenumber', 'tel', 'telephone', 'mobile', 'sms'],
    sms: ['phone', 'phonenumber', 'mobile'],
    company: ['companyname', 'organization', 'organisation', 'business'],
    email: ['emailaddress', 'mail', 'youremail'],
};

/** Best form field for a target, or null. Pure — exported for tests. */
export const guessField = (target, formFields, taken = new Set()) => {
    const free = formFields.filter(f => !taken.has(f.name));
    if (target.type === 'email') {
        const byType = free.find(f => f.inputType === 'email');
        if (byType) return byType;
    }
    const keys = [norm(target.key), norm(target.label)];
    const exact = free.find(f => keys.includes(norm(f.name)) || keys.includes(norm(f.label)));
    if (exact) return exact;
    const alts = keys.flatMap(k => SYNONYMS[k] || []);
    return free.find(f => alts.includes(norm(f.name)) || alts.includes(norm(f.label))) || null;
};

const rowFromTarget = (t, patch = {}) => ({
    target: t.key,
    label: t.label,
    type: t.type || 'text',
    required: !!t.required,
    source: 'field',
    value: '',
    ...patch,
});

/**
 * Map form data to a provider's fields.
 *
 * Row shape: { target, label, type, required, source: field|static|template, value }.
 * Each row carries its target's type/required so the server never has to ask the
 * provider for its schema at submit time.
 */
const IntegrationMappingControl = ({
    field,
    value = [],
    onChange,
    formFields = [],
    connectionId,
    resources = {},
    ready,
    waitingFor = [],
    tokenGroups = [],
    customNamespaces = [],
}) => {
    const rows = Array.isArray(value) ? value : [];
    const resourcesKey = JSON.stringify(resources);

    const [{ loading, error, data }, reload] = useRemote(
        (refresh) => wp.apiFetch({
            path: addQueryArgs('/craftforms/v1/integrations/target-fields', {
                provider: field.provider,
                connection_id: connectionId || undefined,
                resources: resourcesKey,
                refresh: refresh ? 1 : undefined,
            }),
        }).then(res => res.targets || []),
        [field.provider, connectionId, resourcesKey],
        ready
    );
    const targets = Array.isArray(data) ? data : [];

    // When targets arrive: pin required rows, refresh row metadata, and auto-map a
    // brand-new mapping by matching names. Runs once per target list.
    const lastTargets = useRef(null);
    useEffect(() => {
        if (!targets.length || lastTargets.current === data) return;
        lastTargets.current = data;

        const byKey = Object.fromEntries(targets.map(t => [t.key, t]));
        let next = rows.map(r => (byKey[r.target]
            ? { ...r, label: byKey[r.target].label, type: byKey[r.target].type || 'text', required: !!byKey[r.target].required }
            : r));

        if (next.length === 0) {
            const taken = new Set();
            targets.forEach(t => {
                const match = guessField(t, formFields, taken);
                if (match) taken.add(match.name);
                if (match || t.required) next.push(rowFromTarget(t, { value: match ? match.name : '' }));
            });
        } else {
            targets.filter(t => t.required && !next.some(r => r.target === t.key))
                .forEach(t => next.unshift(rowFromTarget(t)));
        }

        if (JSON.stringify(next) !== JSON.stringify(rows)) onChange(next);
    }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

    const update = (i, patch) => onChange(rows.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
    const remove = (i) => onChange(rows.filter((_, idx) => idx !== i));
    const unused = targets.filter(t => !rows.some(r => r.target === t.key));
    const addTarget = (key) => {
        const t = targets.find(x => x.key === key);
        if (t) onChange([...rows, rowFromTarget(t)]);
    };

    const formFieldOptions = [
        { label: __('— Select form field —', 'craftforms'), value: '' },
        ...formFields.map(f => ({ label: f.label || f.name, value: f.name })),
    ];

    if (!ready) {
        return (
            <div>
                <strong>{field.label}</strong>
                <p className="cf-int-hint">
                    {sprintf(
                        /* translators: %s: setting names, e.g. "Connection, Audience" */
                        __('Choose %s above to load this service’s fields.', 'craftforms'),
                        waitingFor.join(', ') || __('the settings', 'craftforms')
                    )}
                </p>
            </div>
        );
    }

    return (
        <div style={{ marginBottom: '8px' }}>
            <div className="cf-int-row" style={{ alignItems: 'center', marginBottom: '8px' }}>
                <strong>{field.label}</strong>
                <Button variant="tertiary" icon="update" label={__('Reload fields', 'craftforms')} onClick={() => reload(true)} disabled={loading} />
            </div>

            {loading && <Spinner />}
            {error && <p className="cf-int-error">{error}</p>}

            {rows.map((row, i) => {
                const known = !targets.length || targets.some(t => t.key === row.target);
                const empty = row.required && !String(row.value || '').trim();
                return (
                    <div
                        key={`${row.target}-${i}`}
                        style={{
                            display: 'grid',
                            // Fixed arrow/remove columns, so required rows (no ×) line up with the rest.
                            gridTemplateColumns: 'minmax(0, 1fr) 20px minmax(0, 1fr) 32px',
                            gap: '8px',
                            alignItems: 'flex-end',
                            padding: '12px 12px',
                            marginBottom: '8px',
                            backgroundColor: empty ? '#fff8f0' : '#f9f9f9',
                            borderRadius: '4px',
                            border: `1px solid ${empty ? '#f0a500' : row.required ? '#d0d5dd' : '#e0e0e0'}`,
                        }}
                    >
                        <div>
                            <div style={{ display: 'flex', gap: '4px', marginBottom: '8px' }}>
                                {SOURCES.map(s => (
                                    <button
                                        key={s.key}
                                        type="button"
                                        style={(row.source || 'field') === s.key ? SRC_ACTIVE : SRC_INACTIVE}
                                        onClick={() => update(i, { source: s.key, value: '' })}
                                    >
                                        {s.label}
                                    </button>
                                ))}
                            </div>
                            {(row.source || 'field') === 'field' ? (
                                <SelectControl
                                    value={row.value || ''}
                                    options={formFieldOptions}
                                    onChange={v => update(i, { value: v })}
                                    __nextHasNoMarginBottom
                                />
                            ) : (
                                <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                                    <div style={{ flex: 1 }}>
                                        <TextControl
                                            value={row.value || ''}
                                            placeholder={row.source === 'template' ? '{{field.company}}' : __('Value…', 'craftforms')}
                                            onChange={v => update(i, { value: v })}
                                            __nextHasNoMarginBottom
                                        />
                                    </div>
                                    {row.source === 'template' && (
                                        <DynamicDataPicker
                                            groups={tokenGroups}
                                            customNamespaces={customNamespaces}
                                            onInsert={(token) => update(i, { value: (row.value || '') + token })}
                                        />
                                    )}
                                </div>
                            )}
                        </div>

                        <div style={{ paddingBottom: '8px', color: 'var(--cf-text-subtle, #646970)', fontWeight: 700, fontSize: '16px' }}>→</div>

                        <div style={{ paddingBottom: '8px' }}>
                            <strong style={{ fontSize: '13px' }}>{row.label || row.target}</strong>
                            {row.label && row.label !== row.target && (
                                <span style={{ fontSize: '12px', color: 'var(--cf-text-subtle, #646970)', marginLeft: '4px' }}>({row.target})</span>
                            )}
                            {row.required && (
                                <span style={{ marginLeft: '8px', fontSize: '12px', background: 'var(--cf-danger, #b32d2e)', color: 'var(--cf-on-accent, #fff)', borderRadius: '3px', padding: '1px 8px', fontWeight: 600 }}>
                                    {__('Required', 'craftforms')}
                                </span>
                            )}
                            {!known && (
                                <div className="cf-int-error" style={{ marginTop: 2 }}>
                                    {__('No longer in this list — remove or reload.', 'craftforms')}
                                </div>
                            )}
                        </div>

                        <div style={{ paddingBottom: '8px' }}>
                            {!row.required && (
                                <Button isDestructive variant="tertiary" onClick={() => remove(i)} aria-label={__('Remove mapping', 'craftforms')}>×</Button>
                            )}
                        </div>
                    </div>
                );
            })}

            {unused.length > 0 && (
                <SelectControl
                    value=""
                    options={[
                        { label: sprintf(__('＋ Map another field (%d available)…', 'craftforms'), unused.length), value: '' },
                        ...unused.map(t => ({ label: t.label && t.label !== t.key ? `${t.label} (${t.key})` : t.key, value: t.key })),
                    ]}
                    onChange={addTarget}
                    __nextHasNoMarginBottom
                />
            )}

            <p className="cf-int-hint">
                {__('Only mapped fields are sent; an empty answer is skipped rather than clearing the contact’s existing value.', 'craftforms')}
            </p>
        </div>
    );
};

export default IntegrationMappingControl;
