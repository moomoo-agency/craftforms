import { useState, useMemo } from '@wordpress/element';
import { hideLocked } from './locked-features';

// wp.i18n rather than the package: the admin bundle resolves only the globals.
const { __ } = wp.i18n;

/**
 * Starter library — the one browse UI behind every "start from a starter" picker
 * (forms, catalog items, email templates, PDF templates).
 *
 * Deliberately built from plain elements rather than @wordpress/components: it renders
 * both inside block-editor modals and inside the admin React apps, which don't load
 * wp-components. Styles live in starter-library.css, enqueued on all four screens.
 */

/**
 * Starters matching the browse filters. A goal filter keeps starters serving that goal;
 * an industry filter keeps starters tagged for it or for `any`, with the exact matches
 * first. The search matches name and description.
 *
 * @param {Array}  starters
 * @param {Object} filters  { goal, industry, search }
 * @return {Array} Matching starters.
 */
export function filterStarters(starters, { goal = 'all', industry = 'all', search = '' } = {}) {
    const needle = search.trim().toLowerCase();
    const list = starters.filter((s) => {
        if (goal !== 'all' && !(s.goals || []).includes(goal)) return false;
        if (industry !== 'all' && !(s.industries || []).some((i) => i === industry || i === 'any')) return false;
        if (needle && !`${s.name} ${s.description || ''}`.toLowerCase().includes(needle)) return false;
        return true;
    });
    if (industry === 'all') return list;
    const exact = list.filter((s) => (s.industries || []).includes(industry));
    return [...exact, ...list.filter((s) => !exact.includes(s))];
}

/** Values worth offering: a filter only appears when starters actually carry its tags. */
function usedOptions(starters, labels, key) {
    if (!labels) return [];
    return Object.entries(labels).filter(([value]) =>
        starters.some((s) => (s[key] || []).includes(value))
    );
}

function StarterCard({ starter, onSelect, disabled }) {
    return (
        <button
            type="button"
            className={`cf-starter-card${starter.locked ? ' cf-starter-card--locked' : ''}`}
            onClick={() => onSelect(starter)}
            disabled={disabled && !starter.locked}
        >
            {starter.thumbnail && (
                <span className="cf-starter-card__thumb">
                    <img src={starter.thumbnail} alt="" />
                </span>
            )}
            <span className="cf-starter-card__head">
                {!starter.thumbnail && starter.icon}
                <span className="cf-starter-card__title">{starter.name}</span>
                {starter.locked && <span className="cf-starter-card__pro">PRO</span>}
            </span>
            {starter.description && (
                <span className="cf-starter-card__desc">{starter.description}</span>
            )}
            {starter.badges?.length > 0 && (
                <span className="cf-starter-card__badges">
                    {starter.badges.map((badge) => (
                        <span key={badge.label} className={`cf-starter-badge cf-starter-badge--${badge.tone || 'gray'}`}>
                            {badge.label}
                        </span>
                    ))}
                </span>
            )}
        </button>
    );
}

/**
 * @param {Object}   props
 * @param {Array}    props.starters   [{ id, name, description, icon, thumbnail, locked, goals, industries, badges }]
 * @param {Function} props.onSelect   Receives the chosen starter.
 * @param {Object}   [props.goals]      key => label; omit to hide the goal filter.
 * @param {Object}   [props.industries] key => label; omit to hide the industry filter.
 * @param {Object}   [props.profile]    { goal, industry } the filters start from.
 * @param {boolean}  [props.disabled]
 * @param {string}   [props.emptyLabel]
 * @param {Node}     [props.children]   Footer (blank starter, import, links).
 */
export default function StarterLibrary({
    starters: allStarters = [],
    onSelect,
    goals,
    industries,
    profile = {},
    disabled = false,
    emptyLabel,
    children,
}) {
    // Locked (PRO) starters are left out where locked features are hidden (WordPress.org).
    const starters = useMemo(() => allStarters.filter((s) => !hideLocked(s.locked)), [allStarters]);
    const goalOptions = useMemo(() => usedOptions(starters, goals, 'goals'), [starters, goals]);
    const industryOptions = useMemo(() => usedOptions(starters, industries, 'industries'), [starters, industries]);

    const [goal, setGoal] = useState(
        profile.goal && goalOptions.some(([key]) => key === profile.goal) ? profile.goal : 'all'
    );
    const [industry, setIndustry] = useState(
        profile.industry && industryOptions.some(([key]) => key === profile.industry) ? profile.industry : 'all'
    );
    const [search, setSearch] = useState('');

    const filtered = filterStarters(starters, { goal, industry, search });
    const isFiltered = goal !== 'all' || industry !== 'all' || search !== '';

    const clear = () => {
        setGoal('all');
        setIndustry('all');
        setSearch('');
    };

    return (
        <div className="cf-starter-library">
            <div className="cf-starter-toolbar">
                <input
                    type="search"
                    className="cf-starter-toolbar__search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={__('Search starters…', 'craftforms')}
                    aria-label={__('Search starters', 'craftforms')}
                />
                {goalOptions.length > 1 && (
                    <select
                        className="cf-starter-toolbar__select"
                        value={goal}
                        onChange={(e) => setGoal(e.target.value)}
                        aria-label={__('Filter by goal', 'craftforms')}
                    >
                        <option value="all">{__('All goals', 'craftforms')}</option>
                        {goalOptions.map(([value, label]) => (
                            <option key={value} value={value}>{label}</option>
                        ))}
                    </select>
                )}
                {industryOptions.length > 1 && (
                    <select
                        className="cf-starter-toolbar__select"
                        value={industry}
                        onChange={(e) => setIndustry(e.target.value)}
                        aria-label={__('Filter by industry', 'craftforms')}
                    >
                        <option value="all">{__('All industries', 'craftforms')}</option>
                        {industryOptions.map(([value, label]) => (
                            <option key={value} value={value}>{label}</option>
                        ))}
                    </select>
                )}
            </div>

            {filtered.length > 0 ? (
                <div className="cf-starter-grid">
                    {filtered.map((starter) => (
                        <StarterCard
                            key={starter.id}
                            starter={starter}
                            onSelect={onSelect}
                            disabled={disabled}
                        />
                    ))}
                </div>
            ) : (
                <p className="cf-starter-empty">
                    {emptyLabel || __('No starter matches these filters.', 'craftforms')}{' '}
                    {isFiltered && (
                        <button type="button" className="cf-starter-link" onClick={clear}>
                            {__('Show all starters', 'craftforms')}
                        </button>
                    )}
                </p>
            )}

            {children && <div className="cf-starter-footer">{children}</div>}
        </div>
    );
}
