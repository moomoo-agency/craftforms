import { useState, useEffect, Fragment } from '@wordpress/element';

const { __, _n, sprintf } = wp.i18n;

const OFF = '';

/**
 * Settings → Team access: who can reach which work page, and CraftForms itself.
 * The server decides all of this: these controls only write it down. Administrators
 * always have everything, so their row can't be changed.
 */
function TeamAccessTab() {
    const [state, setState]     = useState(null);
    const [showAll, setShowAll] = useState(false);
    const [saving, setSaving]   = useState(false);
    const [saved, setSaved]     = useState(false);
    const [error, setError]     = useState('');

    const apiUrl   = window.craftformsAdmin?.apiUrl ?? '';
    const nonce    = window.craftformsAdmin?.nonce  ?? '';
    const usersUrl = window.craftformsAdmin?.usersUrl ?? '';

    // The stored values stay view, work and manage: they name the capabilities.
    const LEVELS = [
        [OFF, __('No access', 'craftforms')],
        ['view', __('View', 'craftforms')],
        ['work', __('Edit', 'craftforms')],
        ['manage', __('Manage', 'craftforms')],
    ];
    const TIERS = [
        ['none', __('No access', 'craftforms')],
        ['build', __('Build', 'craftforms')],
        ['settings', __('Build + Settings', 'craftforms')],
    ];
    // One short line per level, beside the controls rather than a table above them.
    const LEGEND = [
        [__('View', 'craftforms'), __('Sees everything on the page.', 'craftforms')],
        [__('Edit', 'craftforms'), __('View, plus the daily work: confirm, reply, add, cancel.', 'craftforms')],
        [__('Manage', 'craftforms'), __('Edit, plus refunds, deleting, exports and setup.', 'craftforms')],
        [__('Full access', 'craftforms'), __('Every page, also ones switched on later, and CraftForms with its Settings.', 'craftforms')],
    ];

    const load = () => fetch(`${apiUrl}work/team-access`, { headers: { 'X-WP-Nonce': nonce } })
        .then((r) => r.json())
        .then((res) => setState(res.data ?? null))
        .catch(() => setError(__('Couldn’t load Team access.', 'craftforms')));

    useEffect(() => {
        load();
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    if (!state) {
        return error
            ? <div className="craftforms-settings__error">{error}</div>
            : <div className="craftforms-settings__loading">{__('Loading…', 'craftforms')}</div>;
    }

    const access   = state.access ?? {};
    const pages    = state.pages.filter((page) => page.on);
    const fullRoles = state.fullRoles ?? [];
    const isFull   = (role) => role.locked || fullRoles.includes(role.id);
    const tierOf   = (role) => (state.settingRoles.includes(role) ? 'settings' : state.buildRoles.includes(role) ? 'build' : 'none');
    const hasAny   = (role) => 'none' !== tierOf(role) || Object.keys(access[role] ?? {}).length > 0 || fullRoles.includes(role);
    const setFull  = (role, on) => setState({ ...state, fullRoles: on ? [...fullRoles.filter((id) => id !== role), role] : fullRoles.filter((id) => id !== role) });
    const roles    = state.roles.filter((role) => showAll || role.locked || hasAny(role.id));
    const hidden   = state.roles.length - roles.length;

    const setLevel = (role, page, level) => {
        const row = { ...(access[role] ?? {}) };
        if (OFF === level) {
            delete row[page];
        } else {
            row[page] = level;
        }
        setState({ ...state, access: { ...access, [role]: row } });
    };
    const setTier = (role, tier) => {
        const without = (list) => list.filter((id) => id !== role);
        setState({
            ...state,
            buildRoles: 'none' === tier ? without(state.buildRoles) : [...without(state.buildRoles), role],
            settingRoles: 'settings' === tier ? [...without(state.settingRoles), role] : without(state.settingRoles),
        });
    };

    const post = async (path, body) => {
        setSaving(true);
        setSaved(false);
        setError('');
        try {
            const res = await fetch(`${apiUrl}work/team-access${path}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-WP-Nonce': nonce },
                body: JSON.stringify(body ?? {}),
            });
            const data = await res.json();
            if (!res.ok) throw new Error();
            setState(data.data);
            return true;
        } catch (e) {
            setError(__('Save failed.', 'craftforms'));
            return false;
        } finally {
            setSaving(false);
        }
    };

    const save = async () => {
        const done = await post('', { access, build_roles: state.buildRoles, setting_roles: state.settingRoles, full_roles: fullRoles });
        if (done) {
            setSaved(true);
            setTimeout(() => setSaved(false), 3000);
        }
    };

    const roleName = (id) => state.roles.find((role) => role.id === id)?.name ?? id;
    const pageName = (id) => {
        if ('build' === id) return __('Build', 'craftforms');
        if ('settings' === id) return __('Settings', 'craftforms');
        if ('full' === id) return __('Full access', 'craftforms');
        return state.pages.find((page) => page.id === id)?.label ?? id;
    };
    /**
     * The log stores CraftForms access as two switches (build, settings); the control is
     * one choice. Merge them per role into "CraftForms: Build → Build + Settings".
     */
    const craftformsLevel = (build, settings) => (
        'on' === settings ? __('Build + Settings', 'craftforms') : 'on' === build ? __('Build', 'craftforms') : __('No access', 'craftforms')
    );
    const logLines = (changes) => {
        const lines = [];
        const merged = {};
        changes.forEach((change) => {
            if ('build' !== change.page && 'settings' !== change.page) {
                lines.push(`${roleName(change.role)}, ${pageName(change.page)}: ${levelName(change.from)} → ${levelName(change.to)}`);
                return;
            }
            if (!merged[change.role]) {
                merged[change.role] = {};
                lines.push(change.role); // placeholder, filled below in order
            }
            merged[change.role][change.page] = change;
        });
        return lines.map((line) => {
            const m = merged[line];
            if (!m) return line;
            // A switch that didn't change keeps its value: settings needs build, so a
            // settings change means build is on, and build switched off means settings is off.
            const buildFrom = m.build ? m.build.from : 'on';
            const buildTo = m.build ? m.build.to : 'on';
            const settingsFrom = m.settings ? m.settings.from : 'off';
            const settingsTo = m.settings ? m.settings.to : 'off';
            return `${roleName(line)}, ${__('CraftForms', 'craftforms')}: ${craftformsLevel(buildFrom, settingsFrom)} → ${craftformsLevel(buildTo, settingsTo)}`;
        });
    };
    // The log stores values; a person reads the words on the controls.
    const levelName = (value) => ({
        off: __('No access', 'craftforms'),
        on: __('On', 'craftforms'),
        view: __('View', 'craftforms'),
        work: __('Edit', 'craftforms'),
        manage: __('Manage', 'craftforms'),
    }[value] ?? value);

    return (
        <div className="craftforms-settings-section-list">
            <div className="craftforms-settings-section">
                <h2 className="craftforms-settings-section__title">{__('Team Access', 'craftforms')}</h2>
                <div className="craftforms-settings-section__body">
                    <p className="craftforms-settings__intro">
                        {pages.length > 0
                            ? __('Who can open each work page, and CraftForms itself. Only Administrators can change this page.', 'craftforms')
                            : __('No work pages are switched on yet, so only CraftForms is listed here. Only Administrators can change this page.', 'craftforms')}
                    </p>
                    {pages.length > 0 && (
                        <dl className="craftforms-team-access__levels">
                            {LEGEND.map(([level, allows]) => (
                                <div key={level}><dt>{level}</dt><dd>{allows}</dd></div>
                            ))}
                        </dl>
                    )}
                    {/* One card per role: a short list to read down, never a grid to scroll across. */}
                    <ul className="craftforms-team-access__roles">
                        {roles.map((role) => (
                            <li key={role.id} className={`craftforms-team-access__role${isFull(role) ? ' is-full' : ''}`}>
                                <div className="craftforms-team-access__role-head">
                                    <h3>{role.name}</h3>
                                    <a className="craftforms-team-access__who" href={`${usersUrl}?role=${encodeURIComponent(role.id)}`}>
                                        {role.count
                                            /* translators: %d: number of users */
                                            ? sprintf(_n('%d person', '%d people', role.count, 'craftforms'), role.count)
                                            : __('Nobody yet', 'craftforms')}
                                    </a>
                                </div>
                                {role.people?.length > 0 && (
                                    <p className="craftforms-team-access__people">
                                        {role.people.join(', ')}{role.count > role.people.length ? ` +${role.count - role.people.length}` : ''}
                                    </p>
                                )}
                                {role.locked ? (
                                    <p className="craftforms-team-access__full-note">{__('Full access, always. It can’t be changed.', 'craftforms')}</p>
                                ) : (
                                    <label className="craftforms-team-access__full">
                                        <input
                                            type="checkbox"
                                            checked={isFull(role)}
                                            aria-label={sprintf(/* translators: %s: role */ __('Full access for %s', 'craftforms'), role.name)}
                                            onChange={(event) => setFull(role.id, event.target.checked)}
                                        />
                                        <span>{__('Full access', 'craftforms')}</span>
                                    </label>
                                )}
                                {!isFull(role) && (
                                    <div className="craftforms-team-access__grid">
                                        <label htmlFor={`cf-ta-${role.id}-cf`}>{__('CraftForms', 'craftforms')}</label>
                                        <select id={`cf-ta-${role.id}-cf`} value={tierOf(role.id)} onChange={(event) => setTier(role.id, event.target.value)}>
                                            {TIERS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                                        </select>
                                        {pages.map((page) => (
                                            <Fragment key={page.id}>
                                                <label htmlFor={`cf-ta-${role.id}-${page.id}`}>{page.label}</label>
                                                <select id={`cf-ta-${role.id}-${page.id}`} value={access[role.id]?.[page.id] ?? OFF} onChange={(event) => setLevel(role.id, page.id, event.target.value)}>
                                                    {LEVELS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                                                </select>
                                            </Fragment>
                                        ))}
                                    </div>
                                )}
                            </li>
                        ))}
                    </ul>
                    <p className="field-hint">{__('In CraftForms, Build is forms, templates and the catalog. Build + Settings adds Settings.', 'craftforms')}</p>
                    <div className="craftforms-team-access__more">
                        {hidden > 0 && (
                            <button type="button" className="craftforms-admin-btn craftforms-admin-btn--secondary" onClick={() => setShowAll(true)}>
                                {sprintf(/* translators: %d: roles with no access */ __('Show all roles (%d more)', 'craftforms'), hidden)}
                            </button>
                        )}
                        {!state.frontDesk && (
                            <button type="button" className="craftforms-admin-btn craftforms-admin-btn--secondary" disabled={saving} onClick={() => post('/front-desk').then(() => setShowAll(true))}>
                                {__('Add a Front desk role', 'craftforms')}
                            </button>
                        )}
                    </div>
                    {!state.frontDesk && (
                        <span className="field-hint">{__('For staff who only use work pages. The role is added as soon as you press the button, with Edit on every page that’s on; change it here, then Save. They can’t reach anything else on the site.', 'craftforms')}</span>
                    )}
                </div>
                <div className="craftforms-settings__footer">
                    {error && <span className="craftforms-settings__error">{error}</span>}
                    {saved && <span className="craftforms-settings__saved-notice">{__('Saved', 'craftforms')}</span>}
                    <button type="button" className="craftforms-admin-btn craftforms-admin-btn--primary" onClick={save} disabled={saving}>
                        {saving ? __('Saving…', 'craftforms') : __('Save', 'craftforms')}
                    </button>
                </div>
            </div>
            {state.log?.length > 0 && (
                <div className="craftforms-settings-section">
                    <h2 className="craftforms-settings-section__title">{__('Recent changes', 'craftforms')}</h2>
                    {/* Scrolls inside itself: the log only grows (keyboard users can focus and scroll it). */}
                    <ul className="craftforms-settings-section__body craftforms-team-access__log" tabIndex={0} aria-label={__('Recent changes', 'craftforms')}>
                        {state.log.map((entry, at) => (
                            <li key={at}>
                                <time dateTime={new Date(entry.at * 1000).toISOString()}>
                                    {entry.when || new Date(entry.at * 1000).toLocaleString()}
                                    {/* translators: %s: the person who made the change */}
                                    {entry.byName ? ` · ${sprintf(__('by %s', 'craftforms'), entry.byName)}` : ''}
                                </time>
                                {logLines(entry.changes).map((line, index) => (
                                    <span key={index}>{line}</span>
                                ))}
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </div>
    );
}

export default TeamAccessTab;
