const Tabs = ({ tabs, activeTab, onTabChange }) => (
    <div className="craftforms-tabs">
        <div className="craftforms-tabs__nav" role="tablist">
            {tabs.map(({ id, label }) => (
                <button
                    key={id}
                    role="tab"
                    aria-selected={activeTab === id}
                    className={`craftforms-tabs__tab${activeTab === id ? ' craftforms-tabs__tab--active' : ''}`}
                    onClick={() => onTabChange(id)}
                >
                    {label}
                </button>
            ))}
        </div>
    </div>
);

export default Tabs;
