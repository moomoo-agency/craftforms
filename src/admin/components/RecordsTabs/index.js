/**
 * The strip across the record screens: Submissions, Orders, Files, Email Logs and
 * Analytics, once the site has folded them under Records (Work\Menu, which hands
 * this the tabs a user may open). Each is its own page, so these are plain links.
 */
const { __ } = wp.i18n;

const RecordsTabs = () => {
    const records = window.craftformsRecords;
    if (!records?.tabs?.length) {
        return null;
    }
    return (
        <nav className="craftforms-records-tabs" aria-label={__('Records', 'craftforms')}>
            {records.tabs.map(({ slug, label, url }) => (
                <a
                    key={slug}
                    href={url}
                    className={`craftforms-records-tabs__tab${records.current === slug ? ' craftforms-records-tabs__tab--active' : ''}`}
                    aria-current={records.current === slug ? 'page' : undefined}
                >
                    {label}
                </a>
            ))}
        </nav>
    );
};

export default RecordsTabs;
