
const PageHeading = ({ title, badge, actions }) => {
    const hasBadge = badge !== undefined && badge !== null && badge !== '';

    return (
        <div className="craftforms-admin-page-heading">
            <h1 className="craftforms-admin-page-heading__title">{title}</h1>
            {hasBadge && (
                <span className="craftforms-admin-badge">{badge}</span>
            )}
            {actions && (
                <div className="craftforms-admin-page-heading__actions">
                    {actions}
                </div>
            )}
        </div>
    );
};

export default PageHeading;