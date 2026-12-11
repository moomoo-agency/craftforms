import { Button, SelectControl, CheckboxControl, Spinner, TextControl } from '@wordpress/components';
import { useState, useEffect, useCallback } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';
import '../../../../shared/settings-ui.css';

/** Build a REST path with query args, dropping undefined/empty ones. */
export const addQueryArgs = (path, args = {}) => {
    const qs = Object.entries(args)
        .filter(([, v]) => v !== undefined && v !== null && v !== '')
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
        .join('&');
    return qs ? `${path}${path.includes('?') ? '&' : '?'}${qs}` : path;
};

/**
 * Settings controls for integration submit actions (Mailchimp, Brevo…). They talk to
 * includes/api/class-integrations-controller.php, which only ever returns ids, names
 * and remote list data — never credentials.
 */

const fieldLabel = (field) => (
    field.required
        ? <>{field.label}<span style={{ color: 'var(--cf-danger, #b32d2e)', marginLeft: '2px' }} aria-hidden="true">*</span></>
        : field.label
);

/** Load-on-demand with a refresh flag. `load(refresh)` returns a promise of data. */
export const useRemote = (load, deps, enabled = true) => {
    const [state, setState] = useState({ loading: false, error: '', data: null });

    const run = useCallback((refresh = false) => {
        if (!enabled) {
            setState({ loading: false, error: '', data: null });
            return;
        }
        let cancelled = false;
        setState(prev => ({ ...prev, loading: true, error: '' }));
        load(refresh)
            .then(data => { if (!cancelled) setState({ loading: false, error: '', data }); })
            .catch(err => { if (!cancelled) setState({ loading: false, error: err?.message || __('Request failed.', 'craftforms'), data: null }); });
        return () => { cancelled = true; };
    }, deps); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => run(false), [run]);

    return [state, run];
};

export const ConnectionControl = ({ field, value, onChange, hasError }) => {
    const [{ loading, error, data }, reload] = useRemote(
        () => wp.apiFetch({ path: addQueryArgs('/craftforms/v1/integration-connections', { provider: field.provider, minimal: 1 }) }),
        [field.provider]
    );
    const connections = Array.isArray(data) ? data : [];
    const selected = connections.find(c => String(c.id) === String(value));

    return (
        <div>
            <div className="cf-int-row">
                <SelectControl
                    label={fieldLabel(field)}
                    value={value ? String(value) : ''}
                    options={[
                        { label: loading ? __('Loading…', 'craftforms') : __('Select a connection…', 'craftforms'), value: '' },
                        ...connections.map(c => ({ label: c.name, value: String(c.id) })),
                    ]}
                    onChange={onChange}
                    disabled={loading}
                    className={hasError ? 'has-error' : ''}
                    __nextHasNoMarginBottom
                />
                <Button variant="tertiary" icon="update" label={__('Reload connections', 'craftforms')} onClick={() => reload(true)} disabled={loading} />
            </div>
            {selected && (
                <span className={`cf-int-status${selected.ok === true ? ' is-ok' : selected.ok === false ? ' is-error' : ''}`}>
                    {selected.ok === true ? __('Verified', 'craftforms') : selected.ok === false ? __('Last test failed', 'craftforms') : __('Not tested', 'craftforms')}
                </span>
            )}
            {error && <p className="cf-int-error">{error}</p>}
            {!loading && !error && connections.length === 0 && (
                <p className="cf-int-hint">{__('No connection yet for this service.', 'craftforms')}</p>
            )}
            <p className="cf-int-hint">
                <a href={field.settings_url} target="_blank" rel="noreferrer">
                    {connections.length ? __('Manage connections ↗', 'craftforms') : __('＋ Add a connection ↗', 'craftforms')}
                </a>
                {' '}
                {__('(opens Settings → Integrations; reload here afterwards)', 'craftforms')}
            </p>
        </div>
    );
};

/** A value typed by hand, checked against the field's pattern, added to the choices. */
const TypedValue = ({ typed, onAdd }) => {
    const [text, setText] = useState('');
    const [bad, setBad] = useState(false);
    const add = () => {
        const v = text.trim();
        if (!v) {
            return;
        }
        if (typed.pattern && !new RegExp(typed.pattern).test(v)) {
            setBad(true);
            return;
        }
        onAdd(v);
        setText('');
        setBad(false);
    };
    return (
        <div className="cf-int-row cf-int-typed" style={{ alignItems: 'flex-end' }}>
            <TextControl
                label={typed.label}
                value={text}
                placeholder={typed.placeholder || ''}
                onChange={(v) => { setText(v); setBad(false); }}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
                help={bad ? typed.invalid : undefined}
                className={bad ? 'has-error' : ''}
                __nextHasNoMarginBottom
            />
            <Button variant="secondary" onClick={add} disabled={!text.trim()}>{__('Add', 'craftforms')}</Button>
        </div>
    );
};

export const RemoteSelectControl = ({ field, value, onChange, connectionId, hasError, settings = {}, schema = [] }) => {
    const needsConnection = (field.depends_on || []).includes('connection');
    // Selects this one is listed from (spreadsheet → tab): their choices go to the server as `args`.
    const parents = (field.depends_on || []).filter(dep => dep.startsWith('resource_'));
    const args = {};
    parents.forEach(dep => { args[dep.replace(/^resource_/, '')] = settings[dep]; });
    const missingParent = parents.find(dep => !settings[dep] || (Array.isArray(settings[dep]) && !settings[dep].length));
    const argsKey = parents.length ? JSON.stringify(args) : '';
    const ready = (!needsConnection || !!connectionId) && !missingParent;

    const [{ loading, error, data }, reload] = useRemote(
        (refresh) => wp.apiFetch({
            path: addQueryArgs('/craftforms/v1/integrations/resources', {
                provider: field.provider,
                connection_id: connectionId || undefined,
                type: field.resource_type,
                args: argsKey || undefined,
                refresh: refresh ? 1 : undefined,
            }),
        }).then(res => res.options || []),
        [field.provider, field.resource_type, connectionId, argsKey],
        ready
    );
    const options = Array.isArray(data) ? data : [];

    if (!ready) {
        const parentLabel = missingParent ? (schema.find(f => f.id === missingParent)?.label || missingParent) : '';
        return (
            <div>
                <strong>{fieldLabel(field)}</strong>
                <p className="cf-int-hint">
                    {needsConnection && !connectionId
                        ? __('Choose a connection first.', 'craftforms')
                        : sprintf(__('Choose %s first.', 'craftforms'), parentLabel)}
                </p>
            </div>
        );
    }

    const refreshButton = (
        <Button variant="tertiary" icon="update" label={sprintf(__('Reload %s', 'craftforms'), field.label)} onClick={() => reload(true)} disabled={loading} />
    );

    if (field.multiple) {
        const selected = Array.isArray(value) ? value.map(String) : (value ? [String(value)] : []);
        const toggle = (v, checked) => onChange(checked ? [...new Set([...selected, v])] : selected.filter(x => x !== v));
        // A saved choice the service no longer lists (or that was typed) stays visible and can be unticked.
        const listed = new Set(options.map(o => String(o.value)));
        const extra = loading ? [] : selected.filter(v => !listed.has(v)).map(v => ({ value: v, label: v }));
        return (
            <div>
                <div className="cf-int-row" style={{ alignItems: 'center' }}>
                    <strong>{fieldLabel(field)}</strong>
                    {refreshButton}
                </div>
                {loading ? <Spinner /> : (
                    options.length === 0 && extra.length === 0 && !error
                        ? <p className="cf-int-hint">{__('Nothing found in this account.', 'craftforms')}</p>
                        : (
                            <div className={`cf-int-checklist${hasError ? ' has-error' : ''}`}>
                                {[...options, ...extra].map(opt => (
                                    <CheckboxControl
                                        key={opt.value}
                                        label={opt.label}
                                        checked={selected.includes(String(opt.value))}
                                        onChange={(checked) => toggle(String(opt.value), checked)}
                                        __nextHasNoMarginBottom
                                    />
                                ))}
                            </div>
                        )
                )}
                {field.typed && <TypedValue typed={field.typed} onAdd={(v) => toggle(v, true)} />}
                {error && <p className="cf-int-error">{error}</p>}
                {field.help && <p className="cf-int-hint">{field.help}</p>}
            </div>
        );
    }

    const known = options.some(o => String(o.value) === String(value));
    return (
        <div>
            <div className="cf-int-row">
                <SelectControl
                    label={fieldLabel(field)}
                    value={value ? String(value) : ''}
                    options={[
                        { label: loading ? __('Loading…', 'craftforms') : __('Select…', 'craftforms'), value: '' },
                        ...options.map(o => ({ label: o.label, value: String(o.value) })),
                        // Keep a saved choice visible while loading or if it vanished remotely.
                        ...(value && !known ? [{ label: loading ? String(value) : sprintf(__('%s (not found)', 'craftforms'), value), value: String(value) }] : []),
                    ]}
                    onChange={onChange}
                    disabled={loading}
                    className={hasError ? 'has-error' : ''}
                    __nextHasNoMarginBottom
                />
                {refreshButton}
            </div>
            {error && <p className="cf-int-error">{error}</p>}
            {field.help && <p className="cf-int-hint">{field.help}</p>}
        </div>
    );
};

const CHOICE_TYPES = [
    'craftforms/radio-field',
    'craftforms/select-field',
    'craftforms/checkboxes-field',
    'craftforms/color-picker-field',
];

/**
 * "Run only if [choice field] is [one of its options]". Deliberately one field + one
 * value, compared server-side by option value — see Abstract_Submit_Action::run_if_result().
 */
// Request a Quote (2.5.3, PRO): what the submit was, set by the server (_cf_request).
// "A quote request" runs an action only for quotes, "Anything else" never for them.
const REQUEST_TYPE = '_cf_request';

export const RunIfControl = ({ field, value, onChange, formFields = [] }) => {
    const current = value && typeof value === 'object' ? value : { field: '', value: '' };
    const quotes = !!window.craftformsBlocksData?.quotes;
    const requestType = {
        name: REQUEST_TYPE,
        label: __('Request type', 'craftforms'),
        options: [{ label: __('A quote request', 'craftforms'), value: 'quote' }],
    };
    const choiceFields = [
        ...formFields.filter(f => CHOICE_TYPES.includes(f.type)),
        ...(quotes || current.field === REQUEST_TYPE ? [requestType] : []),
    ];
    const chosen = choiceFields.find(f => f.name === current.field);
    const missing = current.field && !chosen;

    const valueOptions = chosen?.name === REQUEST_TYPE
        ? [
            { label: __('A quote request', 'craftforms'), value: 'quote' },
            { label: __('Anything else', 'craftforms'), value: '__empty__' },
        ]
        : chosen
        ? [
            ...(chosen.options || []).map(o => ({ label: o.label || o.value, value: String(o.value ?? o.label) })),
            { label: __('(any value)', 'craftforms'), value: '__any__' },
            { label: __('(empty / not selected)', 'craftforms'), value: '__empty__' },
        ]
        : [];

    return (
        <div>
            <span className="cf-inspector-label">{field.label}</span>
            <div className="cf-settings-stack">
                <SelectControl
                    label={__('Field', 'craftforms')}
                    value={current.field || ''}
                    options={[
                        { label: __('— Always run —', 'craftforms'), value: '' },
                        ...choiceFields.map(f => ({ label: f.label || f.name, value: f.name })),
                        ...(missing ? [{ label: sprintf(__('%s (not in this form)', 'craftforms'), current.field), value: current.field }] : []),
                    ]}
                    onChange={(f) => {
                        const next = choiceFields.find(x => x.name === f);
                        const first = next?.options?.[0];
                        onChange(f ? { field: f, value: first ? String(first.value ?? first.label) : '__any__' } : { field: '', value: '' });
                    }}
                    __nextHasNoMarginBottom
                />
                <SelectControl
                    label={__('Value', 'craftforms')}
                    value={current.value || ''}
                    options={valueOptions.length ? valueOptions : [{ label: '—', value: '' }]}
                    onChange={(v) => onChange({ ...current, value: v })}
                    disabled={!chosen}
                    __nextHasNoMarginBottom
                />
            </div>
            {missing && (
                <p className="cf-int-error">{__('That field is no longer in this form, so this action will always be skipped.', 'craftforms')}</p>
            )}
            {field.help && <p className="cf-int-hint">{field.help}</p>}
        </div>
    );
};
