const { __ } = wp.i18n;

/**
 * Settings' list of tabs, in groups. A link instead of a tab has `href`. On a phone
 * the list becomes a select (CSS shows one or the other), because a long list above
 * the content pushes the content off the screen.
 */
const SettingsNav = ({ groups, activeTab, onTabChange }) => {
    const choose = (value) => {
        const item = groups.flatMap((group) => group.items).find((entry) => entry.id === value);
        if (item?.href) {
            window.location.href = item.href;
        } else {
            onTabChange(value);
        }
    };
    return (
        <div className="craftforms-settings-nav">
            <label className="craftforms-settings-nav__select">
                <span className="screen-reader-text">{__('Settings section', 'craftforms')}</span>
                <select value={activeTab} onChange={(event) => choose(event.target.value)}>
                    {groups.map((group) => (
                        <optgroup key={group.label} label={group.label}>
                            {group.items.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                        </optgroup>
                    ))}
                </select>
            </label>
            <nav className="craftforms-settings-nav__list" aria-label={__('Settings', 'craftforms')}>
                {groups.map((group) => (
                    <div key={group.label} className="craftforms-settings-nav__group">
                        <h2 className="craftforms-settings-nav__heading">{group.label}</h2>
                        <ul>
                            {group.items.map(({ id, label, href }) => (
                                <li key={id}>
                                    {href ? (
                                        <a className="craftforms-settings-nav__item" href={href}>{label}</a>
                                    ) : (
                                        <button
                                            type="button"
                                            className={`craftforms-settings-nav__item${activeTab === id ? ' craftforms-settings-nav__item--active' : ''}`}
                                            aria-current={activeTab === id ? 'true' : undefined}
                                            onClick={() => onTabChange(id)}
                                        >
                                            {label}
                                        </button>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </div>
                ))}
            </nav>
        </div>
    );
};

export default SettingsNav;
