import { useState } from '@wordpress/element';

// Global wp.i18n, not an '@wordpress/i18n' import: the admin webpack config (catalog,
// WC product screen) doesn't resolve that package — same as formula-lint.js.
const { __ } = wp.i18n;

/**
 * Roles the picker offers, localized by PHP craftforms_role_choices() into whichever
 * global the current screen has: [{ value: slug, label }], pseudo-roles first.
 */
export const getRoleChoices = () =>
    window.craftformsBlocksData?.roles
    || window.craftformsWcProductData?.roles
    || window.craftformsAdmin?.roles
    || [];

/** Editor-side check for a 'role' smart variable; '' when valid. */
export const validateRoleVar = (d) => {
    const rules = d.roleRules || [];
    if (rules.length === 0) return __('Add at least one role rule.', 'craftforms');
    if (rules.some(r => !(r.roles || []).length)) return __('Each rule needs at least one role.', 'craftforms');
    if (rules.some(r => !String(r.value ?? '').trim())) return __('Each rule needs a THEN value.', 'craftforms');
    if (!String(d.value ?? '').trim()) return __('Set the value for everyone else.', 'craftforms');
    return '';
};

/** List-row preview text, e.g. "[2 role rules]". */
export const roleVarPreview = (item) => {
    const count = item.roleRules?.length ?? 0;
    return count === 1 ? __('[1 role rule]', 'craftforms') : `[${count} ${__('role rules', 'craftforms')}]`;
};

const RolePicker = ({ selected, onChange, choices, buttonClass }) => {
    const [custom, setCustom] = useState(null);
    const known = new Map(choices.map(c => [c.value, c.label]));
    const available = choices.filter(c => !selected.includes(c.value));

    const add = (slug) => {
        const s = String(slug || '').trim();
        if (s && !selected.includes(s)) onChange([...selected, s]);
    };

    return (
        <div className="craftforms-role-picker">
            <div className="craftforms-role-picker__chips">
                {selected.map(slug => {
                    const registered = known.has(slug);
                    return (
                        <span
                            key={slug}
                            className={`craftforms-role-chip${registered ? '' : ' craftforms-role-chip--missing'}`}
                            title={registered
                                ? slug
                                : __('This role is not registered on this site. The rule is skipped (the visitor gets the next rule or the fallback) until the role exists again.', 'craftforms')}
                        >
                            {registered ? known.get(slug) : slug}
                            {!registered && <em className="craftforms-role-chip__note">{__('not registered', 'craftforms')}</em>}
                            <button
                                type="button"
                                className="craftforms-role-chip__remove"
                                aria-label={__('Remove role', 'craftforms')}
                                onClick={() => onChange(selected.filter(s => s !== slug))}
                            >×</button>
                        </span>
                    );
                })}
            </div>
            {custom === null ? (
                <select
                    value=""
                    aria-label={__('Add a role', 'craftforms')}
                    onChange={e => {
                        if (e.target.value === '__custom') setCustom('');
                        else add(e.target.value);
                    }}
                >
                    <option value="">{__('+ Add a role…', 'craftforms')}</option>
                    {available.map(c => (
                        <option key={c.value} value={c.value}>{c.label}</option>
                    ))}
                    <option value="__custom">{__('Other (type a role slug)…', 'craftforms')}</option>
                </select>
            ) : (
                <div className="craftforms-role-picker__custom">
                    <input
                        type="text"
                        value={custom}
                        placeholder={__('e.g. wholesale_customer', 'craftforms')}
                        onChange={e => setCustom(e.target.value.replace(/\s+/g, '_'))}
                        onKeyDown={e => {
                            if (e.key === 'Enter') { e.preventDefault(); add(custom); setCustom(null); }
                            if (e.key === 'Escape') setCustom(null);
                        }}
                        style={{ fontFamily: 'monospace' }}
                        autoFocus
                    />
                    <button type="button" className={buttonClass} onClick={() => { add(custom); setCustom(null); }}>
                        {__('Add', 'craftforms')}
                    </button>
                    <button type="button" className={buttonClass} onClick={() => setCustom(null)}>
                        {__('Cancel', 'craftforms')}
                    </button>
                </div>
            )}
        </div>
    );
};

/**
 * Editor for a 'role' smart variable: ordered rules of {roles[], value} plus the
 * value for everyone else (stored in draft.value — see craftforms_resolve_role_variables()).
 *
 * @param {object}   props.draft
 * @param {Function} props.onChange      setState-style updater.
 * @param {string}   props.buttonClass   Class for small secondary buttons on this screen.
 * @param {string}   props.removeClass   Class for the rule's remove button.
 */
const RoleRulesEditor = ({ draft, onChange, buttonClass = '', removeClass = '' }) => {
    const choices = getRoleChoices();
    const rules = draft.roleRules || [];

    const setRules = (fn) => onChange(prev => ({ ...prev, roleRules: fn(prev.roleRules || []) }));
    const updateRule = (i, patch) => setRules(rs => rs.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
    const moveRule = (i, dir) => setRules(rs => {
        const j = i + dir;
        if (j < 0 || j >= rs.length) return rs;
        const next = [...rs];
        [next[i], next[j]] = [next[j], next[i]];
        return next;
    });

    return (
        <div className="craftforms-role-var">
            <label className="craftforms-role-var__label">{__('Role rules', 'craftforms')}</label>
            {rules.map((rule, i) => (
                <div key={i} className="craftforms-conditional-var__row">
                    <div className="craftforms-conditional-var__row-header">
                        <span className="craftforms-conditional-var__row-label">
                            {__('IF the visitor has any of these roles:', 'craftforms')}
                        </span>
                        <span>
                            <button type="button" className={removeClass} disabled={i === 0}
                                aria-label={__('Move up', 'craftforms')} onClick={() => moveRule(i, -1)}>↑</button>
                            <button type="button" className={removeClass} disabled={i === rules.length - 1}
                                aria-label={__('Move down', 'craftforms')} onClick={() => moveRule(i, 1)}>↓</button>
                            <button type="button" className={removeClass}
                                aria-label={__('Remove rule', 'craftforms')}
                                onClick={() => setRules(rs => rs.filter((_, idx) => idx !== i))}>✕</button>
                        </span>
                    </div>
                    <RolePicker
                        selected={rule.roles || []}
                        onChange={roles => updateRule(i, { roles })}
                        choices={choices}
                        buttonClass={buttonClass}
                    />
                    <span className="craftforms-conditional-var__then-label">{__('THEN use this formula/value:', 'craftforms')}</span>
                    <textarea
                        value={rule.value ?? ''}
                        onChange={e => updateRule(i, { value: e.target.value })}
                        rows={2}
                        placeholder={__('e.g. wc_price * 0.8', 'craftforms')}
                        style={{ fontFamily: 'monospace', width: '100%' }}
                    />
                </div>
            ))}
            <button
                type="button"
                className={buttonClass}
                onClick={() => setRules(rs => [...rs, { roles: [], value: '' }])}
                style={{ marginTop: '4px' }}
            >
                + {__('Add role rule', 'craftforms')}
            </button>
            <p className="craftforms-role-var__hint">
                {__('Rules are checked top-to-bottom; the first rule that matches one of the visitor\'s roles wins. The value is chosen on the server, so visitors never see another role\'s price.', 'craftforms')}
            </p>

            <label className="craftforms-role-var__label">
                {__('Everyone else', 'craftforms')} <span className="required">*</span>
            </label>
            <textarea
                value={draft.value ?? ''}
                onChange={e => onChange(prev => ({ ...prev, value: e.target.value }))}
                rows={2}
                placeholder={__('e.g. wc_price', 'craftforms')}
                style={{ fontFamily: 'monospace', width: '100%' }}
            />
            <p className="craftforms-role-var__hint">
                {__('Used for guests, for users whose roles match no rule, and wherever the visitor\'s role can\'t be checked.', 'craftforms')}
            </p>
        </div>
    );
};

export default RoleRulesEditor;
